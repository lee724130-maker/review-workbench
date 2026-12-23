// MCP Server 冒烟测试：以真实 MCP 客户端（stdio）连接 server.mjs，列工具并调用若干工具，验证协议与后端联通。
// 运行：node apps/mcp/smoke-test.mjs   （需先启动后端 3001）
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.join(__dirname, 'server.mjs');

const env = {};
for (const [k, v] of Object.entries(process.env)) if (typeof v === 'string') env[k] = v;

const client = new Client({ name: 'smoke-test', version: '1.0.0' });
const transport = new StdioClientTransport({ command: process.execPath, args: [serverPath], env, stderr: 'inherit' });

let failures = 0;
function check(name, cond, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) failures++;
}

try {
  await client.connect(transport);

  const listed = await client.listTools();
  const names = listed.tools.map((t) => t.name);
  console.log(`工具列表（${names.length}）：${names.join(', ')}\n`);
  check('listTools ≥ 8', names.length >= 8, `${names.length} 个`);

  const cases = [
    ['get_overview', {}],
    ['get_market_state', {}],
    ['get_topic_heat', { limit: 3 }],
    ['list_news', { limit: 3, keyword: 'AI' }],
    ['evaluate_signals', {}],
    ['get_daily_brief', { includeCitations: false }],
    ['get_topic_report', { topic: 'AI 与大模型' }],
  ];

  for (const [name, args] of cases) {
    const t0 = Date.now();
    try {
      const r = await client.callTool({ name, arguments: args });
      const text = (r.content || []).map((c) => c.text || '').join('\n');
      const ms = Date.now() - t0;
      check(`callTool ${name}`, !r.isError && text.length > 20, `${ms}ms · ${text.length} 字符`);
      console.log('  ┌─ ' + text.split('\n').slice(0, 6).join('\n  │ ').replace(/\n  │ $/, ''));
      console.log('  └─ …\n');
    } catch (e) {
      check(`callTool ${name}`, false, e?.message || String(e));
    }
  }

  // 错误路径：不存在的题材应给出明确报错或空结果，而不是让服务崩溃
  const bad = await client.callTool({ name: 'get_topic_report', arguments: { topic: '___不存在的题材___' } });
  const badText = (bad.content || []).map((c) => c.text || '').join('');
  check('不存在题材不崩溃', typeof badText === 'string' && badText.length > 0, bad.isError ? '返回 isError 文本' : '返回文本结果');
} catch (e) {
  console.error('SMOKE ERROR:', e);
  failures++;
} finally {
  await client.close().catch(() => {});
}

console.log(failures === 0 ? '\n全部通过' : `\n失败 ${failures} 项`);
process.exit(failures === 0 ? 0 : 1);
