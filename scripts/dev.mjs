#!/usr/bin/env node
// Starts every service defined in services.yaml (dependency order, readiness checks,
// prefixed logs) and stops them all on Ctrl+C or when one fails.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_PATH = resolve(ROOT, 'services.yaml');
const IS_WINDOWS = process.platform === 'win32';

const COLORS = { cyan: 36, magenta: 35, green: 32, yellow: 33, blue: 34, red: 31, gray: 90 };
const paint = (color, text) => `\x1b[${COLORS[color] ?? 0}m${text}\x1b[0m`;
const bold = (text) => `\x1b[1m${text}\x1b[0m`;

function fail(message) {
  console.error(`${paint('red', '✖')} ${message}`);
  process.exit(1);
}

// ------------------------------------------------------------------ config
if (!existsSync(CONFIG_PATH)) fail(`services.yaml not found at ${CONFIG_PATH}`);
const config = parse(readFileSync(CONFIG_PATH, 'utf8')) ?? {};
const services = config.services ?? {};
const settings = { stop_all_on_failure: true, ...(config.settings ?? {}) };
const names = Object.keys(services);
if (names.length === 0) fail('services.yaml defines no services.');

for (const [name, svc] of Object.entries(services)) {
  if (!svc.command) fail(`Service "${name}" has no command.`);
  for (const dep of svc.depends_on ?? []) {
    if (!services[dep]) fail(`Service "${name}" depends on unknown service "${dep}".`);
  }
}

function commandFor(svc) {
  if (typeof svc.command === 'string') return svc.command;
  return (IS_WINDOWS ? svc.command.windows : svc.command.default) ?? svc.command.default ?? svc.command.windows;
}

// Topological order (depends_on first); detects cycles.
function startOrder() {
  const order = [];
  const state = {};
  const visit = (name, trail = []) => {
    if (state[name] === 'done') return;
    if (state[name] === 'visiting') fail(`Dependency cycle: ${[...trail, name].join(' → ')}`);
    state[name] = 'visiting';
    for (const dep of services[name].depends_on ?? []) visit(dep, [...trail, name]);
    state[name] = 'done';
    order.push(name);
  };
  names.forEach((n) => visit(n));
  return order;
}

// ------------------------------------------------------------------ preflight
const problems = [];
for (const [name, svc] of Object.entries(services)) {
  for (const req of svc.requires ?? []) {
    if (!existsSync(resolve(ROOT, req.path))) problems.push(`[${name}] missing ${req.path}\n    → ${req.hint ?? ''}`);
  }
  if (!existsSync(resolve(ROOT, svc.cwd ?? '.'))) problems.push(`[${name}] working directory not found: ${svc.cwd}`);
}
if (problems.length) fail(`Setup incomplete:\n  ${problems.join('\n  ')}`);

// A busy port means an old instance is still running; its answers would fake readiness.
function portInUse(port, host) {
  return new Promise((done) => {
    const socket = connect({ port, host });
    socket.setTimeout(800);
    socket.once('connect', () => {
      socket.destroy();
      done(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      done(false);
    });
    socket.once('error', () => done(false));
  });
}
const busy = [];
for (const [name, svc] of Object.entries(services)) {
  if (!svc.port) continue;
  const hits = await Promise.all(['127.0.0.1', '::1'].map((host) => portInUse(svc.port, host)));
  if (hits.some(Boolean)) busy.push(`[${name}] port ${svc.port} is already in use`);
}
if (busy.length) {
  const finder = IS_WINDOWS
    ? 'Get-NetTCPConnection -State Listen -LocalPort <port> | Select OwningProcess   (then: Stop-Process -Id <pid>)'
    : 'lsof -i :<port>   (then: kill <pid>)';
  fail(`${busy.join('\n  ')}\n  An earlier instance is probably still running. Stop it first:\n    ${finder}`);
}

// ------------------------------------------------------------------ process management
const width = Math.max(...names.map((n) => n.length));
const children = new Map();
let shuttingDown = false;

function log(name, line, stream = process.stdout) {
  const color = services[name]?.color ?? 'gray';
  stream.write(`${paint(color, name.padEnd(width))} │ ${line}\n`);
}

function pipeLines(name, readable, stream) {
  let buffer = '';
  readable.setEncoding('utf8');
  readable.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    lines.forEach((line) => log(name, line, stream));
  });
  readable.on('end', () => buffer && log(name, buffer, stream));
}

