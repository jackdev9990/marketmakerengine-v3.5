/* HYPE staking rows: what the watcher does with a balance that moved.
 *
 * The events it publishes are DIFFERENCES between two readings of `delegatorSummary`, not
 * transactions - the chain's own transaction stream turned out to deliver about one transaction
 * per block against real counts in the thousands, so a staking action would essentially never
 * appear in it. See the header of src/live/hlStake.ts.
 *
 * That makes the failure modes specific and worth pinning: republishing a wallet's whole existing
 * balance the first time it is read, publishing on a balance that went DOWN, publishing something
 * under the floor - and losing the maturity, which is the one row no transaction will ever confirm
 * because nothing on the chain signs it.
 *
 * The numbers below are real. 169,578.43406916 HYPE is a withdrawal this account really queued
 * (hash 0x6ada5cd6...) and 3,019,063.1708262898 is a real staking deposit (0xfb599be4...); both
 * were read back from `delegatorHistory` and confirmed against the explorer's `txDetails`.
 *
 *   npm run verify:stake
 */
import { mkdirSync, rmSync, existsSync, readFileSync } from 'node:fs';

let fails = 0;
const check = (name, ok, detail = '') => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? `   ${detail}` : ''}`);
  if (!ok) fails++;
};

/* ITS OWN QUEUE FILE, AND ITS OWN CLOCK. The point of that file existing is a seven-day round trip
   - initiate, write, restart, mature - and the only way to check it in a gate is to make the seven
   days short and keep the whole thing away from the queue the live feed reads. Set before the
   import, because the module reads them once. */
const DIR = 'data/hl';
const QUEUE = `${DIR}/pending-unstakes.verify.json`;
mkdirSync(DIR, { recursive: true });
rmSync(QUEUE, { force: true });
process.env.HL_UNSTAKE_PATH = QUEUE;
process.env.HL_UNSTAKE_SWEEP_MS = '250';
/* Long enough that the initiation, the queue and the file are all checked while it is still
   PENDING - the row must not appear before its time - and short enough to then wait for. */
process.env.HL_UNSTAKE_MS = '7000';
/* No rotation of its own: this drives reconcile() directly, so the pass must not also be out
   spending the venue's budget on the real leaderboard while it runs. */
process.env.HL_STAKE_TICK_MS = '3600000';
/* A FIXED MARK. What this file is worth checking on is which balance movements become rows and
   which do not; none of that is about the price, and asking the venue for one over an endpoint
   that answers 429 often enough to see it in a minute of testing turns the run into a coin toss.
   $44.31 is roughly where HYPE was when these rows were designed. */
process.env.HL_STAKE_PRICE = '44.31';

const { reconcile, startHlStake, hlStakeStatus } = await import('../src/live/hlStake.ts');

const WHALE = '0x393d0b87ed38fc779fd9611144ae649ba6082109';
const OTHER = '0x488d2a9b70cc18ef66057a48ab3d59da1c59fe08';
/* The real amounts, from the two transactions named in the header. */
const QUEUED = 169578.43406916;
const STAKED = 3019063.1708262898;

const rows = [];
startHlStake((e) => rows.push(e), () => []);

/* A row is published a moment after the balance moves, because the USD figure comes from a mark
   this process may not have fetched yet - and the FIRST one waits on that fetch. Waiting for the
   row rather than sleeping a guessed number of milliseconds is the difference between a gate and a
   coin toss; the settle below is for the assertions that need to know nothing ARRIVED. */
const settle = (ms = 700) => new Promise((r) => setTimeout(r, ms));
const waitRow = async (pred, ms = 15000) => {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const hit = rows.find(pred);
    if (hit) return hit;
    await settle(100);
  }
  return null;
};

/* A WALLET'S FIRST READING IS A BASELINE, NEVER A ROW. Without this rule every restart would
   republish every staked balance on the leaderboard as though it had just happened - and these are
   eight-figure balances, so it would be the loudest possible way to be wrong. */
reconcile(WHALE, { delegated: 13_752_620, queued: 0 });
reconcile(OTHER, { delegated: 3_064_206, queued: 0 });
await settle();
check('a first reading publishes nothing', rows.length === 0, `${rows.length} rows`);
check('and is counted as a baseline, not as a read that found nothing',
  hlStakeStatus().baselines === 2, `${hlStakeStatus().baselines}`);

/* MOVEMENT UNDER THE FLOOR IS NOT A ROW. Ordinary staking is small and constant - the ledger says
   ten records a day across 190 leaderboard wallets - and most of it is nowhere near 100K HYPE. */
reconcile(OTHER, { delegated: 3_064_206 + 99_999, queued: 0 });
await settle();
check('a move under the floor is not a row', rows.length === 0, `${rows.length} rows`);

/* A BALANCE THAT WENT DOWN IS NOT A STAKE. Unstaking moves HYPE out of `delegated` and into the
   pending queue, so one number falls as the other rises; reading the magnitude rather than the
   direction would print "Staked" for an unstake. */
reconcile(OTHER, { delegated: 1_000_000, queued: 0 });
await settle();
check('a balance falling is not a Staked row', rows.length === 0, `${rows.length} rows`);

/* THE STAKE. */
reconcile(OTHER, { delegated: 1_000_000 + STAKED, queued: 0 });
const dep = await waitRow((r) => r.stake === 'staked', 25000);
check('a delegated balance rising past the floor is a Staked row', !!dep);
if (dep) {
  check('for the amount that moved, not the balance', Math.abs(dep.size - STAKED) < 0.01,
    `${dep.size} vs ${STAKED}`);
  check('priced from the mark, so it sorts and filters with every other row',
    dep.price === 44.31 && Math.abs(dep.usd - STAKED * 44.31) < 1,
    `$${Math.round(dep.usd).toLocaleString()} at $${dep.price}`);
  check('and it names the wallet', dep.address === OTHER);
  check('and it is HYPE', dep.coin === 'HYPE');
}

/* THE SEVEN-DAY QUEUE. The initiation prints now; the finalization is scheduled, because nothing
   on the chain signs the moment a withdrawal matures. The queue length is not a guess: 208 pairs
   off the venue's own ledger, every one 7.00000 days, worst 1.1 seconds. */
const before = rows.length;
reconcile(WHALE, { delegated: 13_752_620 - QUEUED, queued: QUEUED });
const init = await waitRow((r) => r.stake === 'unstake', 25000);
await settle();
check('a pending withdrawal appearing is an Unstake Initiated row', !!init);
if (init) {
  check('for the amount that entered the queue', Math.abs(init.size - QUEUED) < 0.01,
    `${init.size} vs ${QUEUED}`);
}
check('and the balance it left behind does not also print as a stake',
  rows.length - before === 1, `${rows.length - before} rows`);
check('no finalization is invented at the same time',
  !rows.some((r) => r.stake === 'unstaked'));

const st = hlStakeStatus();
check('the maturity is queued', st.pending === 1, `${st.pending} pending`);
check('the floor is the measured one', st.floorHype === 100_000, `${st.floorHype} HYPE`);

/* IT IS ON DISK, which is the whole reason this file touches disk: a seven-day timer in memory, on
   a box that deploys several times a day, never fires. */
check('the queue is on disk', existsSync(QUEUE));
const read = () => (existsSync(QUEUE) ? JSON.parse(readFileSync(QUEUE, 'utf8')) : {});
const saved = read();
check('with one entry for the withdrawal', saved.pending?.length === 1, `${saved.pending?.length} entries`);
if (saved.pending?.[0]) {
  check('and it remembers the amount, not just the time',
    Math.abs(saved.pending[0].size - QUEUED) < 0.01);
}
/* AND THE WALK IS IN THERE TOO, which is the other thing this file is for. The slow walk takes
   forty minutes over six thousand accounts and this box is deployed to every few minutes: started
   from zero each time it never finished, so the rotation that publishes rows never began. Every
   wallet already read has to survive a restart, and so does the place the walk got to. */
check('the wallets already read are on disk with it',
  Array.isArray(saved.held) && saved.held.length >= 2, `${saved.held?.length ?? 0} wallets`);
check('each with the balances they were last seen holding',
  saved.held?.every((r) => Array.isArray(r) && typeof r[0] === 'string' && Number.isFinite(r[1]) && Number.isFinite(r[2])));
check('and where the walk had got to', Number.isFinite(saved.discoverCursor),
  `cursor ${saved.discoverCursor}`);

/* AND THE MATURITY PRINTS, on its own, with nothing arriving to prompt it. Either the sweep emits
   it or the feed silently loses a row a week. */
const fin = await waitRow((r) => r.stake === 'unstaked', 25000);
await settle();
check('the withdrawal matures into an Unstake Finalized row', !!fin);
if (fin) {
  check('for the amount that went into the queue', Math.abs(fin.size - QUEUED) < 0.01);
  check('stamped when it matured, not when it was initiated',
    !!init && Math.abs(fin.ts - (init.ts + 7000)) < 400, `${fin.ts - (init?.ts ?? 0)}ms after`);
  check('and it names the same wallet', fin.address === WHALE);
}
check('the queue is empty afterwards', hlStakeStatus().pending === 0, `${hlStakeStatus().pending} left`);
check('and the file no longer holds it', (read().pending ?? []).length === 0);

/* A RESTART RESUMES rather than starting over - the whole point of writing the walk down. Loading
   the module a second time is as close to a restart as a gate gets: same file, fresh state. */
const fresh = await import(`../src/live/hlStake.ts?restart=${Date.now()}`);
const after = [];
fresh.startHlStake((e) => after.push(e), () => []);
const st2 = fresh.hlStakeStatus();
check('a restart resumes the wallets it had already read', st2.known >= 2, `${st2.known} known`);
check('and does not republish their balances as new rows', after.length === 0, `${after.length} rows`);

rmSync(QUEUE, { force: true });

console.log(fails ? `\nverify:stake - ${fails} problem${fails > 1 ? 's' : ''}` : '\nstaking rows follow the balances');
process.exit(fails ? 1 : 0);
