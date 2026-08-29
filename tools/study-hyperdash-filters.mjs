/* WHAT ARE THE REFERENCE CHANNEL'S FILTERS? Read off its own output, not guessed.
 *
 *   node tools/study-hyperdash-filters.mjs [fixture ...]
 *
 * "What speed is this running? Like, what filters and stuff? because it definitely has some kind
 * of filters for quality."
 *
 * It does, and every one of them is visible in what it chose to publish: the smallest row it ever
 * prints is its floor, the smallest gap between two rows about the same position is its cadence,
 * and the sizes where its explosion marks change are its bands. This reads the forwarded windows
 * and prints those numbers beside OURS - the constants are pulled straight out of the source, so
 * this cannot drift into agreeing with a build that has changed underneath it.
 *
 * It is a study, not a gate: it exits 0 and prints a table. `verify:flowsfilters` is the gate, and
 * it pins the numbers this tool is how you find.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const FILES = process.argv.slice(2).length
  ? process.argv.slice(2)
  : readdirSync('tools/fixtures')
    .filter((f) => /^hyperdash-flows.*\.txt$/.test(f))
    .map((f) => join('tools/fixtures', f));

const MULT = { K: 1e3, M: 1e6, B: 1e9 };
const usd = (s) => {
  const m = /\$?([\d,.]+)\s*([KMB])?/.exec(String(s));
  if (!m) return NaN;
  return Number(m[1].replace(/,/g, '')) * (MULT[m[2]] ?? 1);
};

const rows = [];
for (const f of FILES) {
  for (const raw of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^\[(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})\][^:]*: (.*)$/u.exec(line);
    if (!m) continue;
    const [, date, hh, mm, body] = m;
    rows.push({ file: f, ts: Date.parse(`${date}T${hh}:${mm}:00Z`), body });
  }
}
rows.sort((a, b) => a.ts - b.ts);

const hm = (t) => new Date(t).toISOString().slice(5, 16).replace('T', ' ');
const money = (v) => (v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : `$${(v / 1e3).toFixed(2)}K`);
const src = (p) => readFileSync(p, 'utf8');

/* ---- what they published, cut by kind ---- */
const liqs = [];
const imms = [];
const deps = [];
const casc = [];
const other = [];
for (const r of rows) {
  let m = /#(\S+) Liquidated (Short|Long): \$([\d,.]+)([KMB]?) at \$([\d,.]+)/.exec(r.body);
  if (m) {
    liqs.push({
      ...r,
      market: m[1],
      side: m[2].toLowerCase(),
      usd: Number(m[3].replace(/,/g, '')) * (MULT[m[4]] ?? 1),
      price: Number(m[5].replace(/,/g, '')),
      /* The channel's own loudness marks. Kept as a count so the bands can be read off them; the
         fixtures spell them BOOMn where a paste has lost the emoji. */
      boom: (r.body.match(/\u{1F4A5}/gu) || []).length || Number(/BOOM(\d)/.exec(r.body)?.[1] ?? 0),
    });
    continue;
  }
  m = /#(\S+) Imminent (Short|Long) Liquidation: \$([\d,.]+)([KMB]?) @ ([\d.]+)% away \(liq: \$([\d,.]+)\)/
    .exec(r.body);
  if (m) {
    imms.push({
      ...r,
      market: m[1],
      side: m[2].toLowerCase(),
      usd: Number(m[3].replace(/,/g, '')) * (MULT[m[4]] ?? 1),
      away: Number(m[5]),
      liqPx: Number(m[6].replace(/,/g, '')),
      who: /0x[0-9a-fA-F]{40}/.exec(r.body)?.[0]?.toLowerCase() ?? '',
    });
    continue;
  }
  m = /Large Deposit - \$([\d,.]+)([KMB]?)(?: by (.+?))? 0x/.exec(r.body);
  if (m) {
    deps.push({ ...r, usd: Number(m[1].replace(/,/g, '')) * (MULT[m[2]] ?? 1), who: m[3] ?? '' });
    continue;
  }
  m = /Liquidation Cascade - \$([\d,.]+)([KMB]?) Total/.exec(r.body);
  if (m) { casc.push({ ...r, usd: Number(m[1].replace(/,/g, '')) * (MULT[m[2]] ?? 1) }); continue; }
  other.push(r);
}

const min = (xs) => (xs.length ? Math.min(...xs) : NaN);
const max = (xs) => (xs.length ? Math.max(...xs) : NaN);

console.log(`\n  ${rows.length} messages over ${FILES.length} forwarded windows`);
console.log(`  ${liqs.length} liquidations, ${imms.length} imminent, ${deps.length} deposits, ${casc.length} cascades, ${other.length} other\n`);

/* ---- 1. the size floor ---- */
const ours = src('src/live/hlLiq.ts');
const view = src('web/lib/flows-view.js');
const map = src('src/liqmap/worker.ts');

