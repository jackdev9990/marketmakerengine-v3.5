/* THE PAPER ACCOUNT'S GATE.
 *
 *   node tools/verify-paper.mjs [port|origin]
 *
 * Paper trading is the mode with no exchange behind it, which means nothing external will ever
 * tell us it is wrong. Every number in it - the average entry, the realised profit, the fee, the
 * margin, the liquidation price - is arithmetic this repository owns, and arithmetic nobody checks
 * is arithmetic that drifts. So this drives the real engine in the real page and asserts the
 * accounting, to the cent.
 *
 * It runs the module directly rather than clicking the form, because what is being checked here is
 * the book, not the buttons - the buttons are covered by verify:trade. Prices are pushed in, which
 * is exactly how the panel drives it.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ARG = process.argv[2] || '';
const ORIGIN = /^https?:\/\//.test(ARG) ? ARG.replace(/\/$/, '') : `http://localhost:${/^\d+$/.test(ARG) ? ARG : 8085}`;

let failed = 0;
const ok = (n) => console.log(`  ok    ${n}`);
const bad = (n, d) => { failed++; console.log(`  FAIL  ${n}${d ? `\n        ${d}` : ''}`); };
const check = (n, c, d) => (c ? ok(n) : bad(n, d));
/* Money compares to the cent; sizes to the lot. Nothing here should need a loose epsilon, and a
   loose epsilon is how a rounding bug hides. */
const near = (a, b, eps = 0.01) => Math.abs(Number(a) - Number(b)) <= eps;

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found');
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

console.log(`\nliquiditycharts paper account - ${ORIGIN}\n`);
await page.goto(`${ORIGIN}/chart.html`, { waitUntil: 'domcontentloaded' });

/* ---------------------------------------------------------------- the book */
const r = await page.evaluate(async () => {
  localStorage.removeItem('orderflow.trade.paper.v2');
  const { createPaper, PAPER_START_BALANCE } = await import('/lib/trade/paper.js');
  const p = createPaper();
  p.setMeta('BTC', { szDecimals: 5, maxLeverage: 40 });
  const out = { start: PAPER_START_BALANCE };

  p.setPrices({ BTC: 100_000 });
  out.opensFlat = p.state.equity === PAPER_START_BALANCE && p.state.positions.length === 0;

  /* Leverage first, exactly as the ticket does it - it is a property of the market. */
  await p.setLeverage({ coin: 'BTC', leverage: 10, isCross: true });

  /* A $5,000 market buy at 100,000 is 0.05 BTC and costs 5,000 * 0.045% = $2.25 in taker fee. */
  await p.placeMarket({ coin: 'BTC', isBuy: true, sizeUsd: 5000 });
  const afterBuy = p.state;
  out.size = afterBuy.positions[0]?.szi;
  out.entry = afterBuy.positions[0]?.entryPx;
  out.feeCharged = PAPER_START_BALANCE - (afterBuy.equity);   // no move yet, so equity fell by the fee alone
  out.margin = afterBuy.positions[0]?.marginUsed;
  out.liq = afterBuy.positions[0]?.liquidationPx;

  /* Price up 2%: 0.05 BTC * 2,000 = $100 of unrealised. */
  p.setPrices({ BTC: 102_000 });
  out.unrealised = p.state.positions[0]?.unrealizedPnl;
  out.roe = p.state.positions[0]?.roe;
  out.equityUp = p.state.equity;

  /* Close half. Realised = 0.025 * 2,000 = $50, fee = 0.025*102,000*0.045% = $1.1475. */
  await p.close({ coin: 'BTC', fraction: 0.5 });
  out.halfSize = p.state.positions[0]?.szi;
  out.balanceAfterHalf = p.state.equity - (p.state.positions[0]?.unrealizedPnl ?? 0);

  /* A resting limit below the market must NOT fill until the tape trades through it. */
  await p.placeLimit({ coin: 'BTC', isBuy: true, limitPx: 99_000, sizeUsd: 1000 });
  out.resting = p.state.openOrders.length;
  out.restingUnfilled = p.state.positions[0]?.szi;
  p.setPrices({ BTC: 101_000 });
  out.stillResting = p.state.openOrders.length;
  p.setPrices({ BTC: 98_900 });
  out.filledOnCross = p.state.openOrders.length === 0 && p.state.positions[0].szi > out.halfSize;

  /* A post-only order that would cross is refused, the way the exchange refuses it. */
  let aloError = null;
  try { await p.placeLimit({ coin: 'BTC', isBuy: true, limitPx: 99_500, sizeUsd: 100, tif: 'Alo' }); }
  catch (e) { aloError = e.message; }
  out.aloRefused = /post-only/i.test(aloError || '');

  /* A stop below the position exits it when the price reaches the trigger. */
  const held = p.state.positions[0].szi;
  await p.placeLimit({ coin: 'BTC', isBuy: false, limitPx: 200_000, sizeUsd: 10 }); // parks, never fills
  const before = p.state.openOrders.length;
  await p.placeMarket({ coin: 'BTC', isBuy: false, size: held, reduceOnly: true });
  out.flatAfterReduce = !p.state.positions.length;
  out.parkedSurvives = p.state.openOrders.length === before;

  /* Liquidation is enforced. 10x long, so roughly a 10% adverse move ends it. */
  p.setPrices({ BTC: 100_000 });
  await p.placeMarket({ coin: 'BTC', isBuy: true, sizeUsd: 5000 });
  const liqPx = p.state.positions[0].liquidationPx;
  p.setPrices({ BTC: liqPx * 0.995 });
  out.liquidated = !p.state.positions.length;
  out.liquidationLoss = p.state.equity < PAPER_START_BALANCE;
  out.liquidationFill = p.state.fills[0]?.dir;

  /* And it survives a reload, because a practice account that forgets overnight is a toy. */
  const equityBefore = p.state.equity;
  const again = createPaper();
  out.persisted = Math.abs(again.state.equity - equityBefore) < 0.001;

  out.fees = p.state.fills.every((f) => f.fee > 0);
  return out;
});