function killTree(child) {
  if (!child.pid || child.exitCode !== null) return;
  if (IS_WINDOWS) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM'); // whole process group
    } catch {
      child.kill('SIGTERM');
    }
  }
}

function shutdown(code = 0, reason = '') {
  if (shuttingDown) return;
  shuttingDown = true;
  if (reason) console.log(`\n${paint('yellow', '■')} ${reason}`);
  console.log(`${paint('yellow', '■')} Stopping all services…`);
  // Stop in reverse start order (frontend before backend).
  [...children.entries()].reverse().forEach(([, child]) => killTree(child));
  setTimeout(() => process.exit(code), 500);
}

function start(name) {
  const svc = services[name];
  const cwd = resolve(ROOT, svc.cwd ?? '.');
  const command = commandFor(svc);
  log(name, paint('gray', `$ ${command}  (in ${svc.cwd ?? '.'})`));
  const child = spawn(command, {
    cwd,
    shell: true,
    env: { ...process.env, FORCE_COLOR: '1', ...(svc.env ?? {}) },
    detached: !IS_WINDOWS, // own process group so the whole tree can be stopped
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.set(name, child);
  pipeLines(name, child.stdout, process.stdout);
  pipeLines(name, child.stderr, process.stderr);
  child.on('exit', (code, signal) => {
    if (shuttingDown) return;
    const how = signal ? `signal ${signal}` : `code ${code}`;
    log(name, paint('red', `exited with ${how}`));
    if (settings.stop_all_on_failure) shutdown(code || 1, `"${name}" stopped unexpectedly.`);
  });
  child.on('error', (err) => log(name, paint('red', `failed to start: ${err.message}`)));
  return child;
}

async function waitReady(name) {
  const ready = services[name].ready;
  if (!ready?.url) return;
  const deadline = Date.now() + (ready.timeout_seconds ?? 60) * 1000;
  while (Date.now() < deadline) {
    if (shuttingDown) return;
    try {
      const res = await fetch(ready.url, { signal: AbortSignal.timeout(3000) });
      if (res.status < 500) {
        log(name, paint('green', `✔ ready (${ready.url})`));
        return;
      }
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  shutdown(1, `"${name}" did not become ready within ${ready.timeout_seconds ?? 60}s (${ready.url}).`);
  await new Promise(() => {}); // wait for exit
}

process.on('SIGINT', () => shutdown(0, 'Ctrl+C received.'));
process.on('SIGTERM', () => shutdown(0));

// ------------------------------------------------------------------ run
console.log(bold(`\nNews Intelligence: starting ${names.length} services from services.yaml\n`));
const readyPromises = {};
for (const name of startOrder()) {
  await Promise.all((services[name].depends_on ?? []).map((dep) => readyPromises[dep]));
  if (shuttingDown) break;
  start(name);
  readyPromises[name] = waitReady(name);
}
await Promise.all(Object.values(readyPromises));

if (!shuttingDown) {
  console.log(`\n${bold(paint('green', '✔ All services are running'))}`);
  for (const [name, svc] of Object.entries(services)) {
    for (const [label, url] of Object.entries(svc.links ?? {})) {
      console.log(`  ${paint(svc.color ?? 'gray', name.padEnd(width))}  ${label.padEnd(20)} ${bold(url)}`);
    }
  }
  console.log(paint('gray', '\n  Press Ctrl+C to stop everything.\n'));
}
