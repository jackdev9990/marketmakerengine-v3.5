/* What does Hyperdash's Flows channel actually publish, and above what size?
 *
 * The thresholds are not documented anywhere, so they are measured off the output: read the
 * channel's public history (tools/hyperdash-flows-scrape.mjs) and take the smallest published
 * example of each event type. A floor measured over twenty days and thousands of messages is a
 * threshold; one measured over an afternoon is a coincidence.
 *
 *   node tools/hyperdash-flows-thresholds.mjs [file]
 */
import { readFileSync } from 'node:fs';

const FILE = process.argv[2] || 'tools/fixtures/hyperdash-flows-history.txt';
const ent = (s) => s.replace(/&#0?(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
const usd = (s) => {
  const m = /^\$?([\d,.]+)([KMB])?$/.exec(String(s).replace(/\s/g, ''));
  if (!m) return NaN;
  const v = Number(m[1].replace(/,/g, ''));
  return v * (m[2] === 'B' ? 1e9 : m[2] === 'M' ? 1e6 : m[2] === 'K' ? 1e3 : 1);
};
const fm = (v) => (v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(2)}K` : `$${v.toFixed(0)}`);

const lines = readFileSync(FILE, 'utf8').split('\n').filter(Boolean);
const rows = lines.map((l) => {
  const [ts, id, ...rest] = l.split('\t');
  return { ts, id, text: ent(rest.join('\t')) };
});
const span = (rows.length && rows[0].ts && rows[rows.length - 1].ts)
  ? (new Date(rows[rows.length - 1].ts) - new Date(rows[0].ts)) / 36e5 : 0;
console.log(`${rows.length} messages over ${span.toFixed(0)}h (${rows[0]?.ts} -> ${rows[rows.length - 1]?.ts})\n`);

const kinds = new Map();
const note = (kind, value) => {
  if (!kinds.has(kind)) kinds.set(kind, { n: 0, values: [] });
  const k = kinds.get(kind);
  k.n++;
  if (Number.isFinite(value)) k.values.push(value);
};

const PATTERNS = [
  ['liquidation', /Liquidated (?:Short|Long): (\$[\d,.]+[KMB]?)/],
  ['imminent', /Imminent (?:Short|Long) Liquidation: (\$[\d,.]+[KMB]?)/],
  ['twap-start', /TWAP Started: (?:Buy|Sell) (\$[\d,.]+[KMB]?)/],
  ['deposit', /Large Deposit - (\$[\d,.]+[KMB]?)/],
  ['withdrawal', /Large Withdrawal - (\$[\d,.]+[KMB]?)/],
  ['cascade', /Liquidation Cascade - (\$[\d,.]+[KMB]?) Total/],
  ['position', /(?:Opened|Closed|Increased|Reduced|Flipped).*?(\$[\d,.]+[KMB]?)/],
  ['summary', /Market Summary/],
];

const unmatched = new Map();
for (const r of rows) {
  let hit = false;
  for (const [kind, re] of PATTERNS) {
    const m = re.exec(r.text);
    if (!m) continue;
    note(kind, usd(m[1]));
    hit = true;
    break;
  }
  if (!hit) {
    const head = r.text.slice(0, 46);
    unmatched.set(head, (unmatched.get(head) || 0) + 1);
  }
}

for (const [kind, k] of [...kinds].sort((a, b) => b[1].n - a[1].n)) {
  const v = k.values.slice().sort((a, b) => a - b);
  if (!v.length) { console.log(`${kind.padEnd(14)} n=${k.n}`); continue; }
  const pct = (p) => v[Math.min(v.length - 1, Math.floor(v.length * p))];
  console.log(`${kind.padEnd(14)} n=${String(k.n).padStart(5)}  min ${fm(v[0]).padStart(9)}`
    + `  p05 ${fm(pct(0.05)).padStart(9)}  median ${fm(pct(0.5)).padStart(9)}  max ${fm(v[v.length - 1]).padStart(9)}`
    + `  ${(k.n / span).toFixed(1)}/h`);
  console.log(`${''.padEnd(14)} 10 smallest: ${v.slice(0, 10).map(fm).join(' ')}`);
}

if (unmatched.size) {
  console.log('\nnot matched by any pattern:');
  for (const [head, n] of [...unmatched].sort((a, b) => b[1] - a[1]).slice(0, 14)) {
    console.log(`  ${String(n).padStart(4)}  ${head}`);
  }
}

/* The boom tiers, which are the other half of "one to one": how loud a row is, is a threshold too. */
const boom = new Map();
for (const r of rows) {
  const m = /Liquidated (?:Short|Long): (\$[\d,.]+[KMB]?)/.exec(r.text);
  if (!m) continue;
  const tier = (r.text.match(/\u{1F4A5}/gu) || []).length;
  if (!boom.has(tier)) boom.set(tier, []);
  boom.get(tier).push(usd(m[1]));
}
console.log('\nliquidation boom tiers:');
for (const [tier, v] of [...boom].sort((a, b) => a[0] - b[0])) {
  v.sort((a, b) => a - b);
  console.log(`  ${tier} boom  n=${String(v.length).padStart(5)}  ${fm(v[0])} .. ${fm(v[v.length - 1])}`);
}