console.log('  THE FLOOR - the smallest row they ever print');
console.log(`    theirs  ${money(min(liqs.map((l) => l.usd)))}   (next: ${liqs.map((l) => l.usd).sort((a, b) => a - b).slice(1, 4).map(money).join(', ')})`);
const ourFloor = /const MIN_USD = Number\(process\.env\.\w+ \?\? ([\d_]+)\)/.exec(ours)?.[1]
  ?? /const STEPS = \[([\d_]+)/.exec(view)?.[1];
console.log(`    ours    ${ourFloor ? money(Number(String(ourFloor).replace(/_/g, ''))) : '(not found in source)'}   the feed's own default step\n`);

/* Is the floor the same for a builder-dex market as for a coin? */
const dexOf = (m) => (m.includes(':') ? m.split(':')[0] : '');
const dexes = [...new Set(liqs.map((l) => dexOf(l.market)).filter(Boolean))];
console.log('  THE FLOOR PER VENUE - a builder dex is not held to a different bar');
for (const d of ['', ...dexes]) {
  const set = liqs.filter((l) => dexOf(l.market) === d);
  if (!set.length) continue;
  console.log(`    ${(d || 'hyperliquid core').padEnd(16)} ${String(set.length).padStart(3)} rows   floor ${money(min(set.map((s) => s.usd)))}   largest ${money(max(set.map((s) => s.usd)))}`);
}
console.log(`    dexes they publish: ${dexes.join(', ') || 'none'}`);
console.log(`    dexes our map tracks: ${/const DEXES[^=]*= \[([^\]]*)\]/.exec(map)?.[1]?.replace(/['"\s]/g, '') ?? '(read LIQMAP_DEXES at runtime)'}\n`);

/* ---- 2. the loudness bands ---- */
console.log('  THE EXPLOSION BANDS - where a row gets its marks');
for (const tier of [0, 1, 2, 3]) {
  const set = liqs.filter((l) => l.boom === tier);
  if (!set.length) continue;
  console.log(`    ${'*'.repeat(tier) || '(none)'}`.padEnd(12)
    + `${String(set.length).padStart(3)} rows   ${money(min(set.map((s) => s.usd)))} - ${money(max(set.map((s) => s.usd)))}`);
}
console.log('');

/* ---- 3. the imminent ladder ---- */
console.log('  IMMINENT - what qualifies, and how often they say it again');
console.log(`    floor   theirs ${money(min(imms.map((i) => i.usd)))}   ours ${/IMMINENT_USD \?\? ([\d_]+)/.exec(map)?.[1]?.replace(/_/g, '') ? money(Number(/IMMINENT_USD \?\? ([\d_]+)/.exec(map)[1].replace(/_/g, ''))) : '?'}`);
const aways = [...new Set(imms.map((i) => i.away))].sort((a, b) => b - a);
console.log(`    distances they publish at: ${aways.map((a) => `${a}%`).join(', ')}`);
console.log(`    ours warns inside: ${(Number(/IMMINENT_PCT \?\? ([\d.]+)/.exec(map)?.[1] ?? 0) * 100).toFixed(1)}%`);
const byWho = new Map();
for (const i of imms) {
  const k = `${i.who}|${i.market}`;
  if (!byWho.has(k)) byWho.set(k, []);
  byWho.get(k).push(i);
}
console.log('    the same position, said again:');
for (const [k, set] of byWho) {
  if (set.length < 2) continue;
  const steps = set.map((s) => `${hm(s.ts)} ${s.away}%`).join('  ->  ');
  console.log(`      ${k.split('|')[1].padEnd(12)} ${steps}`);
}
console.log('    READ: they re-announce the SAME position as it closes on the price, not on a timer.\n');

/* ---- 4. deposits ---- */
if (deps.length) {
  console.log('  DEPOSITS - floor and who gets a name');
  console.log(`    theirs  floor ${money(min(deps.map((d) => d.usd)))}   largest ${money(max(deps.map((d) => d.usd)))}   ${deps.length} rows`);
  const named = deps.filter((d) => d.who);
  console.log(`    named   ${named.length} of ${deps.length}: ${[...new Set(named.map((d) => d.who))].join(', ')}`);
  const ourDep = /DEPOSIT_USD \?\? ([\d_]+)/.exec(ours)?.[1];
  console.log(`    ours    floor ${ourDep ? money(Number(ourDep.replace(/_/g, ''))) : '(not found)'}\n`);
}

/* ---- 5. cadence ---- */
console.log('  CADENCE - how fast the channel actually speaks');
const perMin = new Map();
for (const r of rows) {
  const k = r.ts;
  perMin.set(k, (perMin.get(k) ?? 0) + 1);
}
const counts = [...perMin.values()].sort((a, b) => b - a);
const span = (rows[rows.length - 1].ts - rows[0].ts) / 60000;
console.log(`    ${rows.length} messages over ${Math.round(span)} minutes of wall clock`);
console.log(`    busiest minute ${counts[0]} messages; median busy minute ${counts[Math.floor(counts.length / 2)]}`);
console.log(`    minutes with anything at all: ${perMin.size}`);
const gaps = [];
for (let i = 1; i < liqs.length; i++) gaps.push(liqs[i].ts - liqs[i - 1].ts);
console.log(`    they publish liquidations in BURSTS: ${gaps.filter((g) => g === 0).length} of ${gaps.length} consecutive rows share a minute\n`);

/* ---- 6. what they carry that we do not, and the reverse ---- */
console.log('  KINDS THEY PUBLISH IN THIS SAMPLE');
const kinds = [
  ['liquidations', liqs.length, /kind: 'liq'|kind\?: 'liq'/.test(ours)],
  ['imminent', imms.length, /kind: 'imminent'/.test(ours)],
  ['large deposits', deps.length, /kind: 'deposit'/.test(ours)],
  ['cascade summaries', casc.length, /CASCADE_|fl-cascade/.test(view)],
];
for (const [name, n, have] of kinds) {
  console.log(`    ${name.padEnd(20)} ${String(n).padStart(3)} rows   ours: ${have ? 'built' : 'NOT BUILT'}`);
}
for (const r of other) console.log(`    other: ${r.body.slice(0, 90)}`);
console.log('');
