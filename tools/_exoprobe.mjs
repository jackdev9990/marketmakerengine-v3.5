import { readFileSync } from 'node:fs';
import zlib from 'node:zlib';
const p = process.argv[2];
const buf = readFileSync(p);
console.log('size', buf.length, 'head', buf.subarray(0, 32).toString('hex'));
const offs = [];
for (let i = 0; i + 3 < buf.length; i++) {
  if (buf[i] === 0x1f && buf[i + 1] === 0x8b && buf[i + 2] === 0x08) offs.push(i);
}
console.log('gzip offsets', offs.slice(0, 20), 'n=', offs.length);
for (let k = 0; k < offs.length; k++) {
  const start = offs[k];
  try {
    const inf = zlib.createInflate ? null : null;
    const out = zlib.gunzipSync(buf.subarray(start), { finishFlush: zlib.constants.Z_SYNC_FLUSH });
    console.log(`chunk ${k} @${start} -> ${out.length} bytes  first32=${out.subarray(0,32).toString('hex')}`);
  } catch (e) { console.log(`chunk ${k} @${start} FAIL ${e.message}`); }
}
