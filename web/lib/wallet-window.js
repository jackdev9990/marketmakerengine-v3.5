/* The wallet inspector: one Hyperliquid account, in-app.
 *
 * The liquidation map answers "where are the walls"; the level window answers "whose are they";
 * this answers "what else is that account doing" - which until now meant leaving for a public
 * tracker. The owner's word for the goal was "my own hyperdash", and this is its seed: the same
 * account view, in the product's own chrome, with the external trackers demoted to links inside
 * it rather than being the destination.
 *
 * Refreshes on an interval while open - a position view that silently goes stale is worse than
 * none - and stops the moment the window closes.
 */

import { openWindow } from './window.js';import { listState } from './list-states.js';
import { lucide } from './icons.js';

const WIN_ID = 'wallet';
const REFRESH_MS = 15_000;

let timer = 0;
/* Set by the app at boot: clicking a coin anywhere in this window opens its chart. The window
   stays ignorant of tabs and state - it hands over a coin string and the app does what its own
   picker would. Spot pairs (HYPE/USDC) stay plain text: the catalogue charts perps. */
let chartOpener = null;
export function registerChartOpener(fn) { chartOpener = fn; }

/* WHERE A WALLET ACTUALLY OPENS.
 *
 * Every surface that names an address - the liquidation map's panel, its level drill-down, the
 * flows feed - imports openWallet from this module, so changing what a wallet opens has to happen
 * HERE or those callers keep landing on the old window while the app thinks they do not. The app
 * registers the page at boot; without one, this window remains the answer. */
let walletOpener = null;
export function registerWalletOpener(fn) { walletOpener = fn; }

function coinCell(coin) {
  const openable = chartOpener && coin && !coin.includes('/');
  const c = el(openable ? 'button' : 'span', 'wt-coin' + (openable ? ' wt-open' : ''), coin);
  if (openable) {
    c.type = 'button';
    c.title = 'Open the chart';
    c.addEventListener('click', () => chartOpener(coin));
  }
  return c;
}

let view = 'positions'; // 'positions' | 'orders' | 'twaps' | 'fills' - survives refreshes while the window lives

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const usd = (v, dp = 0) => (Number.isFinite(v)
  ? `$${v.toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp })}`
  : '—');
const px = (v) => (Number.isFinite(v)
  ? v.toLocaleString(undefined, { maximumFractionDigits: v >= 1000 ? 1 : 4 })
  : '—');

function signedUsd(v) {
  if (!Number.isFinite(v)) return '—';
  const s = usd(Math.abs(v));
  return v >= 0 ? `+${s}` : `-${s}`;
}

