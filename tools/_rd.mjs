import { readFileSync } from 'node:fs';
const j = JSON.parse(readFileSync(process.argv[2], 'utf8')).result;
const DONE = [
  'Colour-picker Apply', 'Settings checkboxes read as unchecked', 'Theme panel', 'Theme preset buttons',
  'Five clickable list rows', 'Twelve hardcoded hover', '--accent only exists', '--accent is undefined',
  'Settings field focus is identical',
];
const left = j.confirmed.filter((f) => !DONE.some((d) => f.title.includes(d)));
console.log(`remaining: ${left.length}\n`);
for (const f of left) {
  const file = f.file.split(/[\/]/).slice(-2).join('/');
  console.log(`### [${f.severity}] ${file}:${f.line}`);
  console.log(f.title);
  console.log('PROBLEM: ' + f.problem.replace(/\s+/g, ' ').slice(0, 260));
  console.log('FIX: ' + f.fix.replace(/\s+/g, ' ').slice(0, 340));
  console.log('');
}
