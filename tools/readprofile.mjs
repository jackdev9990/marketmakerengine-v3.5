/* What the boot actually spent its core on.
 *
 * Reads a .cpuprofile written by BOOT_PROFILE (see profileBoot in src/server/bootLag.ts) and
 * prints where the time went - by function, self time first, because a stall is somebody's self
 * time. The point of it is to end an argument: two cheap measurements can tell you a stall is
 * synchronous and not any named boot step, and then they run out, and the next guess costs hours.
 *
 *   node tools/readprofile.mjs /tmp/boot.cpuprofile
 *   node tools/readprofile.mjs /tmp/boot.cpuprofile 40         # only what ran after 40s
 */
import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) {
  console.error('usage: node tools/readprofile.mjs <file.cpuprofile> [fromSeconds] [toSeconds]');
  process.exit(2);
}
const from = Number(process.argv[3] ?? 0);
const to = Number(process.argv[4] ?? Infinity);

const p = JSON.parse(readFileSync(file, 'utf8'));
const byId = new Map(p.nodes.map((n) => [n.id, n]));

/* The samples are a flat list of node ids with deltas between them, in microseconds. Self time is
   simply how long each id was the one on top of the stack. */
const self = new Map();
let t = p.startTime;
let counted = 0;
for (let i = 0; i < p.samples.length; i++) {
  const dt = p.timeDeltas[i] ?? 0;
  t += dt;
  const sec = (t - p.startTime) / 1e6;
  if (sec < from || sec > to) continue;
  counted += dt;
  const id = p.samples[i];
  self.set(id, (self.get(id) ?? 0) + dt);
}

const where = (n) => {
  const f = n.callFrame;
  const name = f.functionName || '(anonymous)';
  const url = (f.url || '').replace(/^file:\/\/\/?/, '').replace(/^.*\/orderflow-mobile\//, '');
  return url ? `${name}  ${url}:${f.lineNumber + 1}` : name;
};

/* Walk the tree once so a function's total (itself plus everything it called) is available too:
   self time names the line, total time names the job it belongs to. */
const parent = new Map();
for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const total = new Map();
for (const [id, ms] of self) {
  let cur = id;
  const seen = new Set();
  while (cur !== undefined && !seen.has(cur)) {
    seen.add(cur);
    total.set(cur, (total.get(cur) ?? 0) + ms);
    cur = parent.get(cur);
  }
}

const span = (p.endTime - p.startTime) / 1e6;
console.log(`${file}: ${p.samples.length} samples over ${span.toFixed(1)}s`
  + `${from || to !== Infinity ? `, showing ${from}s to ${to === Infinity ? 'end' : `${to}s`}` : ''}`
  + `  (${(counted / 1e6).toFixed(1)}s of core time in range)\n`);

const rank = (m, label) => {
  const rows = [...m.entries()]
    .map(([id, us]) => ({ n: byId.get(id), us }))
    .filter((r) => r.n)
    .sort((a, b) => b.us - a.us)
    .slice(0, 22);
  console.log(`== ${label} ==`);
  for (const r of rows) {
    const pct = (r.us / counted) * 100;
    if (pct < 0.4) continue;
    console.log(`${(r.us / 1000).toFixed(0).padStart(7)}ms  ${pct.toFixed(1).padStart(5)}%  ${where(r.n)}`);
  }
  console.log('');
};

rank(self, 'self time - the line that was running');
rank(total, 'total time - it and everything it called');