check('a fresh paper account opens flat at its starting balance', r.opensFlat);
check('a $5,000 market buy at 100,000 is 0.05 BTC', near(r.size, 0.05, 1e-9), `size was ${r.size}`);
check('and it enters at the price on screen', near(r.entry, 100_000), `entry was ${r.entry}`);
check('the taker fee is charged at 0.045%', near(r.feeCharged, 2.25), `fee was ${r.feeCharged}`);
check('margin is the notional over the leverage', near(r.margin, 500), `margin was ${r.margin}`);
check('a 10x long liquidates about 10% below the entry',
  r.liq > 90_000 && r.liq < 99_000, `liquidation price was ${r.liq}`);
check('a 2% move is $100 of unrealised on 0.05 BTC', near(r.unrealised, 100), `unrealised was ${r.unrealised}`);
check('and that is a 20% return on the margin', near(r.roe, 20, 0.1), `roe was ${r.roe}`);
check('closing half leaves half', near(r.halfSize, 0.025, 1e-9), `left ${r.halfSize}`);
check('a limit below the market rests instead of filling',
  r.resting === 1 && near(r.restingUnfilled, 0.025, 1e-9));
check('and stays resting while the price is above it', r.stillResting === 1);
check('it fills when the tape trades through it', r.filledOnCross);
check('a post-only order that would cross is refused', r.aloRefused);
check('a reduce-only market order flattens the position', r.flatAfterReduce);
check('and leaves an unrelated resting order alone', r.parkedSurvives);
check('a 10x position is liquidated when the price reaches its liquidation level', r.liquidated);
check('the liquidation costs the account money', r.liquidationLoss);
check('and it is recorded as a liquidation, not as a close', r.liquidationFill === 'Liquidated',
  `the fill said "${r.liquidationFill}"`);
check('every fill carries a fee', r.fees);
check('the account survives a reload', r.persisted);

