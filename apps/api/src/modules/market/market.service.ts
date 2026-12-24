import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { execFile } from 'child_process';
import * as path from 'path';
import { repoRoot } from '../../paths';

/**
 * 市场状态八宫格（借鉴 Vibe-Research 的市场状态板）
 *
 * 数据来源：东方财富公开行情接口（无需密钥）
 *  - push2 行情快照：指数点位/涨跌幅/成交额、沪深两市涨跌家数
 *  - push2ex 涨停/炸板/跌停池：涨停家数、封板率、最高连板
 *  - datacenter-web 两融余额：两融余额、融资净买入（T+1 披露）
 *
 * 原则（与项目三态标注一致）：
 *  - 每个格子都带 kind（real 原始行情 / inferred 由真实数据推导 / gap 缺失）
 *  - 单源失败只把对应格子标 gap 并给出原因，绝不编造数字
 *  - 缺失值记为缺口而非 0
 */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
const CACHE_TTL = 60 * 1000;

type Cell = {
  key: string; label: string; value: string; sub: string;
  delta?: number | null; tone?: 'up' | 'down' | 'flat';
  kind: 'real' | 'inferred' | 'gap'; source: string; asOf: string | null; note?: string;
};

async function getJson(url: string, timeoutMs = 7000): Promise<any> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctl.signal,
      headers: { 'User-Agent': UA, 'Referer': 'https://quote.eastmoney.com/', 'Accept': 'application/json,text/plain,*/*' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

/** A 股交易时段判断（仅按工作日与时段粗判，不含法定节假日） */
function sessionState(now = new Date()): string {
  const wd = now.getDay();
  if (wd === 0 || wd === 6) return '休市';
  const m = now.getHours() * 60 + now.getMinutes();
  if (m >= 570 && m <= 690) return '交易中';      // 09:30-11:30
  if (m >= 780 && m <= 900) return '交易中';      // 13:00-15:00
  if (m > 900) return '已收盘';
  return '盘前';
}

function fmtAmount(yuan: number): string {
  if (!isFinite(yuan) || yuan <= 0) return '—';
  if (yuan >= 1e12) return (yuan / 1e12).toFixed(2) + ' 万亿';
  return (yuan / 1e8).toFixed(0) + ' 亿';
}
function fmtYi(yuan: number, digits = 1): string {
  if (!isFinite(yuan)) return '—';
  const yi = yuan / 1e8;
  return (yi >= 0 ? '+' : '') + yi.toFixed(digits) + ' 亿';
}

@Injectable()
export class MarketService {
  private cache: { at: number; data: any } | null = null;
  private capitalCache: { at: number; data: any } | null = null;

  async getState(force = false) {
    if (!force && this.cache && Date.now() - this.cache.at < CACHE_TTL) return this.cache.data;
    const data = await this.build();
    this.cache = { at: Date.now(), data };
    return data;
  }

  /** 资金流向：按需调用 akshare 脚本（点按钮才跑，纯公开数据、零 LLM/零 token），内存缓存 5 分钟 */
  async getCapitalFlow(force = false) {
    if (!force && this.capitalCache && Date.now() - this.capitalCache.at < 5 * 60 * 1000) return this.capitalCache.data;
    const script = path.join(repoRoot(__dirname), 'apps', 'api', 'scripts', 'akshare_capital.py');
    const py = process.env.PYTHON_BIN || 'python';
    const data: any = await new Promise((resolve, reject) => {
      execFile(py, [script], { timeout: 30000, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' }, (err, stdout, stderr) => {
        if (err) return reject(new Error(`资金数据脚本失败：${(err as any).message || err}${stderr ? ' · ' + String(stderr).slice(0, 160) : ''}`));
        try {
          const parsed = JSON.parse((stdout || '').trim());
          resolve({ ...parsed, generator: 'akshare', cached: false, generatedAt: new Date().toISOString() });
        } catch {
          reject(new Error('资金数据脚本返回格式异常'));
        }
      });
    });
    this.capitalCache = { at: Date.now(), data };
    return data;
  }

  private async build() {
    const now = new Date();
    const nowIso = now.toISOString();
    const session = sessionState(now);

    // 1) 行情快照：腾讯行情（qt.gtimg.cn，GBK）——上证/深证/沪深300/创业板 点位、涨跌幅、成交额
    const quotesP = this.fetchQuotes().catch(e => ({ __err: String(e?.message || e) }));
    // 1b) 涨跌家数分布（push2ex，与涨停池同源）
    const breadthP = this.fetchBreadth().catch(e => ({ __err: String(e?.message || e) }));

    // 2) 涨停池（今日无数据则回退找最近交易日）
    const limitUpP = this.fetchLimitUp().catch(e => ({ __err: String(e?.message || e) }));

    // 3) 炸板池 / 跌停池（与涨停池同一交易日）
    const zbP = this.fetchPoolCount('getTopicZBPool').catch(e => ({ __err: String(e?.message || e) }));
    const dtP = this.fetchPoolCount('getTopicDTPool').catch(e => ({ __err: String(e?.message || e) }));

    // 4) 两融余额（T+1）
    const marginP = getJson(
      'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPTA_RZRQ_LSHJ&columns=ALL&sortColumns=dim_date&sortTypes=-1&pageSize=1&pageNumber=1',
    ).catch(e => ({ __err: String(e?.message || e) }));

    // 5) 沪深300 估值（蛋卷基金指数估值：PE/PB 历史分位、ROE、股息率）
    const valuationP = this.fetchValuation().catch(e => ({ __err: String(e?.message || e) }));

    const [quotesR, breadthR, limitR, zbR, dtR, marginR, valuationR] = await Promise.all([quotesP, breadthP, limitUpP, zbP, dtP, marginP, valuationP]);

    const cells: Cell[] = [];
    const gap = (key: string, label: string, note: string): Cell => ({
      key, label, value: '—', sub: '数据缺口', kind: 'gap', source: '东方财富 / 腾讯公开行情接口', asOf: null, note,
    });

    // ---- 解析行情快照（腾讯） ----
    const q: any = quotesR && !(quotesR as any).__err ? quotesR : null;
    const sh = q?.sh, sz = q?.sz, hs300 = q?.hs300, cyb = q?.cyb;
    const b: any = breadthR && !(breadthR as any).__err ? breadthR : null;
    let breadth: { up: number; down: number; flat: number; pct: number } | null = null;
    let amountYuan: number | null = null;
    if (b && b.up + b.down > 0) {
      const up = b.up, down = b.down, flat = b.flat || 0;
      breadth = { up, down, flat, pct: up / (up + down) };
    }
    if (sh && sz && typeof sh.amountWan === 'number' && typeof sz.amountWan === 'number') {
      amountYuan = (sh.amountWan + sz.amountWan) * 1e4;
    }

    // ---- 解析涨停池 ----
    let ztCount: number | null = null, ztDate: string | null = null;
    let maxBoard = 0, maxBoardName = '', multiBoard = 0;
    if (limitR && !limitR.__err && limitR.tc != null) {
      ztCount = Number(limitR.tc) || 0;
      ztDate = limitR.qdate != null ? String(limitR.qdate) : null;
      const pool = Array.isArray(limitR.pool) ? limitR.pool : [];
      for (const p of pool) {
        const lbc = Number(p.lbc) || 0;
        if (lbc > maxBoard) { maxBoard = lbc; maxBoardName = p.n || ''; }
        if (lbc >= 2) multiBoard++;
      }
    }

    // ---- 解析炸板/跌停 ----
    const zbCount = zbR && !zbR.__err && zbR.tc != null ? Number(zbR.tc) : null;
    const dtCount = dtR && !dtR.__err && dtR.tc != null ? Number(dtR.tc) : null;

    // ---- 格子 1：上证指数 ----
    if (sh && typeof sh.cur === 'number') {
      const chg = Number(sh.pct) || 0;
      cells.push({
        key: 'sh', label: '上证指数', value: Number(sh.cur).toFixed(2),
        sub: `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%`,
        delta: chg, tone: chg > 0 ? 'up' : chg < 0 ? 'down' : 'flat',
        kind: 'real', source: '腾讯行情 qt.gtimg.cn', asOf: nowIso,
      });
    } else cells.push(gap('sh', '上证指数', quotesR?.__err || '行情快照不可用'));

    // ---- 格子 2：沪深300 ----
    if (hs300 && typeof hs300.cur === 'number') {
      const chg = Number(hs300.pct) || 0;
      const cybChg = cyb && typeof cyb.pct === 'number' ? ` · 创业板 ${Number(cyb.pct) >= 0 ? '+' : ''}${Number(cyb.pct).toFixed(2)}%` : '';
      cells.push({
        key: 'hs300', label: '沪深300', value: Number(hs300.cur).toFixed(2),
        sub: `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%${cybChg}`,
        delta: chg, tone: chg > 0 ? 'up' : chg < 0 ? 'down' : 'flat',
        kind: 'real', source: '腾讯行情 qt.gtimg.cn', asOf: nowIso,
      });
    } else cells.push(gap('hs300', '沪深300', quotesR?.__err || '行情快照不可用'));

    // ---- 格子 3：涨跌广度 ----
    if (breadth) {
      const pct = breadth.pct * 100;
      const zone = pct < 20 ? '极弱' : pct < 40 ? '偏弱' : pct < 60 ? '均衡' : pct < 80 ? '偏强' : '强势';
      cells.push({
        key: 'breadth', label: '涨跌广度', value: `${pct.toFixed(1)}%`,
        sub: `涨 ${breadth.up} · 跌 ${breadth.down} · 平 ${breadth.flat}（${zone}）`,
        delta: null, tone: pct >= 50 ? 'up' : 'down',
        kind: 'real', source: '东方财富 全市场涨跌分布', asOf: nowIso,
      });
    } else cells.push(gap('breadth', '涨跌广度', (breadthR as any)?.__err || '涨跌分布不可用'));

    // ---- 格子 4：两市成交额 ----
    if (amountYuan != null) {
      cells.push({
        key: 'amount', label: '两市成交额', value: fmtAmount(amountYuan),
        sub: `沪 ${fmtAmount(sh.amountWan * 1e4)} · 深 ${fmtAmount(sz.amountWan * 1e4)}`,
        delta: null, tone: 'flat',
        kind: 'real', source: '腾讯行情 qt.gtimg.cn', asOf: nowIso,
      });
    } else cells.push(gap('amount', '两市成交额', '成交额不可用'));

    // ---- 格子 5：涨停封板率 ----
    if (ztCount != null && zbCount != null) {
      const denom = ztCount + zbCount;
      const seal = denom > 0 ? (ztCount / denom) * 100 : 0;
      cells.push({
        key: 'seal', label: '涨停封板率', value: `${seal.toFixed(1)}%`,
        sub: `涨停 ${ztCount} 家 · 炸板 ${zbCount} 家`,
        delta: null, tone: seal >= 70 ? 'up' : seal < 50 ? 'down' : 'flat',
        kind: 'real', source: '东方财富 涨停/炸板池', asOf: ztDate ? `${ztDate.slice(0, 4)}-${ztDate.slice(4, 6)}-${ztDate.slice(6, 8)}` : nowIso,
      });
    } else cells.push(gap('seal', '涨停封板率', '涨停池或炸板池不可用'));

    // ---- 格子 6：跌停家数 ----
    if (dtCount != null && ztCount != null) {
      const ratio = dtCount > 0 ? ztCount / dtCount : null;
      cells.push({
        key: 'dt', label: '跌停家数', value: `${dtCount}`,
        sub: `涨停 ${ztCount} 家 · 涨跌停比 ${ratio != null ? ratio.toFixed(2) + ':1' : '—'}`,
        delta: null, tone: dtCount > ztCount ? 'down' : dtCount > 10 ? 'flat' : 'up',
        kind: 'real', source: '东方财富 跌停/涨停池', asOf: ztDate ? `${ztDate.slice(0, 4)}-${ztDate.slice(4, 6)}-${ztDate.slice(6, 8)}` : nowIso,
      });
    } else cells.push(gap('dt', '跌停家数', '跌停池不可用'));

    // ---- 格子 7：最高连板 ----
    if (ztCount != null) {
      cells.push({
        key: 'board', label: '最高连板', value: maxBoard > 0 ? `${maxBoard} 板` : '—',
        sub: maxBoard > 0 ? `${maxBoardName} · 连板家数 ${multiBoard}` : `涨停 ${ztCount} 家 · 无连板`,
        delta: null, tone: maxBoard >= 5 ? 'up' : 'flat',
        kind: 'real', source: '东方财富 涨停池', asOf: ztDate ? `${ztDate.slice(0, 4)}-${ztDate.slice(4, 6)}-${ztDate.slice(6, 8)}` : nowIso,
      });
    } else cells.push(gap('board', '最高连板', '涨停池不可用'));

    // ---- 格子 8：两融余额 ----
    const m = marginR?.result?.data?.[0];
    if (m && m.RZRQYE != null) {
      const rzrqye = Number(m.RZRQYE);
      const rzjme = Number(m.RZJME) || 0;
      const d = String(m.DIM_DATE || '').slice(0, 10);
      cells.push({
        key: 'margin', label: '两融余额', value: (rzrqye / 1e12).toFixed(2) + ' 万亿',
        sub: `融资净买入 ${fmtYi(rzjme)} · 截至 ${d.slice(5)}`,
        delta: rzjme, tone: rzjme >= 0 ? 'up' : 'down',
        kind: 'real', source: '东方财富 融资融券（T+1 披露）', asOf: d || nowIso,
      });
    } else cells.push(gap('margin', '两融余额', marginR?.__err || '两融数据不可用'));

    // ---- 沪深300 估值（不占八宫格，作为独立估值条返回；失败记 gap） ----
    const valuation: any = valuationR && !(valuationR as any).__err
      ? valuationR
      : { kind: 'gap', index: '沪深300', code: 'SH000300', note: (valuationR as any)?.__err || '估值数据不可用', source: '蛋卷基金 指数估值', asOf: null };

    // ---- 中心：情绪温度（由上述真实数据合成，kind=inferred） ----
    const parts: { v: number; w: number }[] = [];
    if (breadth) parts.push({ v: breadth.pct, w: 35 });
    if (ztCount != null && zbCount != null && ztCount + zbCount > 0) parts.push({ v: ztCount / (ztCount + zbCount), w: 25 });
    if (ztCount != null && dtCount != null && ztCount + dtCount > 0) parts.push({ v: ztCount / (ztCount + dtCount), w: 20 });
    if (sh && typeof sh.pct === 'number') {
      // 上证涨跌幅 -2%~+2% 线性映射到 0~1
      const v = Math.max(0, Math.min(1, (Number(sh.pct) + 2) / 4));
      parts.push({ v, w: 20 });
    }
    let temp: number | null = null;
    if (parts.length) {
      const wsum = parts.reduce((s, p) => s + p.w, 0);
      temp = Math.round(parts.reduce((s, p) => s + p.v * p.w, 0) / wsum * 100);
    }
    const zone = temp == null ? '—' : temp < 25 ? '冰点' : temp < 45 ? '偏冷' : temp < 60 ? '中性' : temp < 75 ? '偏暖' : '过热';
    const verdict = temp == null ? '行情数据暂不可用，无法给出情绪温度。'
      : temp < 25 ? '情绪冰点：普跌格局、赚钱效应差，谨慎追高，关注抗跌与逆势放量品种。'
      : temp < 45 ? '情绪偏冷：跌多涨少、封板意愿弱，以防守为主，等待量能修复。'
      : temp < 60 ? '情绪中性：涨跌均衡、题材轮动，可围绕强势主线轻仓参与。'
      : temp < 75 ? '情绪偏暖：赚钱效应扩散、封板率较高，可顺势关注主线龙头。'
      : '情绪过热：普涨、连板高度打开，注意高位分歧与兑现风险。';

    // ---- 一句话总结（可溯源：数字均来自上方真实格子） ----
    const bits: string[] = [];
    if (breadth) bits.push(`全市场 ${breadth.up} 家上涨 / ${breadth.down} 家下跌`);
    if (ztCount != null) bits.push(`涨停 ${ztCount} 家${dtCount != null ? `、跌停 ${dtCount} 家` : ''}`);
    if (ztCount != null && zbCount != null && ztCount + zbCount > 0) bits.push(`封板率 ${((ztCount / (ztCount + zbCount)) * 100).toFixed(1)}%`);
    if (amountYuan != null) bits.push(`两市成交 ${fmtAmount(amountYuan)}`);
    if (temp != null) bits.push(`情绪温度 ${temp}°（${zone}）`);
    const summary = bits.length ? bits.join('，') + '。' : '行情数据暂不可用。';

    const data = {
      asOf: nowIso,
      session,
      tradeDate: ztDate ? `${ztDate.slice(0, 4)}-${ztDate.slice(4, 6)}-${ztDate.slice(6, 8)}` : null,
      temperature: temp == null ? null : {
        value: temp, zone, verdict,
        factors: {
          breadth: breadth ? Math.round(breadth.pct * 100) : null,
          seal: (ztCount != null && zbCount != null && ztCount + zbCount > 0) ? Math.round(ztCount / (ztCount + zbCount) * 100) : null,
          limit: (ztCount != null && dtCount != null && ztCount + dtCount > 0) ? Math.round(ztCount / (ztCount + dtCount) * 100) : null,
          index: (sh && typeof sh.pct === 'number') ? Number(sh.pct) : null,
        },
        kind: 'inferred' as const,
        source: '由涨跌广度 / 封板率 / 涨跌停比 / 指数涨跌合成',
      },
      summary,
      valuation,
      cells,
      sources: ['腾讯行情 qt.gtimg.cn（指数/成交额）', '东方财富 涨跌分布 / 涨停池 / 炸板池 / 跌停池', '东方财富 融资融券（T+1）', '蛋卷基金 指数估值（沪深300 PE/PB/分位/股息率）'],
      generatedAt: nowIso,
    };
    return data;
  }

  /** 沪深300 估值：蛋卷基金指数估值（PE/PB 及历史分位、ROE、股息率） */
  private async fetchValuation() {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 7000);
    try {
      const res = await fetch('https://danjuanfunds.com/djapi/index_eva/detail/SH000300', {
        signal: ctl.signal,
        headers: { 'User-Agent': UA, 'Referer': 'https://danjuanfunds.com/', 'Accept': 'application/json' },
      });
      if (!res.ok) throw new Error('估值接口 HTTP ' + res.status);
      const json: any = await res.json();
      const d = json?.data;
      if (!d || d.pe == null) throw new Error('估值接口返回为空');
      const pePct = Number(d.pe_percentile) * 100;
      const pbPct = Number(d.pb_percentile) * 100;
      const dy = Number(d.yeild) * 100;
      const ts = Number(d.ts);
      const asOf = isFinite(ts) && ts > 0 ? new Date(ts).toISOString() : new Date().toISOString();
      const zone = pePct < 30 ? '低估' : pePct < 70 ? '合理' : '高估';
      return {
        index: d.name || '沪深300', code: d.index_code || 'SH000300',
        pe: Number(d.pe), pb: Number(d.pb),
        pePercentile: Math.round(pePct * 10) / 10, pbPercentile: Math.round(pbPct * 10) / 10,
        roe: d.roe != null ? Math.round(Number(d.roe) * 1000) / 10 : null,
        dividendYield: isFinite(dy) ? Math.round(dy * 100) / 100 : null,
        zone, tone: zone === '低估' ? 'up' : zone === '高估' ? 'down' : 'flat',
        kind: 'real' as const, source: '蛋卷基金 指数估值', asOf,
      };
    } finally { clearTimeout(timer); }
  }

  /** 腾讯行情：返回上证/深证/沪深300/创业板 的点位、涨跌幅、成交额（万元） */
  private async fetchQuotes() {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 7000);
    try {
      const res = await fetch('https://qt.gtimg.cn/q=sh000001,sz399001,sh000300,sz399006', {
        signal: ctl.signal,
        headers: { 'User-Agent': UA, 'Referer': 'https://gu.qq.com/' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const txt = new TextDecoder('gbk').decode(buf);
      const out: Record<string, any> = {};
      const keyMap: Record<string, string> = { sh000001: 'sh', sz399001: 'sz', sh000300: 'hs300', sz399006: 'cyb' };
      for (const line of txt.split(';')) {
        const m = line.match(/v_(\w+)="([^"]*)"/);
        if (!m || !keyMap[m[1]]) continue;
        const f = m[2].split('~');
        out[keyMap[m[1]]] = {
          name: f[1], cur: Number(f[3]), pct: Number(f[32]), chg: Number(f[31]),
          amountWan: Number(f[37]), time: f[30],
        };
      }
      if (!out.sh || !isFinite(out.sh.cur)) throw new Error('腾讯行情返回为空');
      return out;
    } finally { clearTimeout(timer); }
  }

  /** 全市场涨跌家数：push2ex 涨跌分布（按涨跌幅分档求和，含涨跌停档） */
  private async fetchBreadth(): Promise<{ up: number; down: number; flat: number; date: string | null }> {
    const base = 'https://push2ex.eastmoney.com/getTopicZDFenBu?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&date=';
    const now = new Date();
    for (let back = 0; back <= 8; back++) {
      const d = new Date(now.getTime() - back * 86400000);
      if (d.getDay() === 0 || d.getDay() === 6) continue;
      try {
        const r = await getJson(base + ymd(d));
        const d0 = r?.data;
        if (d0 && Array.isArray(d0.fenbu) && d0.fenbu.length) {
          let up = 0, down = 0, flat = 0;
          for (const o of d0.fenbu) {
            for (const [k, v] of Object.entries(o)) {
              const n = Number(k); const c = Number(v) || 0;
              if (n > 0) up += c; else if (n < 0) down += c; else flat += c;
            }
          }
          return { up, down, flat, date: d0.qdate != null ? String(d0.qdate) : null };
        }
      } catch { /* 继续回退 */ }
    }
    throw new Error('最近交易日无涨跌分布数据');
  }

  /** 涨停池：今日休市或无数据时向前回退，找到最近一个有数据的交易日 */
  private async fetchLimitUp(): Promise<any> {
    const base = 'https://push2ex.eastmoney.com/getTopicZTPool?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0&pagesize=120&sort=fbt:asc&date=';
    const now = new Date();
    for (let back = 0; back <= 8; back++) {
      const d = new Date(now.getTime() - back * 86400000);
      if (d.getDay() === 0 || d.getDay() === 6) continue;
      try {
        const r = await getJson(base + ymd(d));
        const d0 = r?.data;
        if (d0 && d0.tc != null && Number(d0.tc) > 0) return d0;
      } catch { /* 继续回退 */ }
    }
    throw new Error('最近交易日无涨停池数据');
  }

  private async fetchPoolCount(name: string): Promise<any> {
    const base = `https://push2ex.eastmoney.com/${name}?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0&pagesize=1&sort=fbt:asc&date=`;
    const now = new Date();
    for (let back = 0; back <= 8; back++) {
      const d = new Date(now.getTime() - back * 86400000);
      if (d.getDay() === 0 || d.getDay() === 6) continue;
      try {
        const r = await getJson(base + ymd(d));
        const d0 = r?.data;
        if (d0 && d0.tc != null) return d0;
      } catch { /* 继续回退 */ }
    }
    throw new Error('最近交易日无池数据');
  }
}

@Controller('api/market')
export class MarketController {
  constructor(private readonly svc: MarketService) {}

  @Get('state')
  state() { return this.svc.getState(); }

  @Get('state/refresh')
  refresh() { return this.svc.getState(true); }

  @Get('capital-flow')
  capitalFlow() { return this.svc.getCapitalFlow(); }

  @Get('capital-flow/refresh')
  capitalFlowRefresh() { return this.svc.getCapitalFlow(true); }
}

@Module({
  controllers: [MarketController],
  providers: [MarketService],
  exports: [MarketService],
})
export class MarketModule {}
