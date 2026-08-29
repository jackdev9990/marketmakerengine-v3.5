/* Every action a menu can dispatch must be answered by api.action. A menu entry that opens
   nothing is worse than a missing one: it teaches that the app is broken. */
import { readFileSync } from 'node:fs';

const app = readFileSync('web/app.js', 'utf8');
const menu = readFileSync('web/lib/menu.js', 'utf8');
const chrome = readFileSync('web/lib/chrome.js', 'utf8');

const declared = new Set();
for (const src of [menu, chrome]) {
  for (const m of src.matchAll(/action:\s*'([a-zA-Z0-9_]+)'/g)) declared.add(m[1]);
}
// what api.action actually handles
const handled = new Set();
for (const m of app.matchAll(/name === '([a-zA-Z0-9_]+)'/g)) handled.add(m[1]);
// plus the ones routed elsewhere by the ellipsis menu
for (const m of app.matchAll(/if \(id === '([a-zA-Z0-9_]+)'\)/g)) handled.add(m[1]);

const dead = [...declared].filter((a) => !handled.has(a)).sort();
console.log(`menu actions declared: ${declared.size}, handled: ${handled.size}`);
if (dead.length) {
  console.log('DEAD MENU ACTIONS (open nothing):');
  for (const d of dead) console.log('  ' + d);
  process.exit(1);
}
console.log('every menu action is answered');
