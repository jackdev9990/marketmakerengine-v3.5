/* verify:hlshare - the Hyperliquid weight ceiling is the MACHINE'S, not one process's.
 *
 * A per-process ceiling is not a ceiling on a machine that runs several servers: this checkout is
 * worked in by about ten sessions, each of which tends to leave a dev server up, and three of them
 * at four hundred weight a minute apiece is the venue's whole 1200 again - which is the exact
 * failure the accountant exists to prevent (see src/live/hlBudget.ts).
 *
 * So this boots TWO processes that do nothing but ask the accountant for weight as fast as it will
 * give it, and asserts that what the two of them are allowed BETWEEN them stays under one ceiling.
 * No venue traffic: it exercises the ledger, not the exchange. `npm run verify:hl` is the other
 * half, and asks the venue itself.
 */
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const SECONDS = 12;
const CEILING = 400;                       // the dev ceiling in hlBudget.ts
/* A ledger that is published rather than locked cannot be exact, and each process is
   guaranteed a floor of MIN_SLICE it will never be squeezed below. Measured overshoot with two
   processes hammering: about 15%. Twenty per cent is the line, and it is still 240 weight clear
   of the venue's own limit. */
const SLACK = 1.2;

/* Each child spends weight-20 calls through the accountant for SECONDS and reports its total. It
   never touches fetch, so nothing here reaches Hyperliquid. The child is written to a file rather
   than passed with `tsx -e`, which compiles as CJS and cannot hold a top-level await. */
const MODULE = pathToFileURL(join(process.cwd(), 'src', 'live', 'hlBudget.ts')).href;
const dir = mkdtempSync(join(tmpdir(), 'lc-hlshare-'));
const childFile = join(dir, 'child.mts');
writeFileSync(childFile, [
  `import { acquire } from '${MODULE}';`,
  "/* The accountant timer is unref'd, so a process with nothing else to do would exit while",
  "   a request is still queued. A server always has its listening socket; this does not. */",
  'const keepAlive = setInterval(() => {}, 500);',
  `const until = Date.now() + ${SECONDS} * 1000;`,
  'let got = 0;',
  'while (Date.now() < until) {',
  "  const ok = await acquire(20, 'live', 'verify');",
  '  if (ok) got += 20;',
  '  else await new Promise((r) => setTimeout(r, 50));',
  '}',
  'console.log(JSON.stringify({ got }));',
  'clearInterval(keepAlive);',
].join('\n'));

const run = () => new Promise((resolve) => {
  const child = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['tsx', childFile], {
    env: { ...process.env, NODE_ENV: 'development', LC_HL_WEIGHT: String(CEILING) },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  });
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => { out += String(d); });
  child.stderr.on('data', (d) => { err += String(d); });
  child.on('close', () => {
    const line = out.trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop() ?? '';
    if (!line) {
      console.log('  child said nothing:', (err || out).trim().split(/\r?\n/).slice(0, 4).join(' | '));
      resolve(0);
      return;
    }
    let got = 0;
    try {
      got = Number(JSON.parse(line).got ?? 0);
    } catch {
      got = 0;
    }
    resolve(got);
  });
});

console.log('');
console.log(`  two processes, ${SECONDS}s, one ${CEILING}/min ceiling between them`);
const [a, b] = await Promise.all([run(), run()]);
rmSync(dir, { recursive: true, force: true });

/* The window is a rolling MINUTE, so either process may legitimately burst a whole minute's
   allowance inside these twelve seconds. What must hold is that the PAIR cannot: one ceiling
   between them, plus the slack of a ledger that is published rather than locked. */
const combined = a + b;
const budgetForWindow = Math.round(CEILING * SLACK);

console.log(`  process A spent ${a}, process B spent ${b}, together ${combined}`);
console.log(`  allowed in that window: ${Math.round(budgetForWindow)}`);
console.log('');

if (a === 0 || b === 0) {
  console.log('  FAIL: one of the two got nothing - a process must never be squeezed to zero.');
  console.log('');
  process.exit(1);
}
if (combined > budgetForWindow) {
  console.log(`  FAIL: the two processes spent ${combined} where one ceiling allows ${Math.round(budgetForWindow)}.`);
  console.log('  The ledger in os.tmpdir()/lc-hl-weight is not being read or not being written.');
  console.log('');
  process.exit(1);
}
console.log("  PASS: the ceiling is the machine's, however many servers are up.");
console.log('');
