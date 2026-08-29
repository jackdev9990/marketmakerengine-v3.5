/* The deposit watcher reads Hyperliquid's transaction stream the way the stream actually is.
 *
 * Everything in hlChain.ts that decides whether a transaction is a deposit is a pure function of
 * one transaction, so it can be checked against real ones. tools/fixtures/hl-explorer-txs.ndjson is
 * a live capture off `explorerTxs` - every value-moving action seen in one window, verbatim,
 * including the stream's double delivery.
 *
 * Two of the numbers in here were established by reading the same transfer out of the recipient's
 * own ledger, and they are the ones a future change is most likely to get wrong:
 *
 *   the stream said wei 9732713300   the ledger said 97.327133   -> USDC wei are 1e8
 *   the stream said wei 20000000000000  the ledger said 200000.0 -> and it holds at size
 */
import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const FIXTURE = 'tools/fixtures/hl-explorer-txs.ndjson';
let bad = 0;
const check = (name, ok, detail = '') => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? `   ${detail}` : ''}`);
  if (!ok) bad++;
};

/* tsx is a dev dependency and this runs inside `npm run check`, so the module is imported through
   it rather than compiled first - the same way the other TypeScript gates in here do it. */
const { usdcMoved, arrivalOf, twapOrderUser } = await import(pathToFileURL('src/live/hlChain.ts').href);

/* ---- the scale, which is the one number that cannot be reasoned about ---- */
check('USDC wei are 1e8', usdcMoved({ token: 0, wei: 9732713300 }).toFixed(6) === '97.327133',
  `${usdcMoved({ token: 0, wei: 9732713300 })}`);
check('and it holds at size', usdcMoved({ token: 0, wei: 20000000000000 }) === 200000,
  `${usdcMoved({ token: 0, wei: 20000000000000 })}`);

/* ---- the shapes a signed action arrives in ---- */
check('usdSend names no token', usdcMoved({ destination: '0xa', amount: '3070000.0' }) === 3070000);
check('spotSend names USDC', usdcMoved({ token: 'USDC:0x6d1e7cde53ba9467b783cb7c530ce054', amount: '2500000.5' }) === 2500000.5);
check('another token is not a deposit', Number.isNaN(usdcMoved({ token: 'HYPE:0x0d01dc56dcaaca66ad901c959b4011ec', amount: '1000' })));
check('a token id that is not USDC is not a deposit', Number.isNaN(usdcMoved({ token: 7, wei: 100 })));
check('an order is not a deposit', Number.isNaN(usdcMoved({ type: 'order', orders: [] })));
check('nothing at all is not a deposit', Number.isNaN(usdcMoved(null)));

/* ---- arrival, which is what separates a transfer from an account shuffling its own books ---- */
check('a destination is an arrival',
  arrivalOf({ user: '0xAAAA000000000000000000000000000000000001', action: { destination: '0xbbbb000000000000000000000000000000000002' } })?.to
  === '0xbbbb000000000000000000000000000000000002');
check('lower-cased on the way out',
  arrivalOf({ user: '0xAAAA000000000000000000000000000000000001', action: { destination: '0xBBBB000000000000000000000000000000000002' } })?.from
  === '0xaaaa000000000000000000000000000000000001');
check('sending to yourself is not an arrival',
  arrivalOf({ user: '0xaaaa000000000000000000000000000000000001', action: { destination: '0xaaaa000000000000000000000000000000000001' } }) === null);
check('no destination is not an arrival', arrivalOf({ user: '0xaaaa', action: { type: 'order' } }) === null);
check('a malformed destination is not an arrival',
  arrivalOf({ user: '0xaaaa000000000000000000000000000000000001', action: { destination: 'not-an-address' } }) === null);

/* ---- and the capture itself ---- */
if (!existsSync(FIXTURE)) {
  check(`${FIXTURE} exists`, false, 'capture one with tools/hl-explorer-capture.mjs');
} else {
  const rows = readFileSync(FIXTURE, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  check('the capture holds real transactions', rows.length > 0, `${rows.length} rows`);

  /* THE DOUBLE DELIVERY, which is the whole reason hlChain dedupes on hash. If this ever stops
     being true the dedupe is harmless; if it is true and the dedupe goes, every deposit prints
     twice. The fixture is the evidence that it was true. */
  const hashes = rows.map((r) => r.hash);
  const distinct = new Set(hashes);
  check('the stream delivers transactions more than once',
    distinct.size < hashes.length, `${hashes.length} rows, ${distinct.size} hashes`);

  /* Every USDC mover in the capture reads as a positive amount, and nothing else does. */
  let usdc = 0;
  let arrivals = 0;
  for (const r of rows) {
    const v = usdcMoved(r.action);
    if (Number.isFinite(v)) {
      usdc++;
      if (!(v > 0)) check(`a USDC mover has a positive amount (${r.hash?.slice(0, 12)})`, false, `${v}`);
      if (arrivalOf(r)) arrivals++;
    }
  }
  check('the capture contains USDC movers', usdc > 0, `${usdc} of ${rows.length}`);
  check('and they resolve to arrivals', arrivals > 0, `${arrivals}`);

  /* A twapOrder moves no USDC - it is an intention, not a transfer - and reading one as a deposit
     is the mistake the shape test exists to prevent. What it IS, is the venue naming a wallet that
     just placed one, which is how the TWAP watcher hears about an order before any of it fills. */
  const twaps = rows.filter((r) => r.action?.type === 'twapOrder');
  if (twaps.length) {
    check('a TWAP order is not read as a deposit', twaps.every((r) => Number.isNaN(usdcMoved(r.action))));
    check('and it names the wallet that placed it',
      twaps.every((r) => /^0x[0-9a-f]{40}$/.test(String(twapOrderUser(r)))),
      twaps.map((r) => twapOrderUser(r)).join(' '));
  }
  check('nothing else is read as a placement',
    rows.filter((r) => r.action?.type !== 'twapOrder').every((r) => twapOrderUser(r) === null));
}

console.log(bad ? `\n${bad} problem(s) in the chain watcher` : '\nthe chain watcher reads the stream as captured');
process.exit(bad ? 1 : 0);
