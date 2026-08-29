/* Run every renderer smoke test in one go, so `npm run check` covers the four rebuilt tabs.
 *
 * Each file drives its renderer against a counting canvas stub and fails on two things: a throw,
 * and a mode that draws nothing. Both look identical to a user - a setting that does not work - so
 * both are treated as failures here.
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
let failed = 0;

for (const f of ['tpo.mjs', 'markers.mjs', 'big-cpr.mjs', 'rekt.mjs']) {
  try {
    const out = execFileSync(process.execPath, [join(here, f)], { encoding: 'utf8' });
    process.stdout.write(out.trim().split('\n').slice(-1)[0] + '\n');
  } catch (e) {
    failed++;
    process.stdout.write(`FAILED ${f}\n${e.stdout ?? ''}${e.stderr ?? ''}\n`);
  }
}
process.exitCode = failed ? 1 : 0;
