/* THE PACING GUARD IN deploy/deploy.sh HAS TO BE RIGHT IN BOTH DIRECTIONS.
 *
 * It exists because fourteen deploys landed in twenty-two minutes on 2026-08-24 and roughly a
 * fifth of requests failed while they did. But a guard that holds a deploy back is a new way to
 * break the site, and the two cases it must never confuse look nearly identical from outside:
 *
 *   - a deploy landed thirty seconds ago -> wait; this one is redundant churn
 *   - the service restarted thirty seconds ago BY ITSELF -> ship now; that is a crash loop and
 *     the deploy in hand is probably the fix
 *
 * So this runs the guard for real - the exact lines lifted out of deploy.sh, not a copy of them -
 * against a stubbed `curl` and `git`, and checks what it decided. Extracting the live text is the
 * point: a copy would keep passing after someone edited the script.
 *
 * Run: npm run verify:deploypace
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, chmodSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let failures = 0;
const fail = (m) => { failures++; console.log(`  FAIL  ${m}`); };
const ok = (m) => console.log(`  ok    ${m}`);

/* ---------------------------------------------------------------- extraction */

const script = readFileSync('deploy/deploy.sh', 'utf8').split('\n');
const start = script.findIndex((l) => /^COOLDOWN=\$\{LC_COOLDOWN/.test(l));
/* The guard's own closer is the only `fi` back at column zero after it - everything nested is
   indented. Anchoring on that instead of a line number survives edits above and below. */
const end = start < 0 ? -1 : script.findIndex((l, i) => i > start && l === 'fi');
if (start < 0 || end < 0) {
  console.log('  FAIL  could not find the pacing guard in deploy/deploy.sh');
  process.exit(1);
}
const guard = script.slice(start, end + 1).join('\n');

const dir = join(tmpdir(), `lc-deploypace-${process.pid}`);
const bin = join(dir, 'bin');
rmSync(dir, { recursive: true, force: true });
mkdirSync(bin, { recursive: true });

/* The guard exits 0 when it decides there is nothing to do and falls through otherwise, so the
   marker after it answers the only question that matters: would this have deployed? */
const runner = join(dir, 'guard.sh');
writeFileSync(runner, `#!/usr/bin/env bash\nset -euo pipefail\n${guard}\necho WOULD_DEPLOY\n`);

const counter = join(dir, 'asks');
const asked = join(dir, 'ancestor-asks');
const q = (s) => JSON.stringify(s);

function stub(name, body) {
  const p = join(bin, name);
  writeFileSync(p, `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(p, 0o755);
}

const iso = (secondsAgo) => new Date(Date.now() - secondsAgo * 1000).toISOString().replace(/\.\d+Z$/, 'Z');
const version = (build, upSec, builtAgo) =>
  `{"boot":"b","build":"${build}","builtAt":"${iso(builtAgo)}","upSec":${upSec},"mem":{"rss":300}}`;

/**
 * @param {object}  o
 * @param {?string} o.json      what /api/version answers, or null for an unreachable box
 * @param {?string} o.json2     what it answers on the SECOND ask (the post-wait re-check)
 * @param {boolean} o.ancestor  whether the live commit contains HEAD
 * @param {?boolean} o.ancestor2 the answer from the second ask onwards, if it differs
 * @param {boolean} [o.known]   whether this checkout has the live commit at all
 * @param {object}  [o.env]     extra environment
 */
function run({ json, json2 = null, ancestor, ancestor2 = null, known = true, env = {} }) {
  writeFileSync(counter, '');
  writeFileSync(asked, '');
  stub('curl', json === null
    ? 'exit 22'
    : [
      `n=$(wc -c < ${q(counter)}); printf x >> ${q(counter)}`,
      'if [ "$n" -ge 1 ]; then',
      `cat <<'J'`, json2 ?? json, 'J',
      'else',
      `cat <<'J'`, json, 'J',
      'fi',
    ].join('\n'));
  /* `git cat-file -e` gates everything downstream, so `known` and `ancestor` are the two answers
     worth varying; the rest is whatever keeps the guard's own calls quiet.
     The ancestor answer is COUNTED, not constant: the interesting case - somebody else shipped
     this HEAD during the wait - is precisely one where the same question gets two answers, and a
     stub that could only give one made the check untestable. */
  stub('git', [
    'case "$1 $2" in',
    `  "cat-file -e") exit ${known ? 0 : 1} ;;`,
    '  "merge-base --is-ancestor")',
    `    n=$(wc -c < ${q(asked)}); printf x >> ${q(asked)}`,
    `    if [ "$n" -ge 1 ]; then exit ${(ancestor2 ?? ancestor) ? 0 : 1}; else exit ${ancestor ? 0 : 1}; fi ;;`,
    '  "rev-parse --short") echo deadbee ;;',
    '  *) exit 0 ;;',
    'esac',
  ].join('\n'));

  const t0 = Date.now();
  let out = '';
  let code = 0;
  try {
    out = execFileSync('bash', [runner], {
      encoding: 'utf8',
      env: { ...process.env, ...env, PATH: `${bin}:${process.env.PATH}` },
      timeout: 30_000,
    });
  } catch (e) {
    out = `${e.stdout || ''}${e.stderr || ''}`;
    code = e.status ?? 1;
  }
  return { out, code, ms: Date.now() - t0, deployed: /WOULD_DEPLOY/.test(out) };
}

/* ---------------------------------------------------------------- the cases */

console.log('\nwork already on the box does not deploy again');
{
  const r = run({ json: version('abc1234', 900, 900), ancestor: true });
  (!r.deployed && r.code === 0 ? ok : fail)('a live commit containing HEAD exits without deploying');
  (/already live/.test(r.out) ? ok : fail)('and says so');
}
{
  const r = run({ json: version('abc1234', 900, 900), ancestor: true, env: { LC_FORCE: '1' } });
  (r.deployed ? ok : fail)('LC_FORCE=1 deploys it anyway');
}

console.log('\na deploy that just landed is waited out, not piled onto');
{
  const r = run({ json: version('abc1234', 1, 1), ancestor: false, env: { LC_COOLDOWN: '4' } });
  (/waiting/.test(r.out) ? ok : fail)('it announces the wait');
  (r.ms >= 2500 ? ok : fail)(`it actually waits (${r.ms}ms)`);
  (r.deployed ? ok : fail)('and then deploys');
}
{
  /* The second ask names a different commit, and the git stub still says "not an ancestor" - so a
     guard that trusted its first answer instead of re-asking would look identical here except for
     shipping something it did not need to. */
  const r = run({
    json: version('abc1234', 1, 1),
    json2: version('fff9999', 1, 1),
    ancestor: false,
    env: { LC_COOLDOWN: '4' },
  });
  (r.deployed ? ok : fail)('it re-checks after the wait before deploying');
}
{
  const r = run({
    json: version('abc1234', 1, 1),
    json2: version('fff9999', 1, 1),
    ancestor: false,
    ancestor2: true,
    env: { LC_COOLDOWN: '4' },
  });
  (!r.deployed && /shipped while waiting/.test(r.out) ? ok : fail)(
    'a deploy that carried this HEAD while we waited cancels ours');
}

console.log('\nBUT A CRASHING BOX IS NEVER MADE TO WAIT');
{
  /* Up eight seconds, running code packed ten minutes ago: it restarted by itself. */
  const r = run({ json: version('abc1234', 8, 600), ancestor: false, env: { LC_COOLDOWN: '480' } });
  (!/waiting/.test(r.out) ? ok : fail)('a self-restarted process is not read as a fresh deploy');
  (/restarted on its own/.test(r.out) ? ok : fail)('and it says why it is not pacing');
  (r.deployed ? ok : fail)('the fix ships immediately');
  (r.ms < 5000 ? ok : fail)(`without sleeping (${r.ms}ms)`);
}

console.log('\nand anything it cannot read falls through to deploying');
const OPAQUE = [
  ['an unreachable box', { json: null, ancestor: false }],
  ['a body that is not JSON', { json: '<html>502 Bad Gateway</html>', ancestor: false }],
  ['JSON without the fields', { json: '{"boot":"b"}', ancestor: false }],
  ['a commit this checkout does not have', { json: version('abc1234', 1, 1), ancestor: false, known: false }],
];
for (const [name, opts] of OPAQUE) {
  const r = run({ ...opts, env: { LC_COOLDOWN: '480' } });
  (r.deployed && r.ms < 5000 ? ok : fail)(`${name}: deploys, without waiting`);
}

rmSync(dir, { recursive: true, force: true });
console.log(failures ? `\n${failures} FAILING` : '\nthe pacing guard paces churn and never a fix');
process.exitCode = failures ? 1 : 0;