/** Open (or refresh) the inspector on one address. */
export function openWallet(address) {
  const addr = String(address || '').toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(addr)) return;
  if (walletOpener) return void walletOpener(addr);

  const body = el('div', 'wt-root');
  body.appendChild(el('div', 'muted pad', 'Loading account…'));

  const paint = (acct) => {
    body.innerHTML = '';

    const head = el('div', 'wt-head');
    const a = el('span', 'wt-addr', `${addr.slice(0, 8)}…${addr.slice(-6)}`);
    a.title = addr;
    head.appendChild(a);
    const links = el('span', 'wt-links');
    for (const [name, url] of [
      ['Hyperdash', `https://hyperdash.com/address/${addr}`],
      ['Hypurrscan', `https://hypurrscan.io/address/${addr}`],
    ]) {
      const ln = el('a', 'wt-link', name);
      ln.href = url;
      ln.target = '_blank';
      ln.rel = 'noopener noreferrer';
      links.appendChild(ln);
    }
    head.appendChild(links);
    body.appendChild(head);

    const stats = el('div', 'wt-stats');
    const stat = (label, value, cls) => {
      const s = el('div', 'wt-stat');
      s.appendChild(el('i', null, label));
      s.appendChild(el('b', cls || '', value));
      stats.appendChild(s);
    };
    stat('Account value', usd(acct.accountValue));
    const pnl = acct.positions.reduce((t, p) => t + (Number.isFinite(p.unrealizedPnl) ? p.unrealizedPnl : 0), 0);
    stat('Unrealized PnL', signedUsd(pnl), pnl >= 0 ? 'up' : 'down');
    stat('Margin used', usd(acct.totalMarginUsed));
    stat('Open notional', usd(acct.totalNtlPos));
    body.appendChild(stats);

    /* Three rooms, the reference's own address tabs: what is OPEN, what the account is
       TRYING to do next, and what just HAPPENED. */
    const tabs = el('div', 'wt-tabs');
    for (const [id, label] of [['positions', 'Positions'], ['orders', 'Open orders'], ['twaps', 'TWAPs'], ['fills', 'Recent fills']]) {
      const b = el('button', 'wt-tab' + (view === id ? ' on' : ''), label);
      b.addEventListener('click', () => {
        view = id;
        load();
      });
      tabs.appendChild(b);
    }
    body.appendChild(tabs);

    if (view === 'fills') {
      paintFills(acct);
      return;
    }
    if (view === 'orders') {
      paintOrders();
      return;
    }
    if (view === 'twaps') {
      paintTwaps();
      return;
    }

    if (!acct.positions.length) {
      body.appendChild(el('div', 'muted pad', 'No open positions.'));
      return;
    }

    const table = el('div', 'wt-table');
    const headRow = el('div', 'wt-row wt-cols');
    for (const h of ['Coin', 'Side', 'Size', 'Entry', 'Liq. price', 'uPnL']) {
      headRow.appendChild(el('span', null, h));
    }
    table.appendChild(headRow);

    for (const p of acct.positions) {
      const long = p.szi > 0;
      const row = el('div', 'wt-row');
      row.appendChild(coinCell(p.coin));
      row.appendChild(el('span', long ? 'up' : 'down', `${long ? 'long' : 'short'} ${p.leverage ? p.leverage + 'x' : ''}`));
      const size = el('span', null, usd(p.positionValue));
      size.title = `${Math.abs(p.szi)} ${p.coin}`;
      row.appendChild(size);
      row.appendChild(el('span', null, px(p.entryPx)));
      row.appendChild(el('span', null, px(p.liquidationPx)));
      const roe = Number.isFinite(p.returnOnEquity) ? ` (${(p.returnOnEquity * 100).toFixed(1)}%)` : '';
      row.appendChild(el('span', p.unrealizedPnl >= 0 ? 'up' : 'down', signedUsd(p.unrealizedPnl) + roe));
      table.appendChild(row);
    }
    body.appendChild(table);

    body.appendChild(el('div', 'wt-note',
      'Live from Hyperliquid, main perps and builder DEXs together. A dash under Liq. price '
      + 'means the position is fully margined - no liquidation level exists.'));
  };

  const paintOrders = async () => {
    const table = el('div', 'wt-table');
    table.appendChild(el('div', 'muted pad', 'Loading orders…'));
    body.appendChild(table);
    body.appendChild(el('div', 'wt-note',
      'Resting orders, newest first. Trigger orders show their condition; RO is reduce-only.'));
    try {
      const r = await fetch(`/api/hl/orders?address=${addr}`);
      const orders = await r.json();
      if (orders.error) throw new Error(orders.error);
      table.innerHTML = '';
      const headRow = el('div', 'wt-row wt-cols');
      for (const h of ['Time', 'Coin', 'Side', 'Type', 'Size', 'Price']) {
        headRow.appendChild(el('span', null, h));
      }
      table.appendChild(headRow);
      if (!orders.length) table.appendChild(el('div', 'muted pad', 'No resting orders.'));
      for (const o of orders) {
        const row = el('div', 'wt-row');
        const t = new Date(o.time);
        row.appendChild(el('span', null, o.time
          ? `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')} ${String(t.getUTCDate()).padStart(2, '0')}.${String(t.getUTCMonth() + 1).padStart(2, '0')}`
          : '—'));
        row.appendChild(coinCell(o.coin));
        row.appendChild(el('span', o.side === 'buy' ? 'up' : 'down', o.side));
        row.appendChild(el('span', null, `${o.kind}${o.reduceOnly ? ' · RO' : ''}${o.trigger ? ' · ' + o.trigger : ''}`));
        const size = el('span', null, String(o.sz));
        if (o.origSz && o.origSz !== o.sz) size.title = `of ${o.origSz} originally`;
        row.appendChild(size);
        row.appendChild(el('span', null, px(o.px)));
        table.appendChild(row);
      }
    } catch (e) {
      table.innerHTML = '';
      table.appendChild(listState({ kind: 'error', icon: 'x', message: `Could not load orders - ${e.message}` }));
    }
  };

  const paintTwaps = async () => {
    const table = el('div', 'wt-table');
    table.appendChild(el('div', 'muted pad', 'Loading TWAPs…'));
    body.appendChild(table);
    body.appendChild(el('div', 'wt-note',
      'How this account builds positions. A running TWAP is live accumulation; newest first.'));
    try {
      const r = await fetch(`/api/hl/twaps?address=${addr}`);
      const twaps = await r.json();
      if (twaps.error) throw new Error(twaps.error);
      table.innerHTML = '';
      const headRow = el('div', 'wt-row wt-cols');
      for (const h of ['Time', 'Coin', 'Side', 'Filled', 'Notional', 'Over', 'Status']) {
        headRow.appendChild(el('span', null, h));
      }
      table.appendChild(headRow);
      if (!twaps.length) table.appendChild(el('div', 'muted pad', 'No TWAPs on record.'));
      for (const t of twaps) {
        const row = el('div', 'wt-row');
        const d = new Date(t.time);
        row.appendChild(el('span', null, t.time
          ? `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} ${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`
          : '—'));
        row.appendChild(coinCell(t.coin));
        row.appendChild(el('span', t.side === 'buy' ? 'up' : 'down', t.side + (t.reduceOnly ? ' · RO' : '')));
        const pct = t.sz > 0 ? Math.min(100, (t.executedSz / t.sz) * 100) : 0;
        row.appendChild(el('span', null, `${pct.toFixed(0)}%`));
        row.appendChild(el('span', null, usd(t.executedNtl)));
        row.appendChild(el('span', null, t.minutes >= 60 ? `${(t.minutes / 60).toFixed(1)}h` : `${t.minutes}m`));
        row.appendChild(el('span', t.status === 'activated' ? 'up' : '', t.status === 'activated' ? 'running' : t.status));
        table.appendChild(row);
      }
    } catch (e) {
      table.innerHTML = '';
      table.appendChild(listState({ kind: 'error', icon: 'x', message: `Could not load TWAPs - ${e.message}` }));
    }
  };

  const paintFills = async (acct) => {
    const table = el('div', 'wt-table');
    table.appendChild(el('div', 'muted pad', 'Loading fills…'));
    body.appendChild(table);
    body.appendChild(el('div', 'wt-note', `Most recent fills, newest first. Account value ${usd(acct.accountValue)}.`));
    try {
      const r = await fetch(`/api/hl/fills?address=${addr}`);
      const fills = await r.json();
      if (fills.error) throw new Error(fills.error);
      table.innerHTML = '';
      const headRow = el('div', 'wt-row wt-cols');
      for (const h of ['Time', 'Coin', 'Action', 'Size', 'Price', 'Closed PnL']) {
        headRow.appendChild(el('span', null, h));
      }
      table.appendChild(headRow);
      if (!fills.length) table.appendChild(el('div', 'muted pad', 'No fills yet.'));
      for (const f of fills) {
        const row = el('div', 'wt-row');
        const t = new Date(f.time);
        row.appendChild(el('span', null,
          `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')} ${String(t.getUTCDate()).padStart(2, '0')}.${String(t.getUTCMonth() + 1).padStart(2, '0')}`));
        row.appendChild(coinCell(f.coin));
        row.appendChild(el('span', f.side === 'buy' ? 'up' : 'down', f.dir || f.side));
        row.appendChild(el('span', null, String(f.sz)));
        row.appendChild(el('span', null, px(f.px)));
        row.appendChild(el('span', f.closedPnl > 0 ? 'up' : f.closedPnl < 0 ? 'down' : '', f.closedPnl ? signedUsd(f.closedPnl) : '—'));
        table.appendChild(row);
      }
    } catch (e) {
      table.innerHTML = '';
      table.appendChild(listState({ kind: 'error', icon: 'x', message: `Could not load fills - ${e.message}` }));
    }
  };

  const load = async () => {
    try {
      const r = await fetch(`/api/hl/account?address=${addr}`);
      const acct = await r.json();
      if (acct.error) throw new Error(acct.error);
      paint(acct);
    } catch (e) {
      body.innerHTML = '';
      body.appendChild(listState({ kind: 'error', icon: 'x', message: `Could not load the account - ${e.message}` }));
    }
  };

  clearInterval(timer);
  timer = setInterval(load, REFRESH_MS);
  load();

  openWindow({
    id: WIN_ID,
    title: `Wallet — ${addr.slice(0, 8)}…`,
    body,
    w: 560,
    h: 480,
    onClose: () => { clearInterval(timer); timer = 0; },
  });
}
