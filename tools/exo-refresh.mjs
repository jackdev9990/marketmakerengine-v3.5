/* Refresh everything we know about his Exocharts install, in one command.
 *
 *   npm run exo:refresh            # uses the newest snapshot it can find
 *   npm run exo:refresh -- <dir>   # or a directory you name
 *
 * The pipeline is four steps and the previous attempt at this lived as four undocumented scripts in
 * a session scratchpad. That is exactly how the 2026-08-19 extraction ended up being redone from
 * scratch four days later: the knowledge was in a chat log, not in the repo. So it is one entry
 * point, it says what it is doing, and it refuses to guess.
 *
 * Getting the snapshot itself still needs him, once:
 *
 *   powershell -File tools/exo-snapshot.ps1 -OutDir <dir>
 *
 * Windows holds an exclusive lock on the store while Exocharts runs - a shared-mode read fails at
 * byte zero - so the app has to be closed for the copy. The script waits for that, copies, and
 * relaunches via Safe Launch, so his downtime is a couple of seconds.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

/** Find a directory holding exo_one.mv.db: the one named, else the newest under TEMP. */
function findSnapshot() {
  const named = process.argv[2];
  if (named) {
    if (existsSync(join(named, 'exo_one.mv.db'))) return named;
    throw new Error('no exo_one.mv.db in ' + named);
  }
  const candidates = [];
  const roots = [join(tmpdir(), 'exo-snapshot'), tmpdir()];
  for (const r of roots) {
    if (!existsSync(r)) continue;
    if (existsSync(join(r, 'exo_one.mv.db'))) candidates.push(r);
    for (const name of readdirSync(r)) {
      const dir = join(r, name);
      try {
        if (statSync(dir).isDirectory() && existsSync(join(dir, 'exo_one.mv.db'))) candidates.push(dir);
      } catch { /* unreadable entry, skip */ }
    }
  }
  if (!candidates.length) {
    throw new Error(
      'No snapshot found. Take one first:\n' +
      '  powershell -File tools/exo-snapshot.ps1\n' +
      'It waits for Exocharts to close, copies the store and relaunches the app.',
    );
  }
  candidates.sort((a, b) => statSync(join(b, 'exo_one.mv.db')).mtimeMs - statSync(join(a, 'exo_one.mv.db')).mtimeMs);
  return candidates[0];
}

const dir = findSnapshot();
const age = (Date.now() - statSync(join(dir, 'exo_one.mv.db')).mtimeMs) / 86_400_000;
console.log('snapshot: ' + dir);
console.log('taken   : ' + age.toFixed(1) + ' days ago');
if (age > 14) console.log('WARNING: over two weeks old. His settings may have moved on; re-run tools/exo-snapshot.ps1.');

const run = (script, cwd) => {
  console.log('\n== ' + script);
  execFileSync(process.execPath, [join(here, script)], { cwd, stdio: 'inherit' });
};

// Steps 1 and 2 read the store, so they run beside it. The store never leaves TEMP: it carries his
// account equity AND live Exocharts session tokens, which is why *.mv.db is gitignored.
copyFileSync(join(here, 'exo-settings-extract.mjs'), join(dir, 'exo-settings-extract.mjs'));
copyFileSync(join(here, 'exo-settings-coverage.mjs'), join(dir, 'exo-settings-coverage.mjs'));
copyFileSync(join(here, 'exo-settings-report.mjs'), join(dir, 'exo-settings-report.mjs'));
run('exo-settings-extract.mjs', dir);
run('exo-settings-coverage.mjs', dir);
run('exo-settings-report.mjs', dir);

for (const [from, to] of [
  ['EXO-SETTINGS-FULL.md', join(root, 'reference', 'EXO-SETTINGS-FULL.md')],
  ['exo-settings.json', join(root, 'reference', 'exo-settings.json')],
]) {
  copyFileSync(join(dir, from), to);
  console.log('wrote ' + to);
}

// The gap report reads the refreshed JSON from the repo, so it runs from the repo.
run('exo-gap-report.mjs', root);

// The hotkey and session reports read the raw blobs, so they take the snapshot directory. They are
// part of the refresh rather than one-off scripts precisely so they cannot quietly go stale.
console.log('\n== exo-hotkeys.mjs');
execFileSync(process.execPath, [join(here, 'exo-hotkeys.mjs'), dir], { cwd: root, stdio: 'inherit' });
console.log('\n== exo-sessions.mjs (his session presets, for reference/EXO-SESSIONS.md)');
execFileSync(process.execPath, [join(here, 'exo-sessions.mjs')], { cwd: dir, stdio: 'inherit' });

console.log('\nNow check our defaults against it:  npm run verify:exoparity');
