/* ONE SERVER PER MACHINE TALKS TO THE VENUES. This is the check that it is still true.
 *
 *   node tools/verify-solo.mjs
 *
 * It boots two servers on two ports and asserts the second one holds no upstream sockets: it must
 * say so on its own console, it must still serve, and on Windows - where the per-process socket
 * table is readable without root - it must have no connection open to Hyperliquid at all.
 *
 * This is worth an integration test rather than a unit test because the failure it guards is
 * invisible in every unit: each server is individually correct, and the damage is what SIX of them
 * do to one IP address. On 2026-08-25 that was 99 of 113 open connections to Hyperliquid from the
 * development machine, the exchange rate limiting the owner's own browser, and three sites hanging
 * in a way that read exactly like a ban.
 *
 * Both servers are killed on the way out, including when a check throws.
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const A = Number(process.env.SOLO_PORT_A ?? 8091);
const B = Number(process.env.SOLO_PORT_B ?? 8092);

let failed = 0;
const ok = (n) => console.log(`  ok    ${n}`);
const bad = (n, d) => { failed++; console.log(`  FAIL  ${n}${d ? `\n        ${d}` : ''}`); };
const check = (n, c, d) => (c ? ok(n) : bad(n, d));

const procs = [];
function boot(port) {
  /* LIQMAP=off on both: the sweep is the heaviest upstream worker and this check is about whether
     the feeds start at all, not about how hard they run. Being polite to the venue during a test
     that exists because we were impolite to the venue is the whole point. */
  const p = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'src/server/index.ts'], {
    env: { ...process.env, PORT: String(port), LIQMAP: 'off' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const out = { text: '', proc: p, port };
  p.stdout.on('data', (d) => { out.text += d; });
  p.stderr.on('data', (d) => { out.text += d; });
  procs.push(p);
  return out;
}

async function waitHttp(port, ms = 60_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/version`);
      if (r.ok) return true;
    } catch { /* not up yet */ }
    await sleep(500);
  }
  return false;
}

/* Connections to Hyperliquid held by one pid. Windows only - elsewhere this returns null and the
   check is skipped rather than guessed at. */
async function hlConnections(pid) {
  if (process.platform !== 'win32') return null;
  const ps = `
    $hl = @()
    foreach ($h in 'api.hyperliquid.xyz','api.hyperliquid-testnet.xyz') {
      try { $hl += ([System.Net.Dns]::GetHostAddresses($h) | ForEach-Object { $_.IPAddressToString }) } catch {}
    }
    $kids = Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -eq ${pid} -or $_.ParentProcessId -eq ${pid} } | ForEach-Object { $_.ProcessId }
    @(Get-NetTCPConnection -State Established -ErrorAction SilentlyContinue |
      Where-Object { $hl -contains $_.RemoteAddress -and $kids -contains $_.OwningProcess }).Count
  `;
  return new Promise((resolve) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-Command', ps], { stdio: ['ignore', 'pipe', 'ignore'] });
    let s = '';
    p.stdout.on('data', (d) => { s += d; });
    p.on('close', () => resolve(Number(s.trim())));
    p.on('error', () => resolve(null));
  });
}

try {
  console.log('\nliquiditycharts - one server per machine talks to the venues\n');

  /* THIS MACHINE MAY ALREADY HAVE A RECORDER. Around ten sessions share this checkout and one of
     them usually has a server up on 8080 - which is exactly the situation the guard exists for, so
     the check adapts to it rather than failing on it. When somebody else holds the feeds, BOTH of
     the servers booted here are second servers, and both must stand down. */
  let existing = null;
  try {
    const rec = JSON.parse(readFileSync(join('data', 'journal', '.recorder.lock'), 'utf8'));
    const fresh = Date.now() - rec.beatAt < 90_000;
    let alive = false;
    try { process.kill(rec.pid, 0); alive = true; } catch (e) { alive = e.code === 'EPERM'; }
    if (fresh && alive) existing = rec;
  } catch { /* no lock, unreadable, or corrupt - all mean nobody demonstrably holds it */ }
  if (existing) {
    console.log(`  note: pid ${existing.pid}${existing.port ? ` on port ${existing.port}` : ''} already holds the feeds on this machine`);
  }

  console.log(`  booting the first server on ${A}`);
  const first = boot(A);
  check('the first server answers', await waitHttp(A), `nothing on ${A} after 60s`);
  if (existing) {
    check('it defers to the recorder that was already running',
      /UPSTREAM FEEDS OFF/.test(first.text),
      'it took the feeds anyway, alongside a live recorder - the guard did not see the lock');
  } else {
    check('and it takes the upstream feeds',
      !/UPSTREAM FEEDS OFF/.test(first.text),
      'it stood its own feeds down with no rival on the machine - the guard is too eager');
  }

  console.log(`  booting a second server on ${B}`);
  const second = boot(B);
  check('the second server answers too', await waitHttp(B), `nothing on ${B} after 60s`);
  check('the second server stands its feeds down and says so',
    /UPSTREAM FEEDS OFF/.test(second.text),
    `its console said:\n        ${second.text.split('\n').slice(-6).join('\n        ')}`);
  check('and it names the process that has them',
    /pid \d+/.test((second.text.match(/UPSTREAM FEEDS OFF: [^\n]*/) || [''])[0]));

  /* Give both a moment to have opened whatever they were going to open. */
  await sleep(20_000);

  const held = await hlConnections(second.proc.pid);
  if (held === null) {
    console.log('  skip  the socket count (not Windows)');
  } else {
    check('the second server holds NO connection to Hyperliquid', held === 0,
      `it holds ${held}`);
  }

  const alive = await fetch(`http://127.0.0.1:${B}/api/version`).then((r) => r.ok).catch(() => false);
  check('and it is still serving with its feeds down', alive);
} finally {
  for (const p of procs) { try { p.kill(); } catch { /* already gone */ } }
  /* tsx spawns a child; killing the wrapper can leave it. Give the tree a moment, then sweep. */
  await sleep(1500);
  if (process.platform === 'win32') {
    for (const p of procs) {
      try { spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* gone */ }
    }
  }
  await sleep(1500);
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
