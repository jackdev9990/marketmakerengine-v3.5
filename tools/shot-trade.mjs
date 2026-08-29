/* Photograph the trade column in the state that needs looking at: full.
 *
 *   node tools/shot-trade.mjs [port] [out-dir]
 *
 * The states before trading is enabled photograph themselves - open the panel and there they are.
 * The one that matters visually is the one that needs a funded Hyperliquid account to reach: a
 * ticket, a position with a running PnL, resting orders, fills. So this mounts the REAL ticket and
 * ledger modules into the REAL panel with a fixture account behind them. Nothing about the paint,
 * the type or the layout is faked - only the numbers are.
 *
 * It writes desktop and phone shots so the two are compared in one pass rather than in two.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const PORT = Number(process.argv[2] ?? 8085);
const OUT = process.argv[3] ?? '_trade';
const KEY = 'orderflow.settings.v7';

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

const FIXTURE = {
  ready: true,
  equity: 24_318.44,
  withdrawable: 11_902.10,
  marginUsed: 12_416.34,
  marks: { BTC: 111_248.5, ETH: 4_186.2, SOL: 208.44 },
  positions: [
    {
      coin: 'BTC', szi: 0.42, entryPx: 109_804.0, positionValue: 46_724.4,
      unrealizedPnl: 606.51, roe: 5.52, liquidationPx: 96_120.0, marginUsed: 11_681.1,
      leverage: { type: 'cross', value: 4 }, funding: -12.44,
    },
    {
      coin: 'SOL', szi: -140, entryPx: 211.90, positionValue: 29_181.6,
      unrealizedPnl: -484.4, roe: -6.64, liquidationPx: 238.10, marginUsed: 735.2,
      leverage: { type: 'isolated', value: 10 }, funding: 3.10,
    },
  ],
  openOrders: [
    { oid: 811, coin: 'BTC', side: 'buy', sz: 0.15, origSz: 0.15, limitPx: 110_100, triggerPx: null, orderType: 'Limit', reduceOnly: false, isTrigger: false, timestamp: Date.now() - 60_000, cloid: null },
    { oid: 812, coin: 'BTC', side: 'sell', sz: 0.42, origSz: 0.42, limitPx: 0, triggerPx: 105_500, orderType: 'Stop Market', reduceOnly: true, isTrigger: true, timestamp: Date.now() - 120_000, cloid: null },
    { oid: 813, coin: 'ETH', side: 'buy', sz: 2.5, origSz: 2.5, limitPx: 4_050, triggerPx: null, orderType: 'Limit', reduceOnly: false, isTrigger: false, timestamp: Date.now() - 300_000, cloid: null },
  ],
  fills: [
    { coin: 'BTC', side: 'buy', px: 109_804, sz: 0.42, time: Date.now() - 900_000, closedPnl: 0, fee: 4.6, dir: 'Open Long', oid: 700 },
    { coin: 'SOL', side: 'sell', px: 211.9, sz: 140, time: Date.now() - 1_800_000, closedPnl: 0, fee: 9.1, dir: 'Open Short', oid: 690 },
    { coin: 'ETH', side: 'sell', px: 4_210.4, sz: 1.2, time: Date.now() - 3_600_000, closedPnl: 212.44, fee: 2.2, dir: 'Close Long', oid: 655 },
  ],
  agent: { address: '0x9a1f2c3d4e5f60718293a4b5c6d7e8f901a2b3c4', validUntil: Date.now() + 26 * 86_400_000 },
};

/* The live price of the market the chart opens on, so the fixture's levels land inside the band
   the chart is drawing rather than somewhere off the top of it. */
const lastPx = await fetch(`http://localhost:${PORT}/api/tickers`)
  .then((r) => r.json())
  .then((j) => Number(j?.tickers?.['bybit:inverse:BTCUSD']?.last) || 100_000)
  .catch(() => 100_000);
console.log(`  BTCUSD last ${lastPx}`);

const browser = await chromium.launch({ executablePath: findChromium() });
mkdirSync(OUT, { recursive: true });

