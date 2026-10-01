/* Where is the ellipsis corrupt? Compare the 'Please select an instrument' line across
   worktree / git HEAD / the deployed prod file.
   node tools/_ellcheck.mjs */
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const NEEDLE = 'Please select an instrument';
function report(name, buf) {
  const s = buf.toString('latin1');
  const i = s.indexOf(NEEDLE);
  if (i === -1) { console.log(name + ': (needle not found)'); return; }
  const seg = buf.slice(i + NEEDLE.length, i + NEEDLE.length + 12);
  console.log(name + ':\n  ' + [...seg].map((b) => b.toString(16).padStart(2, '0')).join(' '));
}
report('worktree', readFileSync('web/lib/newtab.js'));
report('HEAD', execSync('git show HEAD:web/lib/newtab.js', { maxBuffer: 1 << 24 }));
const res = await fetch('https://app.liquiditycharts.xyz/lib/newtab.js', { cache: 'no-store' });
report('PROD  (status ' + res.status + ')', Buffer.from(await res.arrayBuffer()));
