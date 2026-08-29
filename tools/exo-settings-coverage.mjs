// coverage.mjs - prove how much of the store the blob scan actually recovered.
//
// The scan claims 96 blobs. That number is worthless without knowing the denominator: MVStore can
// split a value across pages, and a balanced-brace scan drops a split blob SILENTLY - it just
// fails to parse and moves on. If settings are missing, this is where they went.
//
// So: count every position that STARTS like a settings blob, and classify each one as recovered or
// lost. A high loss rate means the report is incomplete no matter how many keys it lists.
import { readFileSync, writeFileSync } from 'node:fs';

const s = readFileSync('exo_one.mv.db', 'latin1');
console.log('file bytes:', s.length);

function jsonEnd(str, i) {
  let depth = 0, inStr = false, esc = false;
  for (let j = i; j < str.length; j++) {
    const c = str[j];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return j + 1; }
  }
  return -1;
}

let starts = 0, ok = 0, failed = 0;
let bytesRecovered = 0;
const failSamples = [];
const recovered = [];

for (let i = 0; i < s.length; i++) {
  if (s[i] === '{' && s[i + 1] === '"') {
    starts++;
    const e = jsonEnd(s, i);
    let parsed = null;
    if (e > 0) {
      try { parsed = JSON.parse(s.slice(i, e)); } catch { parsed = null; }
    }
    if (parsed) {
      ok++;
      bytesRecovered += e - i;
      recovered.push({ at: i, len: e - i, keys: Object.keys(parsed).length });
      i = e - 1;
    } else {
      failed++;
      if (failSamples.length < 12) failSamples.push({ at: i, sample: s.slice(i, i + 110) });
    }
  }
}

console.log('blob starts seen : ' + starts);
console.log('recovered        : ' + ok);
console.log('failed to parse  : ' + failed);
console.log('bytes recovered  : ' + bytesRecovered + ' (' + ((bytesRecovered / s.length) * 100).toFixed(1) + '% of file)');

console.log('\n--- failures (these are settings we do NOT have) ---');
for (const f of failSamples) {
  console.log('@' + f.at + '  ' + JSON.stringify(f.sample.slice(0, 100)));
}

writeFileSync('coverage.json', JSON.stringify({ starts, ok, failed, bytesRecovered, total: s.length, recovered }, null, 1));
