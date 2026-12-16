#!/usr/bin/env node
'use strict';
// AskaDB MCP bridge: lets AI tools (Claude, Cursor, Codex, VS Code, Windsurf ...) use AskaDB.
// The AI tool starts this script and talks MCP over stdin/stdout. The script passes every message to the
// AskaDB app on this PC through a local pipe (no network). AskaDB does the work: read-only queries only,
// with the access the user chose per data source in AskaDB > AI tools.
// No dependencies: it runs with Node.js, or with AskaDB itself (ELECTRON_RUN_AS_NODE=1).
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');

const DIR = process.env.ASKADB_MCP_DIR || path.join(os.homedir(), '.askadb');
const CONN_FILE = path.join(DIR, 'mcp.json');
const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const START_WAIT_MS = Number(process.env.ASKADB_MCP_START_WAIT_MS) || 40000;
const OFF_TEXT = 'AskaDB AI tools access is off. Open AskaDB on this PC, click "AI tools" and turn it on, then share the data sources you want.';
const NOT_RUNNING_TEXT = 'AskaDB is not running and could not be started. Open AskaDB on this PC and try again.';

const out = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
const note = (text) => process.stderr.write(`[askadb-mcp] ${text}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function readConf() { try { return JSON.parse(fs.readFileSync(CONN_FILE, 'utf8')); } catch (_) { return null; } }

function lines(stream, onLine) {
  let buf = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l) onLine(l); }
  });
}

// Connect to the running AskaDB and prove we may (the key from mcp.json). Resolves to a socket or null.
function connect(conf, timeoutMs = 3000) {
  return new Promise((resolve) => {
    if (!conf || !conf.pipe || !conf.key) return resolve(null);
    let done = false;
    const sock = net.connect(conf.pipe);
    const finish = (v) => { if (done) return; done = true; clearTimeout(t); if (!v) sock.destroy(); resolve(v); };
    const t = setTimeout(() => finish(null), timeoutMs);
    sock.once('error', () => finish(null));
    sock.once('connect', () => sock.write(`${JSON.stringify({ askadb: 'hello', key: conf.key })}\n`));
    let buf = '';
    const onData = (c) => {
      buf += c;
      const i = buf.indexOf('\n');
      if (i < 0) return;
      sock.removeListener('data', onData);
      let reply = null; try { reply = JSON.parse(buf.slice(0, i)); } catch (_) { /* bad */ }
      const rest = buf.slice(i + 1);
      if (reply && reply.askadb === 'ok') { sock.askadbRest = rest; finish(sock); } else finish(null);
    };
    sock.setEncoding('utf8');
    sock.on('data', onData);
  });
}

let sock = null;            // live connection to AskaDB
let clientInit = null;      // initialize params from the AI tool (re-sent to AskaDB after it starts)
let localInit = false;      // we answered initialize ourselves because AskaDB was not running
const waiting = new Map();  // our own request ids -> resolve

function attach(s) {
  sock = s;
  const onLine = (l) => {
    let msg; try { msg = JSON.parse(l); } catch (_) { return; }
    if (msg && typeof msg.id === 'string' && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); return; }
    out(msg);
  };
  if (s.askadbRest) s.askadbRest.split('\n').filter((x) => x.trim()).forEach(onLine);
  lines(s, onLine);
  s.on('close', () => { if (sock === s) sock = null; });
  s.on('error', () => {});
}

function ask(method, params) {
  const id = `askadb-bridge-${Math.random().toString(36).slice(2)}`;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    sock.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    setTimeout(() => { if (waiting.delete(id)) resolve(null); }, 10000);
  });
}

// Make sure AskaDB is connected. With launch = true, start it (in the background) and wait for it.
async function ensure(launch) {
  if (sock) return true;
  let conf = readConf();
  let s = await connect(conf);
  if (!s && launch && conf && conf.launch && conf.launch.command) {
    note('starting AskaDB');
    try { spawn(conf.launch.command, conf.launch.args || [], { detached: true, stdio: 'ignore', windowsHide: false }).unref(); } catch (e) { note(`could not start AskaDB: ${e.message}`); }
    const until = Date.now() + START_WAIT_MS;
    while (!s && Date.now() < until) {
      await sleep(700);
      const next = readConf(); // AskaDB writes a new pipe name and key every time it starts
      if (next && next.pipe && (!conf || next.pipe !== conf.pipe || next.key !== conf.key)) conf = next;
      s = await connect(conf, 1500);
    }
  }
  if (!s) return false;
  attach(s);
  if (clientInit) { // the AI tool already said hello to us: say it again to AskaDB, then go on
    await ask('initialize', clientInit);
    sock.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  }
  return true;
}

function localTools(conf) {
  if (conf && Array.isArray(conf.tools) && conf.tools.length) return conf.tools;
  return [{ name: 'askadb_status', title: 'AskaDB status', description: 'Explains how to connect AskaDB (read-only database access for AI tools).', inputSchema: { type: 'object', properties: {}, additionalProperties: false } }];
}

// Answers for when AskaDB is not connected yet.
async function offline(msg) {
  const conf = readConf();
  const { id, method } = msg;
  if (id === undefined || id === null) return; // notifications
  if (method === 'initialize') {
    clientInit = msg.params || {};
    localInit = true;
    const asked = String((msg.params || {}).protocolVersion || '');
    return out({ jsonrpc: '2.0', id, result: {
      protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
      capabilities: { tools: { listChanged: true } },
      serverInfo: { name: 'askadb', title: 'AskaDB', version: (conf && conf.version) || '0' },
      instructions: (conf && conf.instructions) || OFF_TEXT,
    } });
  }
  if (method === 'ping') return out({ jsonrpc: '2.0', id, result: {} });
  if (method === 'tools/list') return out({ jsonrpc: '2.0', id, result: { tools: localTools(conf) } });
  if (method === 'resources/list') return out({ jsonrpc: '2.0', id, result: { resources: [] } });
  if (method === 'prompts/list') return out({ jsonrpc: '2.0', id, result: { prompts: [] } });
  if (method === 'tools/call') {
    const fail = (text) => out({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }], isError: true } });
    if (!conf) return fail(OFF_TEXT);
    if (await ensure(true)) return sock.write(`${JSON.stringify(msg)}\n`);
    return fail(NOT_RUNNING_TEXT);
  }
  return out({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${String(method).slice(0, 60)}` } });
}

async function main() {
  await ensure(false); // connect now if AskaDB is already open; never start it just because the AI tool started
  let chain = Promise.resolve();
  lines(process.stdin, (l) => {
    chain = chain.then(async () => {
      let msg; try { msg = JSON.parse(l); } catch (_) { return out({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
      if (msg && msg.method === 'initialize') clientInit = msg.params || {};
      if (!sock && !(msg && msg.method === 'initialize') && localInit === false && readConf()) await ensure(false);
      if (sock) { sock.write(`${l}\n`); return; }
      await offline(msg);
    }).catch((e) => note(e.message));
  });
  process.stdin.on('end', () => { setTimeout(() => process.exit(0), 200); });
}

main();
