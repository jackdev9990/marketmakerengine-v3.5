/* 20i: splice the OS-scroller drum into web/lib/wheel-picker.js. Replaces everything from the
 * SECOND-SURFACE sync comment through `return view;\n}` with the new engine (new1+new2). */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const P = dir + '../web/lib/wheel-picker.js';
let t = readFileSync(P, 'utf8');

const START = '  /* The SECOND SURFACE reads this:';
const END = '  return view;\n}';
const once = (s) => {
  const n = t.split(s).length - 1;
  if (n !== 1) throw new Error(`marker x${n}: ${s.slice(0, 60)}`);
};
once(START);
once(END);

const i = t.indexOf(START);
const j = t.indexOf(END) + END.length;
const oldLen = j - i;
if (oldLen < 4000) throw new Error(`region suspiciously small: ${oldLen}`);

const NEW = readFileSync(dir + '_wheel20i_new1.txt', 'utf8')
  + readFileSync(dir + '_wheel20i_new2.txt', 'utf8');

t = t.slice(0, i) + NEW + t.slice(j);
writeFileSync(P, t);
console.log('spliced ok; old region', oldLen, 'chars; file now', t.length, 'chars');
