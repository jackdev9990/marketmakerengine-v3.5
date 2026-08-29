/* THE TRADE COLUMN'S GATE.
 *
 *   node tools/verify-trade.mjs [port] [--shots]
 *
 * A trading panel cannot be verified by looking at a screenshot of it, because the half that
 * matters is invisible: whether the signing bundle loads, whether a wallet connect actually moves
 * the state machine, whether an approval reaches Hyperliquid and comes back with Hyperliquid's own
 * answer rather than ours. So this drives the real page in a real browser with a real secp256k1
 * key standing in for a wallet, and asserts on what comes back.
 *
 * The stand-in wallet is a fresh throwaway key held in THIS process. It announces itself over
 * EIP-6963 exactly as an extension does, and its eth_signTypedData_v4 is a genuine EIP-712
 * signature made by viem. So the approval it triggers is a real, correctly signed Hyperliquid
 * testnet action for an account that has never deposited - and Hyperliquid's rejection of it is
 * the assertion: an error that came from the exchange proves the whole path from click to signed
 * msgpack to POST is intact. An error from OUR code reads completely differently, and this file
 * fails on those by name.
 *
 * Nothing here touches mainnet. The panel opens on testnet and this never switches it.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

/* A port for a local tree, or a whole origin for the live site:
 *
 *   node tools/verify-trade.mjs 8085
 *   node tools/verify-trade.mjs https://liquiditycharts.xyz
 *
 * The second form is the one that matters after a deploy, because the thing being checked is the
 * site people use rather than a copy of it. It is safe against production: everything it signs is
 * Hyperliquid TESTNET, with a throwaway key generated in this process and thrown away with it. */
const ARG = process.argv[2] || '';
const ORIGIN = /^https?:\/\//.test(ARG) ? ARG.replace(/\/$/, '') : `http://localhost:${/^\d+$/.test(ARG) ? ARG : 8085}`;
const SHOTS = process.argv.includes('--shots');
const KEY = 'orderflow.settings.v7';
/* The chart document DIRECTLY, not the shell. The shell hosts each chart in its own iframe, and
   a check that has to reach through a frame to find the thing it is checking is a check that goes
   wrong for reasons that have nothing to do with the panel. */
const BASE = `${ORIGIN}/chart.html`;
const OUTDIR = '_trade';

let failed = 0;
const ok = (name) => console.log(`  ok    ${name}`);
const bad = (name, detail) => { failed++; console.log(`  FAIL  ${name}${detail ? `\n        ${detail}` : ''}`); };
const check = (name, cond, detail) => (cond ? ok(name) : bad(name, detail));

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

/* A message that names one of these is OUR bug, not the exchange declining. */
const OUR_BUGS = /is not a function|undefined is not|Cannot read|ReferenceError|TypeError|\bundefined\b|\[object Object\]/i;

const master = privateKeyToAccount(generatePrivateKey());
console.log(`stand-in wallet ${master.address}`);

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });

const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

/* The signature happens HERE, in node, with a real key - the page only forwards to it. */
await page.exposeFunction('__signTypedData', async (payload) => {
  const p = JSON.parse(payload);
  return master.signTypedData({
    domain: p.domain,
    types: p.types,
    primaryType: p.primaryType,
    message: p.message,
  });
});

await page.addInitScript((addr) => {
  const provider = {
    isTestWallet: true,
    _handlers: {},
    async request({ method, params }) {
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [addr];
      if (method === 'eth_chainId') return '0xa4b1';
      if (method === 'eth_signTypedData_v4') return window.__signTypedData(params[1]);
      throw new Error(`stand-in wallet: unsupported method ${method}`);
    },
    on(ev, fn) { (this._handlers[ev] ||= []).push(fn); },
    removeListener() {},
  };
  const detail = Object.freeze({
    info: { uuid: 'test-0000', name: 'Test Wallet', icon: null, rdns: 'xyz.liquiditycharts.test' },
    provider,
  });
  const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail }));
  window.addEventListener('eip6963:requestProvider', announce);
  announce();
}, master.address);

