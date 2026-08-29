// fragments.mjs - recover settings that live in page FRAGMENTS, which whole-object parsing misses.
//
// Why this exists: coverage.mjs reported 96/96 blobs parsed and zero failures, which reads like
// total coverage. It is not. MVStore splits large values across pages, and a continuation page
// starts mid-object - it never begins with {" so it is never even treated as a candidate. Real
// settings were sitting in those gaps (CPL_clFilterMode, axisAuto, vpColorGradient among them).
//
// So this scans the ENTIRE file for "key": value pairs regardless of object boundaries, then
// reports which keys the whole-object pass never saw. Those are the settings we would otherwise
// still be asking the owner to read out of a dialog.
import { readFileSync, writeFileSync } from 'node:fs';

const s = readFileSync('exo_one.mv.db', 'latin1');
const objs = JSON.parse(readFileSync('parsed.json', 'utf8'));

// Keys already recovered by the whole-object pass, at any depth.
const known = new Set();
const walkKnown = (o) => {
  if (Array.isArray(o)) return o.forEach(walkKnown);
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { known.add(k); walkKnown(v); }
};
objs.forEach(walkKnown);
console.log('keys known from whole objects:', known.size);

// Scan every "key": value pair in the raw file.
// Values: quoted string, number, true/false/null. Keys are Exo-style identifiers.
const RE = /"([A-Za-z][A-Za-z0-9_]{2,60})"\s*:\s*("(?:[^"\\]|\\.){0,80}"|-?\d+(?:\.\d+)?|true|false|null)/g;

const found = new Map(); // key -> Map(rawValue -> count)
let pairs = 0;
let m;
while ((m = RE.exec(s)) !== null) {
  pairs++;
  const k = m[1];
  const v = m[2];
  if (!found.has(k)) found.set(k, new Map());
  const inner = found.get(k);
  inner.set(v, (inner.get(v) || 0) + 1);
}

console.log('key/value pairs seen in raw file:', pairs);
console.log('distinct keys in raw file       :', found.size);

const novel = [...found.keys()].filter((k) => !known.has(k)).sort();
console.log('\nKEYS ONLY FOUND IN FRAGMENTS:', novel.length);

const HEX = /^"#[0-9a-f]{3,8}"$/i;
const RGBA = /^"rgba?\(/i;
const PERSONAL = /account|equity|riskpercent|apikey|token|licen[cs]e|email|password|secret|username|payload|jwt/i;

const rows = [];
for (const k of novel) {
  if (PERSONAL.test(k)) continue;
  const entries = [...found.get(k).entries()]
    .filter(([v]) => !HEX.test(v) && !RGBA.test(v))
    .sort((a, b) => b[1] - a[1]);
  if (!entries.length) continue;
  rows.push([k, entries]);
}

console.log('novel, non-colour, non-personal:', rows.length);
console.log('\n--- sample ---');
for (const [k, entries] of rows.slice(0, 40)) {
  console.log('  ' + k + ' = ' + entries.map(([v, n]) => v + ' x' + n).join(', ').slice(0, 110));
}

writeFileSync('fragments.json', JSON.stringify(rows.map(([k, e]) => [k, e]), null, 1));