async function shoot(name, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  await page.goto(`http://localhost:${PORT}/chart.html`, { waitUntil: 'domcontentloaded' });
  await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    saved.trade = { ...(saved.trade || {}), show: true };
    localStorage.setItem(key, JSON.stringify(saved));
  }, KEY);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#tradepanel', { timeout: 30_000 });
  /* Wait for the panel to have finished its OWN painting before dressing it. It repaints once on
     boot - region verdict, then the wallet restore - and a fixture mounted into the body before
     that lands is simply wiped by it. */
  await page.waitForSelector('.tp-connect, .tp-note, .tp-ticket', { timeout: 30_000 });
  await page.waitForTimeout(2500);

  const mount = async (account) => page.evaluate(async (acct) => {
    const account = acct;
    const [{ createTicket }, { createLedger }] = await Promise.all([
      import('/lib/trade/ticket.js'),
      import('/lib/trade/ledger.js'),
    ]);
    const body = document.querySelector('.tradepanel-body');
    const main = body.querySelector('.tp-main');
    main.textContent = '';

    /* The header and the account bar are the panel's own; fill them the way the live path does. */
    const bar = body.querySelector('.tp-acct');
    bar.hidden = false;
    bar.textContent = '';
    const stat = (lab, val, cls) => {
      const s = document.createElement('div');
      s.className = 'tp-stat';
      const l = document.createElement('span'); l.className = 'tp-statlab'; l.textContent = lab;
      const v = document.createElement('span'); v.className = `tp-statval${cls ? ` ${cls}` : ''}`; v.textContent = val;
      s.append(l, v);
      return s;
    };
    const pnl = account.positions.reduce((a, p) => a + p.unrealizedPnl, 0);
    bar.append(
      stat('Equity', '$24,318.44'),
      stat('Available', '$11,902.10'),
      stat('Unrealised', (pnl >= 0 ? '+$' : '-$') + Math.abs(pnl).toFixed(2), pnl >= 0 ? 'up' : 'down'),
    );
    body.querySelector('.tp-wallet').hidden = false;
    body.querySelector('.tp-wallet').textContent = '0x9a1f...b3c4';

    const noop = async () => ({ status: 'ok', response: { data: { statuses: [] } } });
    const ctx = {
      coin: () => 'BTC',
      asset: () => ({ szDecimals: 5, maxLeverage: 40, onlyIsolated: false, assetIndex: 0 }),
      account: () => account,
      broker: () => ({ assetInfo: async () => ({ szDecimals: 5, maxLeverage: 40, onlyIsolated: false }), setLeverage: noop }),
      canTrade: () => true,
      mark: () => account.marks.BTC,
      chartPrice: () => account.marks.BTC,
      mode: () => 'paper',
      status: () => {},
      onPickPrice: () => {},
      onDraft: () => {},
    };
    const t = createTicket(main, ctx);
    t.setPrice(account.marks.BTC * 1.002);
    const amount = main.querySelector('.hdt-amount input');
    amount.value = '5000';
    amount.dispatchEvent(new Event('input', { bubbles: true }));
    createLedger(main, ctx, { tables: false });

    /* And the accounts panel along the bottom, with the same fixture behind it. */
    const { openAccounts } = await import('/lib/trade/accounts.js');
    openAccounts({
      account: () => account,
      canTrade: () => true,
      coin: () => 'BTC',
      exchangeName: () => 'Hyperliquid',
      accountName: () => '0x9a1f...b3c4',
      close: () => {},
      cancel: () => {},
      status: () => {},
      closed: () => {},
      resized: () => {},
    });
  }, account);

  await mount(FIXTURE);

  /* The chart layer too: the entry, the liquidation price and the resting orders on the plot they
     were taken on. It is pushed the same way the panel pushes it, so what is photographed is the
     real renderer and not a drawing of it. */
  await page.evaluate(async (account) => {
    const { setLines } = await import('/lib/trade/lines.js');
    const symbol = document.getElementById('symBtn')?.textContent?.trim() || 'BTCUSD';
    /* PRICE THE FIXTURE OFF THE MARKET THE CHART IS ACTUALLY SHOWING. A hard-coded 110,000 entry
       lands far outside the visible band and the layer correctly draws nothing - which photographs
       as a broken feature. The chart's own legend is painted on the canvas, so the price comes
       from the ticker feed the caller passed in. */
    const close = account.lastPx;
    /* Inside the band the chart is drawing, which on a 15m bitcoin chart is a few tenths of a
       per cent wide - a realistic spread here would put three of the four levels off screen and
       photograph as one line. */
    const pos = { ...account.positions[0], entryPx: close * 0.9995, liquidationPx: close * 0.9965 };
    const orders = account.openOrders.filter((o) => o.coin === 'BTC').map((o) => (o.isTrigger
      ? { ...o, triggerPx: close * 0.998 }
      : { ...o, limitPx: close * 1.0025 }));
    setLines({ symbol, coin: 'BTC', dp: 5, position: pos, orders });
    window.dispatchEvent(new Event('resize'));
  }, { ...FIXTURE, lastPx });

  await page.waitForTimeout(900);
  await page.screenshot({ path: join(OUT, `${name}-page.png`) });
  const panel = await page.$('#tradepanel');
  if (panel) await panel.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${join(OUT, `${name}.png`)}`);
  await page.close();
}

await shoot('ready-desktop', 1600, 1000);
await shoot('ready-phone', 390, 844);
await browser.close();