console.log(`\nliquiditycharts trade column - ${BASE}`);

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.evaluate((key) => {
  const saved = JSON.parse(localStorage.getItem(key) || '{}');
  /* THIS GATE IS THE LIVE PATH, so it turns live trading on. The panel ships with it OFF - it is
     a practice account and nothing else until somebody deliberately enables the modes that reach
     an exchange - and without this the run walks into a paper ticket and waits forever for a
     connect button that is correctly not there. */
  saved.trade = { ...(saved.trade || {}), show: true, live: true };
  localStorage.setItem(key, JSON.stringify(saved));
  /* THE LIVE PATH, deliberately. The panel opens in PAPER, which needs no wallet and no
     signature - that mode has its own gate in verify:paper. What is being checked here is the
     one that signs, so the mode is seeded to testnet before the page boots. */
  localStorage.setItem('orderflow.trade.network.v2', 'testnet');
}, KEY);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 45_000 }).catch(() => console.log('  (chart never became ready)'));

/* --------------------------------------------------------------- the column */
const panel = await page.waitForSelector('#tradepanel', { timeout: 20_000 }).catch(() => null);
check('the column opens from the stored setting', !!panel);
if (!panel) { await browser.close(); process.exit(1); }

check('it is docked, not floating over the chart',
  await page.evaluate(() => {
    const p = document.getElementById('tradepanel');
    const stage = document.querySelector('.stage');
    return !!p && p.parentElement === stage && getComputedStyle(p).position === 'relative';
  }));

check('the network badge opens on TESTNET',
  (await page.textContent('.tp-net'))?.trim().toLowerCase() === 'testnet',
  `badge read "${(await page.textContent('.tp-net'))?.trim()}"`);

check('nothing is tradable before a wallet is connected',
  await page.evaluate(() => !document.querySelector('.hdt-submit')));

check('the connect step names the wallets this browser has',
  await page.evaluate(() => [...document.querySelectorAll('.tp-walletbtn')].some((b) => /Test Wallet/.test(b.textContent))));

if (SHOTS) {
  mkdirSync(OUTDIR, { recursive: true });
  await page.screenshot({ path: join(OUTDIR, 'connect.png') });
}

/* ------------------------------------------------------------ the connect */
await page.click('.tp-walletbtn');
const enable = await page.waitForSelector('.tp-enablebtn', { timeout: 20_000 }).catch(() => null);
check('connecting moves the panel to the enable step', !!enable);

check('the header prints the connected address',
  /^0x[0-9a-fA-F]{4}\.\.\.[0-9a-fA-F]{4}$/.test(((await page.textContent('.tp-wallet')) || '').trim()),
  `header read "${((await page.textContent('.tp-wallet')) || '').trim()}"`);

check('the enable button says which network it is enabling',
  /testnet/i.test((await page.textContent('.tp-enablebtn')) || ''));

if (SHOTS) await page.screenshot({ path: join(OUTDIR, 'enable.png') });

/* ------------------------------------------------------------ the approval
 * This signs for real and POSTs to Hyperliquid TESTNET: a genuine EIP-712 signature under
 * Hyperliquid's own domain, msgpack-hashed by the vendored SDK. The stand-in account has never
 * deposited, so the expected answer is the exchange's own refusal - "Must deposit before
 * performing actions" - and that is the assertion worth having: a message in Hyperliquid's words
 * proves every link from click to signature to POST to parsed response is intact. What must never
 * appear is our own code breaking, or our own prose standing in front of the exchange's.
 */
