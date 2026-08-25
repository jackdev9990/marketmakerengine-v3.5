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

const PORT = Number(process.argv[2]?.match(/^\d+$/) ? process.argv[2] : 8085);
const SHOTS = process.argv.includes('--shots');
const KEY = 'orderflow.settings.v7';
/* The chart document DIRECTLY, not the shell. The shell hosts each chart in its own iframe, and
   a check that has to reach through a frame to find the thing it is checking is a check that goes
   wrong for reasons that have nothing to do with the panel. */
const BASE = `http://localhost:${PORT}/chart.html`;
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
  saved.trade = { ...(saved.trade || {}), show: true };
  localStorage.setItem(key, JSON.stringify(saved));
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
  await page.evaluate(() => !document.querySelector('.tp-submit')));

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
  await page.waitForFunction(() => {
    const s = document.querySelector('.tp-status');
    return s && !s.hidden && s.textContent.trim().length > 0;
  }, { timeout: 45_000 }).catch(() => {});
  const status = ((await page.textContent('.tp-status')) || '').trim();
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
    enabled || await page.evaluate(() => !document.querySelector('.tp-submit')));

  if (enabled) {
    const ticket = await page.waitForSelector('.tp-submit', { timeout: 20_000 }).catch(() => null);
    check('the ticket appears once trading is enabled', !!ticket);
    await page.waitForTimeout(12_000);
    check('and it is still there after the account feed has caught up',
      await page.evaluate(() => !!document.querySelector('.tp-submit')),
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
  const t = createTicket(host, {
    coin: () => 'BTC',
    asset: () => ({ szDecimals: 5, maxLeverage: 40, onlyIsolated: false, assetIndex: 0 }),
    account: () => account,
    agent: () => ({ account: {}, address: '0x0000000000000000000000000000000000000001' }),
    mark: () => 100_000,
    chartPrice: () => 100_000,
    status: () => {},
  });
  const q = (sel) => host.querySelector(sel);
  const submit = () => q('.tp-submit');
  const type = (sel, v) => { const n = q(sel); n.value = v; n.dispatchEvent(new Event('input', { bubbles: true })); };
  const out = {};

  /* A price is required for a limit order and the form opens on limit. */
  out.disabledEmpty = submit().disabled;

  q('.tp-input').value = '100000';
  q('.tp-input').dispatchEvent(new Event('input', { bubbles: true }));
  type('.tp-sz .tp-input', '5');
  out.tooSmall = submit().disabled && /10/.test(submit().title);

  type('.tp-sz .tp-input', '5000');
  out.armed = !submit().disabled;
  out.labelBuy = submit().textContent.trim();

  /* The other unit is stated without pressing anything. */
  out.readout = [...host.querySelectorAll('.tp-readrow')].map((r) => r.textContent).join(' | ');

  /* Sell flips the label and the button's face. */
  q('.tp-sell').click();
  out.labelSell = submit().textContent.trim();
  out.sellFace = submit().classList.contains('tp-sell-btn');

  /* More than the account can margin is refused with a reason rather than sent. */
  type('.tp-sz .tp-input', '99999999');
  out.overSize = submit().disabled && /margin/i.test(submit().title);

  /* A stop on the wrong side of the entry is refused - the single most expensive typo on a
     trading form, because it fires the instant it is placed. */
  type('.tp-sz .tp-input', '5000');
  q('.tp-buy').click();
  q('.tp-bracket-toggle').click();
  const sl = [...host.querySelectorAll('.tp-brackets .tp-input')][1];
  sl.value = '110000';
  sl.dispatchEvent(new Event('input', { bubbles: true }));
  out.badStop = submit().disabled && /stops out/i.test(submit().title);

  /* Reduce-only with no position is refused too. */
  sl.value = '';
  sl.dispatchEvent(new Event('input', { bubbles: true }));
  const reduce = host.querySelector('.tp-check input');
  reduce.checked = true;
  reduce.dispatchEvent(new Event('change', { bubbles: true }));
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
check('the coin size is shown without pressing the unit toggle', /BTC/.test(ticketChecks.readout),
  `readout was "${ticketChecks.readout}"`);
check('switching to sell changes the label and the face',
  /^Sell/.test(ticketChecks.labelSell) && ticketChecks.sellFace);
check('more than the account can margin is refused', ticketChecks.overSize);
check('a stop on the wrong side of the entry is refused', ticketChecks.badStop);
check('reduce-only with no position is refused', ticketChecks.reduceNoPos);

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