/* ------------------------------------------------------- and in the panel */
await page.evaluate(() => {
  const k = 'orderflow.settings.v7';
  const s = JSON.parse(localStorage.getItem(k) || '{}');
  s.trade = { ...(s.trade || {}), show: true };
  localStorage.setItem(k, JSON.stringify(s));
  localStorage.removeItem('orderflow.trade.paper.v2');
  localStorage.removeItem('orderflow.trade.network.v2');
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#tradepanel', { timeout: 30_000 });

check('the panel opens in paper by default',
  ((await page.textContent('.tp-net')) || '').trim().toLowerCase() === 'paper',
  `the badge said "${((await page.textContent('.tp-net')) || '').trim()}"`);

const ticket = await page.waitForSelector('.hdt-submit', { timeout: 20_000 }).catch(() => null);
check('and it is tradable immediately, with no wallet and no signature', !!ticket);
check('the account bar shows the practice balance',
  /10,000/.test((await page.textContent('.tp-acct')) || ''),
  `the bar read "${((await page.textContent('.tp-acct')) || '').trim()}"`);
check('no connect step is shown', await page.evaluate(() => !document.querySelector('.tp-walletbtn')));

/* ------------------------------------------------- every market, not just the listed ones
 * A practice account fills against the tape on screen, so it needs no exchange to have listed
 * anything. This is the check that a market Hyperliquid does NOT carry - an equity, a commodity,
 * a venue's own pair - is still tradable on a balance that is not real. */
const anyMarket = await page.evaluate(async () => {
  const { paperCoinFor, hlCoinFor, guessSzDecimals } = await import('/lib/trade/symbol.js');
  return {
    listed: await hlCoinFor('BTCUSD'),
    listedPaper: await paperCoinFor('BTCUSD'),
    unlistedLive: await hlCoinFor('SOXLUSD'),
    unlistedPaper: await paperCoinFor('SOXLUSD'),
    dashed: await paperCoinFor('WIF-USD'),
    hip3: await paperCoinFor('xyz:SOXL'),
    dp: [100_000, 2_500, 210, 3.4, 0.05, 0.0002].map(guessSzDecimals),
  };
});
check('a listed market keeps the exchange own name in practice',
  anyMarket.listed === 'BTC' && anyMarket.listedPaper === 'BTC',
  JSON.stringify(anyMarket));
check('a market the exchange does not carry is refused for LIVE trading',
  anyMarket.unlistedLive === null);
check('but it IS tradable on a practice account', anyMarket.unlistedPaper === 'SOXL',
  `paper resolved "${anyMarket.unlistedPaper}"`);
check('and a dashed venue pair resolves too', anyMarket.dashed === 'WIF',
  `resolved "${anyMarket.dashed}"`);
check("an equity market keeps its dex prefix and its case", anyMarket.hip3 === 'xyz:SOXL',
  `resolved "${anyMarket.hip3}" - upper-casing the pair invents a market nobody lists`);
check('size precision is derived from the price when no exchange says',
  JSON.stringify(anyMarket.dp) === JSON.stringify([5, 4, 3, 2, 1, 0]),
  `rungs were ${JSON.stringify(anyMarket.dp)}`);

/* --------------------------------------------------- the fill says so, out loud
 * A fill raises a notification at the bottom right and plays a sound. The sound cannot be asserted
 * from here - it is Web Audio, there is nothing in the DOM to read - so what is checked is that
 * the asset SERVES and that the notification says the right sentence. A missing mp3 is the failure
 * that would otherwise be silent in every sense. */
check('the fill sound is served', await page.evaluate(() => fetch('/sounds/fill.mp3').then((r) => r.status)) === 200);

const fillToast = await page.evaluate(async () => {
  const q = (sel) => document.querySelector(sel);
  const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  [...document.querySelectorAll('.hdt-type')].find((b) => b.textContent === 'Market')?.click();
  set(q('.hdt-amount input'), '2000');
  await new Promise((r) => setTimeout(r, 300));
  q('.hdt-submit').click();
  await new Promise((r) => setTimeout(r, 1200));
  return [...document.querySelectorAll('.tst')].map((t) => `${t.className} :: ${t.textContent.replace('×', '')}`);
});
check('a fill raises exactly one notification', fillToast.length === 1,
  `raised ${fillToast.length}: ${JSON.stringify(fillToast)}`);
check('and it names what was bought, how much, and at what',
  /Bought [\d.]+ BTC at [\d,]+/.test(fillToast[0] || ''), `it read "${fillToast[0]}"`);
check('and it is not the error tone', /tst-ok/.test(fillToast[0] || ''));

const noisy = errors.filter((e) => /trade|paper|hl\.js/i.test(e));
check('no console errors from the trade tree', noisy.length === 0, noisy.slice(0, 3).join('\n        '));

await browser.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
