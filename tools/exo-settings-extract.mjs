// Extract the JSON settings blobs stored inside Exocharts' H2 MVStore.
// The store keeps them uncompressed, so a balanced-brace scan recovers them without H2.
import { readFileSync, writeFileSync } from 'node:fs';

const s = readFileSync('exo_one.mv.db', 'latin1');

/** End index of a balanced JSON object starting at i, respecting strings and escapes. */
function jsonEnd(str, i) {
  let depth = 0;
  let inStr = false;
  let esc = false;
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

const objs = [];
for (let i = 0; i < s.length; i++) {
  if (s[i] === '{' && s[i + 1] === '"') {
    const e = jsonEnd(s, i);
    if (e > 0) {
      try {
        objs.push(JSON.parse(s.slice(i, e)));
        i = e - 1;
      } catch {
        /* not a complete blob at this offset */
      }
    }
  }
}
console.log('parsed JSON objects:', objs.length);

const keys = new Set();
const walk = (o) => {
  if (Array.isArray(o)) o.forEach(walk);
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) { keys.add(k); walk(o[k]); }
};
objs.forEach(walk);
console.log('distinct keys:', keys.size);

const want = [...keys]
  .filter((k) => /imbalance|valuearea|value_?area|vaPct|tick|stacked|cluster|opacity|tpo|poc/i.test(k))
  .sort();
console.log('\n--- keys of interest ---');
console.log(want.join('\n'));

writeFileSync('parsed.json', JSON.stringify(objs));
console.log('\nwrote parsed.json');