let enabled = false;
if (enable) {
  await enable.click();
  /* The panel says things in a TOAST at the bottom right now, not in a strip inside itself. A
     pending toast is updated in place, so the last one standing is the outcome. */
  await page.waitForFunction(() => {
    const t = [...document.querySelectorAll('.tst-msg')].pop();
    return t && !/\.\.\.$/.test(t.textContent.trim()) && t.textContent.trim().length > 0;
  }, { timeout: 45_000 }).catch(() => {});
  const status = await page.evaluate(() => {
    const t = [...document.querySelectorAll('.tst-msg')].pop();
    return t ? t.textContent.trim() : '';
  });
  console.log(`        exchange said: ${status || '(nothing)'}`);
  enabled = /trading enabled/i.test(status);

  check('the approval reaches Hyperliquid and comes back', status.length > 0,
    'the panel printed no status at all, which means the request never completed');
  check('the failure is the exchange declining, not our own code breaking',
    !OUR_BUGS.test(status), `status was "${status}"`);
  check("the exchange's own words reach the panel, not a guess at them",
    enabled || /must deposit|does not exist|insufficient/i.test(status),
    `status was "${status}" - if that is a paraphrase of an exchange error, the panel is hiding the real one`);
  check('a refused approval does not leave the panel pretending to be tradable',
    enabled || await page.evaluate(() => !document.querySelector('.hdt-submit')));

  if (enabled) {
    const ticket = await page.waitForSelector('.hdt-submit', { timeout: 20_000 }).catch(() => null);
    check('the ticket appears once trading is enabled', !!ticket);
    await page.waitForTimeout(12_000);
    check('and it is still there after the account feed has caught up',
      await page.evaluate(() => !!document.querySelector('.hdt-submit')),
      'the panel fell back to the enable step after enabling');
  }
  if (SHOTS) await page.screenshot({ path: join(OUTDIR, 'approved.png') });
}

/* ------------------------------------------------------------- the ticket
 * The order form itself, mounted directly with a stubbed account, because the live path to it
 * needs a funded testnet account and the form's rules are worth checking on every commit rather
 * than on the days somebody has one. This is the REAL module and the REAL DOM - only the account
 * behind it is a fixture. */
