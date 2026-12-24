# -*- coding: utf-8 -*-
"""按需资金流向脚本：由后端子进程调用（点按钮才跑），输出 JSON 到 stdout。
仅用 akshare 稳定接口（同花顺行业/概念资金流 + 东财龙虎榜），不调用 LLM、零 token。
"""
import json
import sys
import io
import contextlib
from datetime import date, timedelta

import akshare as ak


def num(v):
    try:
        f = float(v)
        return None if f != f else round(f, 2)  # NaN -> None
    except Exception:
        return None


def rows_of(df):
    return json.loads(df.to_json(orient="records", force_ascii=False)) if df is not None else []


def main():
    result = {"asOf": date.today().isoformat(), "sources": [], "errors": []}
    # 屏蔽 tqdm 进度条污染 stdout
    with contextlib.redirect_stderr(io.StringIO()):
        # 1) 行业资金流（同花顺，最稳）
        try:
            df = ak.stock_fund_flow_industry_ths(symbol="即时")
            items = []
            for r in rows_of(df):
                items.append({
                    "name": r.get("行业"),
                    "chg": num(r.get("行业-涨跌幅")),
                    "net": num(r.get("净额")),          # 亿元
                    "inflow": num(r.get("流入资金")),
                    "outflow": num(r.get("流出资金")),
                    "leader": r.get("领涨股"),
                    "leaderChg": num(r.get("领涨股-涨跌幅")),
                    "count": num(r.get("公司家数")),
                })
            items = [x for x in items if x["name"]]
            items_sorted = sorted(items, key=lambda x: (x["net"] if x["net"] is not None else -1e9), reverse=True)
            result["industry"] = {
                "top": items_sorted[:8],
                "bottom": items_sorted[-6:][::-1],
                "total": len(items),
            }
            result["sources"].append("同花顺 行业资金流")
        except Exception as e:
            result["errors"].append("行业资金流: " + type(e).__name__ + ": " + str(e)[:100])

        # 2) 概念资金流（同花顺）
        try:
            df = ak.stock_fund_flow_concept_ths(symbol="即时")
            items = []
            for r in rows_of(df):
                items.append({
                    "name": r.get("概念") or r.get("行业"),
                    "chg": num(r.get("概念-涨跌幅") or r.get("行业-涨跌幅")),
                    "net": num(r.get("净额")),
                    "leader": r.get("领涨股"),
                    "leaderChg": num(r.get("领涨股-涨跌幅")),
                })
            items = [x for x in items if x["name"] and x["net"] is not None]
            items_sorted = sorted(items, key=lambda x: x["net"], reverse=True)
            result["concept"] = {"top": items_sorted[:8], "total": len(items)}
            result["sources"].append("同花顺 概念资金流")
        except Exception as e:
            result["errors"].append("概念资金流: " + type(e).__name__ + ": " + str(e)[:100])

        # 3) 龙虎榜（近 7 天，按净买额排序取前 10）
        try:
            end = date.today()
            start = end - timedelta(days=7)
            df = ak.stock_lhb_detail_em(start_date=start.strftime("%Y%m%d"), end_date=end.strftime("%Y%m%d"))
            # pandas 日期列 to_json 会转成 epoch 毫秒，先统一格式化为 YYYY-MM-DD
            if "上榜日" in df.columns:
                df["上榜日"] = df["上榜日"].astype(str).str.slice(0, 10)
            items = []
            for r in rows_of(df):
                items.append({
                    "code": r.get("代码"),
                    "name": r.get("名称"),
                    "date": r.get("上榜日"),
                    "chg": num(r.get("涨跌幅")),
                    "netBuy": num(r.get("龙虎榜净买额")),   # 元
                    "interpret": r.get("解读"),
                    "reason": r.get("上榜原因"),
                    "turnover": num(r.get("换手率")),
                })
            items = [x for x in items if x["name"]]
            items_sorted = sorted(items, key=lambda x: (x["netBuy"] if x["netBuy"] is not None else -1e18), reverse=True)
            result["lhb"] = {"top": items_sorted[:10], "total": len(items)}
            result["sources"].append("东方财富 龙虎榜")
        except Exception as e:
            result["errors"].append("龙虎榜: " + type(e).__name__ + ": " + str(e)[:100])

    sys.stdout.write(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
