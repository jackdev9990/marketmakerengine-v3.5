/* HYPE staking rows, against transactions that really happened.
 *
 * The watcher reads a kind of action that is rare enough that a twelve-minute sample of the whole
 * chain carried none of it - so "it works" cannot be established by watching, and the shape it
 * reads had to be confirmed against real transactions instead. The four below are exactly those:
 * pulled from delegatorHistory for three wallets that stake, then handed to the explorer's
 * txDetails, which returned what it calls each one. Their `wei` values reconcile to the decimal
 * amounts delegatorHistory reports for the same hashes, which is what pins the divisor.
 *
 * So this gate is the sample the stream would not give: the fixtures are the venue's own answers,
 * and it drives the watcher with them.
 *
 *   node tools/verify-stake.mjs
 */
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs';

let fails = 0;
const check = (name, ok, detail = '') => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? `   ${detail}` : ''}`);
  if (!ok) fails++;
};

/* ITS OWN QUEUE FILE, and its own clock. The point of this file existing at all is a seven-day
   round trip - initiate, write, restart, mature - and the only way to check that in a gate is to
   make the seven days short and to keep the whole thing away from the queue the live feed reads.
   Set before the import, because the module reads them once. */
const DIR = 'data/hl';
const QUEUE = `${DIR}/pending-unstakes.verify.json`;
mkdirSync(DIR, { recursive: true });
rmSync(QUEUE, { force: true });
process.env.HL_UNSTAKE_PATH = QUEUE;
process.env.HL_UNSTAKE_SWEEP_MS = '250';
/* Long enough that the initiation, the queue and the file are all checked while it is still
   PENDING - the row must not appear before its time - and short enough to then wait for. */
process.env.HL_UNSTAKE_MS = '7000';

const { noteStakeTx, startHlStake, hlStakeStatus } = await import('../src/live/hlStake.ts');

/* THE VENUE'S OWN ANSWERS. txDetails, verbatim apart from the fields the watcher never reads. */
const CDEPOSIT = {
  time: 1764800451865,
  user: '0x488d2a9b70cc18ef66057a48ab3d59da1c59fe08',
  action: { type: 'cDeposit', wei: 301906317082629, nonce: 1764800445694 },
  hash: '0xfb599be4591a5faffcd30430b2766202052700c9f41d7e829f224737181e399a',
};
/* The venue's transaction, with its timestamp moved to now. Everything being checked about it is
   in the `wei` and the shape; the original moment is months ago, and a withdrawal that matured
   months ago is correctly DROPPED rather than printed - see LATE_MS - which would leave the one
   row that no transaction can ever confirm untested. */
const CWITHDRAW = {
  time: Date.now(),
  user: '0x393d0b87ed38fc779fd9611144ae649ba6082109',
  action: { type: 'cWithdraw', wei: 16957843406916, nonce: 0 },
  hash: '0x6ada5cd62318465e6c54043cfa5ece0203ab00bbbe1b65300ea30828e21c2049',
};
/* The one that must NOT produce a row: the same wallet's tokenDelegate for the same HYPE it had
   just cDeposited. Counting both is how one event becomes two rows. */
const DELEGATE = {
  time: 1778712435346,
  user: '0x488d2a9b70cc18ef66057a48ab3d59da1c59fe08',
  action: { type: 'tokenDelegate', validator: '0x420a4ed7b6bb361da586868adec2f2bb9ab75e66', wei: 304585930418357, isUndelegate: true },
  hash: '0x2add560f3e05703e2c57043b55e75d02012700f4d9088f10cea60161fd094a28',
};
const SMALL = {
  time: Date.now(),
  user: '0x1111111111111111111111111111111111111111',
  action: { type: 'cDeposit', wei: 99_999 * 1e8 },
  hash: '0xsmall',
};

const rows = [];
startHlStake((e) => rows.push(e));

/* The decimal amounts delegatorHistory reports for these same two hashes. */
const DEPOSIT_HYPE = 3019063.1708262898;
const WITHDRAW_HYPE = 169578.43406916;

check('a tokenDelegate is not a row', noteStakeTx(DELEGATE) === false);
check('a staking action is claimed even when it is too small', noteStakeTx(SMALL) === true);
check('and produces no row', rows.length === 0, `${rows.length} rows`);

noteStakeTx(CDEPOSIT);
/* The mark is fetched, so the row lands a tick later. */
await new Promise((r) => setTimeout(r, 2500));

const dep = rows.find((r) => r.stake === 'staked');
check('a cDeposit is a Staked row', !!dep);
if (dep) {
  check('with the amount delegatorHistory reports for that hash',
    Math.abs(dep.size - DEPOSIT_HYPE) < 0.01, `${dep.size} vs ${DEPOSIT_HYPE}`);
  check('priced, so it can sort and filter with every other row', dep.usd > 0 && dep.price > 0,
    `$${Math.round(dep.usd).toLocaleString()} at $${dep.price}`);
  check('and it names the wallet that signed it', dep.address === CDEPOSIT.user);
}

/* THE STREAM DOUBLES - hlChain found that, and this watcher keeps its own hash set. */
const before = rows.length;
noteStakeTx(CDEPOSIT);
await new Promise((r) => setTimeout(r, 500));
check('the same transaction twice is one row', rows.length === before, `${rows.length - before} extra`);

/* THE SEVEN-DAY QUEUE. The initiation prints now; the finalization is scheduled, because nothing
   on the chain signs the moment a withdrawal matures - see the header. */
noteStakeTx(CWITHDRAW);
await new Promise((r) => setTimeout(r, 2500));
const init = rows.find((r) => r.stake === 'unstake');
check('a cWithdraw is an Unstake Initiated row', !!init);
if (init) {
  check('with the amount delegatorHistory reports for that hash',
    Math.abs(init.size - WITHDRAW_HYPE) < 0.01, `${init.size} vs ${WITHDRAW_HYPE}`);
}
check('no finalization is invented at the same time',
  !rows.some((r) => r.stake === 'unstaked'));

const st = hlStakeStatus();
check('the maturity is queued', st.pending >= 1, `${st.pending} pending`);
check('the floor is the measured one', st.floorHype === 100_000, `${st.floorHype} HYPE`);

/* IT IS ON DISK, which is the whole reason this file touches disk: a timer in memory, on a box
   that deploys several times a day, never fires. */
check('the queue is on disk', existsSync(QUEUE));
const saved = existsSync(QUEUE) ? JSON.parse(readFileSync(QUEUE, 'utf8')) : [];
check('with one entry for the withdrawal', saved.length === 1, `${saved.length} entries`);
if (saved[0]) {
  check('scheduled the queue length after the initiation',
    Math.abs(saved[0].at - (CWITHDRAW.time + 7000)) < 50,
    `${saved[0].at - CWITHDRAW.time}ms`);
  check('and it remembers the amount, not just the time',
    Math.abs(saved[0].size - WITHDRAW_HYPE) < 0.01);
}

/* AND THE MATURITY PRINTS, on its own, with nothing arriving to prompt it. This is the row the
   reference channel schedules rather than reads - see the header - so it is also the one thing
   here that no transaction will ever confirm. Either the sweep emits it or the feed silently
   loses a row a week. */
await new Promise((r) => setTimeout(r, 5200));
const fin = rows.find((r) => r.stake === 'unstaked');
check('the withdrawal matures into an Unstake Finalized row', !!fin);
if (fin) {
  check('for the amount that went into the queue', Math.abs(fin.size - WITHDRAW_HYPE) < 0.01);
  check('stamped when it matured, not when it was initiated',
    Math.abs(fin.ts - (CWITHDRAW.time + 7000)) < 50, `${fin.ts - CWITHDRAW.time}ms after`);
  check('and it names the same wallet', fin.address === CWITHDRAW.user);
}
check('the queue is empty afterwards', hlStakeStatus().pending === 0, `${hlStakeStatus().pending} left`);
check('and the file no longer holds it',
  !existsSync(QUEUE) || JSON.parse(readFileSync(QUEUE, 'utf8')).length === 0);

rmSync(QUEUE, { force: true });

console.log(fails ? `\nverify:stake - ${fails} problem${fails > 1 ? 's' : ''}` : '\nstaking rows match the venue');
process.exit(fails ? 1 : 0);
