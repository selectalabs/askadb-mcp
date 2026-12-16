'use strict';
// The bridge alone (AskaDB not installed or AI tools access off): it still speaks MCP and explains what to do.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

function start(dir) {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'bridge.js')], { env: { ...process.env, ASKADB_MCP_DIR: dir }, stdio: ['pipe', 'pipe', 'ignore'] });
  const waiting = new Map(); let buf = ''; let n = 0;
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); if (waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } } });
  const rpc = (method, params) => new Promise((resolve) => { const id = ++n; waiting.set(id, resolve); p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
  return { rpc, close: () => p.stdin.end() };
}

test('without AskaDB the bridge answers MCP and explains how to turn it on', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'askadb-mcp-'));
  const b = start(dir);
  try {
    const init = await b.rpc('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'test' }, capabilities: {} });
    assert.equal(init.result.serverInfo.name, 'askadb');
    assert.equal(init.result.protocolVersion, '2025-06-18');
    assert.deepEqual((await b.rpc('tools/list', {})).result.tools.map((t) => t.name), ['askadb_status']);
    const r = await b.rpc('tools/call', { name: 'askadb_status', arguments: {} });
    assert.equal(r.result.isError, true);
    assert.match(r.result.content[0].text, /AI tools access is off/);
  } finally { b.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); }
});

test('a wrong key is never sent anywhere but the local pipe named in ~/.askadb/mcp.json', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'bridge.js'), 'utf8');
  assert.doesNotMatch(src, /https?:\/\/|require\('node:(http|https|dgram|tls)'\)/, 'the bridge makes no network calls');
  assert.deepEqual([...src.matchAll(/require\('([^']+)'\)/g)].map((m) => m[1]).filter((m) => !m.startsWith('node:')), [], 'no dependencies');
});
