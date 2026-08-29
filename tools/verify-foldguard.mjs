/* The fold declines instead of dying, and only when it has to.
 *
 * Folding a journal costs about five and a half times the file in heap - 56MB in, 307MB peak,
 * measured on the box after the parse was already streamed. The journals grow about ninety
 * megabytes an hour across fifteen datasets, so an evening file needs more heap than this box can
 * ever be given, and what that looks like is not a slow chart: it is a V8 OOM, systemd restarting
 * into the same fold, and 502 until somebody wakes up. That happened at 05:47 on 2026-08-24.
 *
 * A guard that declines too eagerly is its own outage - bars silently lagging - so both directions
 * are checked here, against the real numbers from that box rather than round ones.
 *
 *   node tools/verify-foldguard.mjs
 */
import { readFileSync } from 'node:fs';

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

const src = readFileSync('src/live/recorder.ts', 'utf8');

/* The guard is a few lines of arithmetic inside the recorder, and the recorder opens sockets on
   import. Rather than boot all of that to test a ratio, the constants are read from the source and
   the decision is reproduced here - so the numbers this asserts are the numbers that ship. */
const num = (name) => {
  const m = new RegExp(`const ${name} = ([\\d.]+)`).exec(src);
  if (!m) throw new Error(`${name} is gone from recorder.ts - this gate is stale`);
  return Number(m[1]);
};
const PER_BYTE = num('HEAP_PER_BYTE');
const FLOOR = num('HEAP_FLOOR');
const fits = (fileMb, ceilingMb) => fileMb * 1048576 * PER_BYTE <= ceilingMb * 1048576 - FLOOR * 1048576;

/* EVERY path that parses a journal has to ask, and there are two of them. The scheduled fold dying
   is a restart nobody asked for; the on-demand one dying is a viewer opening a chart and taking the
   site down with them. It was the unguarded one for a while, on the strength of a comment saying
   "a few megabytes at worst" that stopped being true. */
const parses = [...src.matchAll(/parseTapeCsv\(/g)].length;
const guards = [...src.matchAll(/foldFits\(/g)].length - 1;      // less its own definition
check(`every journal parse is guarded (${parses} parse sites, ${guards} guards)`,
  parses > 0 && guards >= parses,
  'an unguarded parseTapeCsv is a page load that can OOM the box');
check('and the guard is asked BEFORE the file is parsed',
  src.indexOf('foldFits(file') < src.indexOf('parseTapeCsv(file'),
  'the point of it is to not do the work');

/* PRODUCTION'S CEILING IS 680MB - see deploy/liquiditycharts-memory.conf. Every case below is
   stated against that, because it is the one that decides whether the site stays up tonight. */
const CEILING = 680;

/* The measured case: 56MB in, 307MB peak, and it folded fine. A guard that declines this is an
   outage of its own kind - bars silently lagging on a fold that was never in danger. */
check('the 56MB journal that was measured folding still folds', fits(56, CEILING),
  `${Math.round(56 * PER_BYTE)}MB needed, ${CEILING - FLOOR}MB sparable`);

/* The evening case. ETHUSDT was 56MB at 06:00 and gains roughly six an hour. */
check('a 200MB evening journal is declined', !fits(200, CEILING),
  `${Math.round(200 * PER_BYTE)}MB needed - this is the one that OOMs the process`);
check('and no ceiling this 956MB box could be given would take it', !fits(200, 900),
  'which is the whole argument for folding only the tail');

/* Where it turns over, stated out loud: this is the size at which a dataset starts lagging, and
   somebody should be able to read it off this line rather than derive it in an incident. */
const edge = Math.floor((CEILING - FLOOR) / PER_BYTE);
check(`the turnover is ${edge}MB of journal at a ${CEILING}MB ceiling`,
  fits(edge, CEILING) && !fits(edge + 2, CEILING));

/* Ordinary days must never be touched by this. */
check('a small journal folds', fits(2, CEILING) && fits(8, CEILING));
check('an empty journal folds', fits(0, CEILING));
check('a bigger ceiling buys proportionally more journal',
  fits(edge + 20, CEILING + 120) && !fits(edge + 20, CEILING));

/* The log has to be findable and must not repeat every fifteen minutes forever. */
check('a declined fold is loud', /FOLD DECLINED/.test(src));
check('and says it once per file rather than every cycle', /declined\.has\(key\)/.test(src));
check('and says so again when it recovers', /there is room now/.test(src));

console.log(failed ? `\n${failed} check(s) failed` : '\nthe fold declines only when folding would kill it');
process.exitCode = failed ? 1 : 0;
