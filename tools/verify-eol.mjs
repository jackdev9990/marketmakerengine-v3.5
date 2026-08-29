/* No carriage returns in anything the SERVER executes.
 *
 *   node tools/verify-eol.mjs [root]
 *
 * `git archive` applies core.autocrlf, which is `true` on the Windows machine this repository is
 * deployed from. The blobs are LF in the object store, `git show HEAD:deploy/catchup.sh` is LF,
 * `git ls-files --eol` says i/lf - and the box receives CRLF. Every check that reads the tree or
 * the index reads the right bytes; only the box sees the wrong ones.
 *
 * bash does not accept `set -euo pipefail\r`. liquiditycharts-catchup.service exited 2 the instant
 * it started, every night from 2026-08-21, with nothing user-visible and one line of
 * status=2/INVALIDARGUMENT in a journal nobody reads. Catch-up is what repairs holes in the
 * archive, so three days of gaps became permanent - which is what "candles are missing" was.
 *
 * .gitattributes pins `text eol=lf` for these files and is the actual fix. This is the check that
 * the fix is still in force, and the deploy runs it against the EXTRACTED ARCHIVE rather than the
 * working tree, because the tree is not what goes to the box.
 *
 * In node rather than in the shell on purpose: the first version of this used `grep -rlU $'\r'`
 * and Git Bash mangled the CR out of the pattern, so grep ran with an EMPTY pattern and reported
 * every file it looked at. A guard that cries wolf is worse than no guard - it gets deleted.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const ROOT = process.argv[2] ?? '.';
/* Extensions the box either executes or parses with something that treats CR as content. */
const WATCHED = new Set(['.sh', '.service', '.timer', '.conf']);
const SKIP = new Set(['node_modules', '.git', 'data', 'dist']);

const offenders = [];
let checked = 0;

function walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;               // an unreadable directory is not this check's business
  }
  for (const e of entries) {
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    if (!e.isFile()) continue;
    if (!WATCHED.has(extname(e.name))) continue;
    checked++;
    /* Read as BYTES. Decoding to a string first is how a check for a byte stops being one. */
    let buf;
    try {
      if (statSync(p).size > 4 << 20) continue;
      buf = readFileSync(p);
    } catch { continue; }
    const i = buf.indexOf(0x0d);
    if (i >= 0) {
      const line = buf.subarray(0, i).toString('utf8').split('\n').length;
      offenders.push({ path: p, line });
    }
  }
}

walk(ROOT);

if (offenders.length) {
  console.log('CARRIAGE RETURNS in files the box executes:');
  for (const o of offenders) console.log(`  ${o.path}  (first at line ${o.line})`);
  console.log('');
  console.log('bash rejects "set -euo pipefail\\r" and exits 2 before running a single line.');
  console.log('Check .gitattributes still pins `text eol=lf` for *.sh, *.service, *.timer and');
  console.log('nginx.conf, then re-commit so the attribute is applied to the archive.');
  process.exitCode = 1;
} else {
  console.log(`${checked} executable and config files checked, none carry CR`);
}
