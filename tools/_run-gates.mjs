/* Runs the full `check` gate chain minus the steps named in SKIP, printing one line per
   failure. Usage: node tools/_run-gates.mjs */
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const p = require('../package.json');
const m = /typecheck && (.*)$/.exec(p.scripts.check);
const SKIP = new Set(['verify:deploypace']);
const steps = m[1].split(' && ').map((s) => s.replace('npm run ', '')).filter((s) => !SKIP.has(s));
const fails = [];
for (const s of steps) {
  try {
    execSync(`npm run ${s}`, { stdio: 'pipe' });
  } catch {
    fails.push(s);
    console.log(`FAIL ${s}`);
  }
}
console.log(`DONE ${steps.length} steps, ${fails.length} failing${fails.length ? ': ' + fails.join(',') : ''}`);
