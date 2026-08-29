import { readFileSync } from 'node:fs';
import zlib from 'node:zlib';
const buf = readFileSync(process.argv[2]);
const offs = [];
for (let i = 0; i + 3 < buf.length; i++) if (buf[i]===0x1f&&buf[i+1]===0x8b&&buf[i+2]===0x08) offs.push(i);
for (const o of offs) {
  console.log(`@${o} before=${buf.subarray(Math.max(0,o-24), o).toString('hex')} at=${buf.subarray(o, o+16).toString('hex')}`);
}