const ticketChecks = await page.evaluate(async () => {
  const { createTicket } = await import('/lib/trade/ticket.js');
  const host = document.createElement('div');
  host.id = 'ticket-probe';
  document.body.appendChild(host);
  const account = {
    ready: true, equity: 10_000, withdrawable: 10_000, marginUsed: 0,
    positions: [], openOrders: [], fills: [], marks: { BTC: 100_000 },
  };
  const noop = async () => ({ status: 'ok', response: { data: { statuses: [] } } });
  const t = createTicket(host, {
    coin: () => 'BTC',
    asset: () => ({ szDecimals: 5, maxLeverage: 40, onlyIsolated: false, assetIndex: 0 }),
    account: () => account,
    broker: () => ({
      assetInfo: async () => ({ szDecimals: 5, maxLeverage: 40, onlyIsolated: false }),
      setLeverage: noop,
    }),
    canTrade: () => true,
    mark: () => 100_000,
    chartPrice: () => 100_000,
    status: () => {},
  });
  const q = (sel) => host.querySelector(sel);
  const submit = () => q('.hdt-submit');
  const type = (sel, v) => { const n = q(sel); n.value = v; n.dispatchEvent(new Event('input', { bubbles: true })); };
  const out = {};

  /* A price is required for a limit order and the form opens on limit. */
  out.disabledEmpty = submit().disabled;

  q('.hdt-px input').value = '100000';
  q('.hdt-px input').dispatchEvent(new Event('input', { bubbles: true }));
  type('.hdt-amount input', '5');
  out.tooSmall = submit().disabled && /10/.test(submit().title);

  type('.hdt-amount input', '5000');
  out.armed = !submit().disabled;
  out.labelBuy = submit().textContent.trim();

  /* The order value states BOTH units without anything being pressed. */
  out.readout = [...host.querySelectorAll('.hdt-summary .hdt-row')].map((r) => r.textContent).join(' | ');

  /* Short flips the label and the button's face. */
  q('.hdt-side.sell').click();
  out.labelSell = submit().textContent.trim();
  out.sellFace = submit().classList.contains('sell');

  /* More than the account can margin is refused with a reason rather than sent. */
  type('.hdt-amount input', '99999999');
  out.overSize = submit().disabled && /margin/i.test(submit().title);

  /* A stop on the wrong side of the entry is refused - the single most expensive typo on a
     trading form, because it fires the instant it is placed. */
  q('.hdt-side.buy').click();
  q('.hdt-px input').value = '100000';
  q('.hdt-px input').dispatchEvent(new Event('input', { bubbles: true }));
  type('.hdt-amount input', '5000');
  const [reduceChk, tpslChk] = host.querySelectorAll('.hdt-check');
  tpslChk.click();
  const sl = [...host.querySelectorAll('.hdt-tpsl input')][2];   // TP price, Gain, SL price, Loss
  sl.value = '110000';
  sl.dispatchEvent(new Event('input', { bubbles: true }));
  out.badStop = submit().disabled && /stops out/i.test(submit().title);

  /* HD'S BRACKET ARITHMETIC. A $5,000 order at 3x entered at 100,000: a take profit at 110,000 is
     ten per cent of the notional, which is $500, and that is 30% of the $1,666.67 margin. */
  const cells = [...host.querySelectorAll('.hdt-tpsl .hdt-cell input')];
  cells[0].value = '110000'; cells[0].dispatchEvent(new Event('input', { bubbles: true }));
  cells[2].value = '95000'; cells[2].dispatchEvent(new Event('input', { bubbles: true }));
  out.gain = cells[1].value;
  out.loss = cells[3].value;
  out.rr = host.querySelector('.hdt-rr').hidden ? null : host.querySelector('.hdt-rrval').textContent;
  out.rrClass = host.querySelector('.hdt-rrval').className;
  host.querySelector('.hdt-tpsl-unit').click();
  out.gainPct = cells[1].value;
  out.lossPct = cells[3].value;
  cells[0].value = ''; cells[0].dispatchEvent(new Event('input', { bubbles: true }));
  cells[2].value = ''; cells[2].dispatchEvent(new Event('input', { bubbles: true }));

  /* Reduce-only with no position is refused too. Ticking it clears TP/SL, which is HD's rule. */
  reduceChk.click();
  out.tpslCleared = host.querySelector('.hdt-tpsl').hidden;
  out.reduceNoPos = submit().disabled && /no position/i.test(submit().title);

  t.destroy();
  host.remove();
  return out;
});

check('an empty ticket cannot be sent', ticketChecks.disabledEmpty);
check('a size under the exchange minimum is refused with the number in it', ticketChecks.tooSmall);
check('a valid order arms the button', ticketChecks.armed);
check('the button names the side and the market', /^Buy .*BTC/.test(ticketChecks.labelBuy),
  `button read "${ticketChecks.labelBuy}"`);
check('the order value states both units without pressing anything', /BTC/.test(ticketChecks.readout),
  `the summary read "${ticketChecks.readout}"`);
check('switching to short changes the label and the face',
  /^Sell/.test(ticketChecks.labelSell) && ticketChecks.sellFace,
  `button read "${ticketChecks.labelSell}"`);
check('more than the account can margin is refused', ticketChecks.overSize);
check('a stop on the wrong side of the entry is refused', ticketChecks.badStop);
check('reduce-only with no position is refused', ticketChecks.reduceNoPos);
/* HD's bracket arithmetic, to the cent. Gain and Loss are MONEY - dollars, or per cent OF THE
   MARGIN, which is return on equity - not a price move. The first pass had reinvented this as a
   price move over the leverage, which is a different number, and it is exactly the kind of thing
   he asked not to have reconstructed. */
