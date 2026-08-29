/**
 * List support tickets.
 *
 *   npm run tickets              newest first, all of them
 *   npm run tickets -- --since 2026-08-01
 *   npm run tickets -- --id 1a2b3c4d   one ticket in full
 *
 * Reads data/tickets/tickets.ndjson, which is what POST /api/feedback appends to.
 */
import { readTickets, TICKETS_FILE } from '../server/feedback.js';

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const since = flag('--since');
const id = flag('--id');

let list = readTickets();
if (since) list = list.filter((t) => t.ts >= since);
if (id) list = list.filter((t) => t.id === id);
list.sort((a, b) => (a.ts < b.ts ? 1 : -1));

if (!list.length) {
  console.log(`no tickets${since ? ` since ${since}` : ''} in ${TICKETS_FILE}`);
  process.exit(0);
}

if (id) {
  for (const t of list) {
    console.log(`#${t.id}  ${t.ts}  from ${t.ip}`);
    console.log(`reach out via: ${t.contact}\n`);
    console.log(t.message + '\n');
    for (const [k, v] of Object.entries(t.context)) console.log(`  ${k}: ${String(v)}`);
  }
  process.exit(0);
}

console.log(`${list.length} ticket${list.length === 1 ? '' : 's'}\n`);
for (const t of list) {
  const first = t.message.split('\n')[0]!.slice(0, 90);
  console.log(`#${t.id}  ${t.ts.slice(0, 16).replace('T', ' ')}  ${t.contact.padEnd(28).slice(0, 28)}  ${first}`);
}
console.log(`\nnpm run tickets -- --id <id>  for the full message`);
