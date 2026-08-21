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

import { openWindow } from './window.js';
import { lucide } from './icons.js';

const WIN_ID = 'wallet';
const REFRESH_MS = 15_000;

let timer = 0;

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

  const body = el('div', 'wt-root');
  body.appendChild(el('div', 'muted pad', 'Loading account…'));

  const paint = (view) => {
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
    stat('Account value', usd(view.accountValue));
    const pnl = view.positions.reduce((t, p) => t + (Number.isFinite(p.unrealizedPnl) ? p.unrealizedPnl : 0), 0);
    stat('Unrealized PnL', signedUsd(pnl), pnl >= 0 ? 'up' : 'down');
    stat('Margin used', usd(view.totalMarginUsed));
    stat('Open notional', usd(view.totalNtlPos));
    body.appendChild(stats);

    if (!view.positions.length) {
      body.appendChild(el('div', 'muted pad', 'No open positions.'));
      return;
    }

    const table = el('div', 'wt-table');
    const headRow = el('div', 'wt-row wt-cols');
    for (const h of ['Coin', 'Side', 'Size', 'Entry', 'Liq. price', 'uPnL']) {
      headRow.appendChild(el('span', null, h));
    }
    table.appendChild(headRow);

    for (const p of view.positions) {
      const long = p.szi > 0;
      const row = el('div', 'wt-row');
      row.appendChild(el('span', 'wt-coin', p.coin));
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

  const load = async () => {
    try {
      const r = await fetch(`/api/hl/account?address=${addr}`);
      const view = await r.json();
      if (view.error) throw new Error(view.error);
      paint(view);
    } catch (e) {
      body.innerHTML = '';
      body.appendChild(el('div', 'lm-empty', `Could not load the account - ${e.message}`));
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