check('the take profit gain is the money it makes', ticketChecks.gain === '500.00',
  `gain read "${ticketChecks.gain}" on a $5,000 order taking profit 10% away`);
check('the stop loss is the money it costs', ticketChecks.loss === '250.00',
  `loss read "${ticketChecks.loss}"`);
check('and in per cent they are shares of the MARGIN, not of the price',
  ticketChecks.gainPct === '30.0' && ticketChecks.lossPct === '15.0',
  `read ${ticketChecks.gainPct}% / ${ticketChecks.lossPct}% - at 3x on $5,000 the margin is $1,666.67`);
check('risk and reward are measured in price distance', /1 : 2\.0/.test(ticketChecks.rr || ''),
  `the line read "${ticketChecks.rr}"`);
check('and a 1:2 reads as the good one', /good/.test(ticketChecks.rrClass || ''));
check('and ticking reduce-only puts the brackets away', ticketChecks.tpslCleared);

/* --------------------------------------------------------- the chart layer
 * The position lines are canvas, so they are checked the way every other renderer in this repo
 * is: against a stub context that counts what reaches the screen. A layer that silently draws
 * nothing looks exactly like a layer that is switched off. */
{
  const { setLines, hasLines } = await import('../web/lib/trade/lines.js');
  const { renderLines: render } = await import('../web/lib/trade/lines-draw.js');
  const stub = () => {
    const c = {
      ops: 0, tags: 0, alpha: 1,
      save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, setLineDash() {},
      moveTo() {}, lineTo() {}, closePath() {},
      stroke() { c.ops++; },
      fill() { c.ops++; },
      fillRect() { c.ops++; },
      fillText() { c.tags++; },
      measureText: (t) => ({ width: t.length * 6 }),
      set globalAlpha(v) { c.alpha = v; }, get globalAlpha() { return c.alpha; },
      font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: '', textBaseline: '',
    };
    return c;
  };
  /* A price band that actually contains every level in the fixture - 95,000 to 111,000 over 500
     pixels. Chosen rather than assumed: with a tighter band the liquidation price falls off the
     bottom and is correctly skipped, which reads as a missing label. */
  const geom = { plotW: 800, priceH: 500, yOf: (px) => 500 - ((px - 95_000) / 32) };
  const palette = { bg: '#000', buy: '#0f0', sell: '#f00', sellHi: '#f55', inkFaint: '#777' };

  setLines(null);
  check('nothing is drawn when the panel has pushed nothing', !hasLines('BTCUSD'));

  setLines({
    symbol: 'BTCUSD', coin: 'BTC', dp: 1,
    position: { szi: 0.42, entryPx: 109_800, liquidationPx: 96_120, unrealizedPnl: 600 },
    orders: [
      /* Real orders always carry an oid - it is what the cancel and the move are addressed to -
         so the fixture does too. Without it the hit test answers "order:undefined", which is a
         line nobody can grab. */
      { oid: 811, side: 'buy', sz: 0.15, limitPx: 110_100, triggerPx: null, isTrigger: false, orderType: 'Limit' },
      { oid: 812, side: 'sell', sz: 0.42, limitPx: 0, triggerPx: 105_500, isTrigger: true, orderType: 'Stop Market' },
    ],
  });
  check('the layer reports itself for the market it was pushed for', hasLines('BTCUSD'));
  check('and reports nothing for any other market', !hasLines('ETHUSD'));

  const c1 = stub();
  render(c1, geom, palette, 'mono', { symbol: 'BTCUSD', fmt: (p) => String(p) });
  check('entry, liquidation and both orders all reach the canvas', c1.ops >= 4,
    `only ${c1.ops} drawing operations`);
  check('every level carries its label', c1.tags >= 4, `only ${c1.tags} labels`);

  const c2 = stub();
  render(c2, geom, palette, 'mono', { symbol: 'ETHUSD', fmt: (p) => String(p) });
  check('a frame for a different instrument draws nothing at all', c2.ops === 0 && c2.tags === 0,
    'levels from one market were drawn on another');

  /* Off the top and bottom of the visible price band, a level must be skipped rather than drawn
     at a clamped coordinate - a liquidation line pinned to the edge of the plot is a lie about
     where it is. */
  const c3 = stub();
  render(c3, { ...geom, yOf: () => -5000 }, palette, 'mono', { symbol: 'BTCUSD', fmt: String });
  check('a level off screen is skipped, not clamped to the edge', c3.ops === 0);

  /* ---------------------------------------------------------- the handles
   * The lines are draggable, and a hit test that is off by a few pixels is a feature nobody can
   * use. The renderer records where every line landed; this asks the same questions the pointer
   * does, at the coordinates the renderer just drew at. */
  const c4 = stub();
  render(c4, geom, palette, 'mono', { symbol: 'BTCUSD', fmt: (p) => String(p) });
  const { hitLine, hitClose, beginDrag, dragTo, endDrag } = await import('../web/lib/trade/lines.js');

  const entryY = geom.yOf(109_800);
  const orderY = geom.yOf(110_100);
  check('a resting order line answers the pointer', hitLine(400, orderY) === 'order:811',
    `got ${hitLine(400, orderY)}`);
  check('the position entry does NOT - it is not a decision you can drag', hitLine(400, entryY) === null);
  check('and four pixels away is still the same line', hitLine(400, orderY + 3) === 'order:811');
  check('nine pixels away is nothing', hitLine(400, orderY + 9) === null);

  check('a resting order carries a cancel', hitClose(0, 0) === null && (() => {
    /* The x sits inside the label, at the right edge of the plot. */
    for (let x = geom.plotW - 40; x < geom.plotW; x++) {
      if (hitClose(x, orderY) === 811) return true;
    }
    return false;
  })());

  check('grabbing a line and moving it reports the new price', (() => {
    if (!beginDrag('order:811')) return false;
    const moved = dragTo(107_000);
    return moved && moved.oid === 811 && moved.price === 107_000;
  })());
  check('and letting go returns it once, to be committed once', (() => {
    const out = endDrag();
    return out && out.oid === 811 && out.price === 107_000;
  })());
  check('letting go without having moved commits nothing',
    (() => { beginDrag('order:811'); return endDrag() === null; })());

  /* The DRAFT - what the ticket is building - is drawn and grabbable too. */
  setLines({
    symbol: 'BTCUSD', coin: 'BTC', dp: 1,
    position: null,
    orders: [],
    draft: { side: 'buy', type: 'limit', limitPx: 108_000, tpPx: 112_000, slPx: 104_000 },
  });
  const c5 = stub();
  render(c5, geom, palette, 'mono', { symbol: 'BTCUSD', fmt: (p) => String(p) });
  check('a typed limit, take profit and stop all reach the chart', c5.ops >= 3, `${c5.ops} draws`);
  check('and the typed limit can be grabbed', hitLine(400, geom.yOf(108_000)) === 'draft:limit');
  check('and the stop knows it is a stop',
    (() => { beginDrag('draft:sl'); const m = dragTo(103_000); endDrag(); return m?.kind === 'sl'; })());

  setLines(null);
}

/* -------------------------------------------------------------- the console */
const noisy = errors.filter((e) => !/favicon|ERR_INTERNET_DISCONNECTED|Failed to load resource: the server responded with a status of 4/i.test(e));
check('no console errors from the trade tree',
  !noisy.some((e) => /trade|hl\.js|vendor/i.test(e)),
  noisy.filter((e) => /trade|hl\.js|vendor/i.test(e)).join('\n        '));

if (noisy.length) {
  console.log('\n  console noise (not asserted on):');
  for (const e of noisy.slice(0, 8)) console.log(`    ${e.slice(0, 200)}`);
}

await browser.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
