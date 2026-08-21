/* The Liquidation Map as its own VIEW - the HyperDiscipline page, reborn in this product.
 *
 * The overlay decorates the price chart; this is the instrument on its own: pick any of the
 * tracked Hyperliquid coins, see the walls coming out of the right side against a price axis,
 * the mirrored cumulative profile, the totals and the largest single positions - and click
 * anything to see WHOSE it is, straight through to the wallet inspector.
 *
 * It fetches its own map rather than sharing the overlay's singleton, because the chart may be
 * watching BTC while this window walks the alt book. Refreshes on the worker's own cadence
 * while open; stops when closed.
 */

import { openWindow } from './window.js';
import { lucide } from './icons.js';
import { openLiqLevel, profileCanvas } from './liqmap-panel.js';
import { openWallet } from './wallet-window.js';

const WIN_ID = 'liqmap-view';
const REFRESH_MS = 20_000;

let timer = 0;
let coin = 'BTC';
let coins = [];

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const fmt = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B`
  : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : `$${Math.round(v / 1e3)}k`);

/** The wall chart: price on the vertical, liquidation notional as bars out of the right edge. */
function wallCanvas(m, onPick) {
  const W = 620;
  const H = 430;
  const cv = document.createElement('canvas');
  const dpr = window.devicePixelRatio || 1;
  cv.width = W * dpr;
  cv.height = H * dpr;
  cv.style.width = W + 'px';
  cv.style.height = H + 'px';
  cv.className = 'lv-wall';
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);

  const css = (name, fall) => (getComputedStyle(document.documentElement).getPropertyValue(name) || fall).trim() || fall;
  const sell = css('--sell-hi', '#f2635c');
  const buy = css('--buy-hi', '#2fd39b');
  const ink = css('--ink', '#d3d6de');
  const faint = css('--ink-faint', '#6a6d78');
  const line = css('--line', '#2a2e39');

  const bars = [];
  if (!m || !m.buckets.length || !m.mark) return { cv, bars };

  /* The band follows the DATA, clamped to +/-40% of mark: everything real stays visible, one
     absurd outlier cannot flatten the map. */
  const lo = Math.max(m.mark * 0.6, Math.min(...m.buckets.map((b) => b.price)));
  const hi = Math.min(m.mark * 1.4, Math.max(...m.buckets.map((b) => b.price)));
  const yOf = (p) => 14 + ((hi - p) / (hi - lo || 1)) * (H - 42);
  const axisX = W - 64;

  let peak = 1;
  for (const b of m.buckets) {
    if (b.price < lo || b.price > hi) continue;
    peak = Math.max(peak, b.longNotional + b.shortNotional);
  }

  // grid whispers: three dotted rows
  ctx.strokeStyle = line;
  ctx.setLineDash([1, 2]);
  for (const f of [0.25, 0.5, 0.75]) {
    const y = Math.round(14 + f * (H - 42)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(axisX, y);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  const rowH = Math.max(2, Math.min(9, (H - 42) / (m.buckets.length || 1) - 1));
  for (const b of m.buckets) {
    if (b.price < lo || b.price > hi) continue;
    const total = b.longNotional + b.shortNotional;
    const w = Math.max(2, (total / peak) * (axisX - 30));
    const y = Math.round(yOf(b.price) - rowH / 2);
    ctx.fillStyle = b.longNotional >= b.shortNotional ? sell : buy;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(axisX - w, y, w, rowH);
    bars.push({ x: axisX - w, y0: y - 2, y1: y + rowH + 2, bucket: b });
  }
  ctx.globalAlpha = 1;

  // the mark, dashed across
  const my = Math.round(yOf(m.mark)) + 0.5;
  ctx.strokeStyle = faint;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(0, my);
  ctx.lineTo(axisX, my);
  ctx.stroke();
  ctx.setLineDash([]);

  // price axis
  ctx.font = `10px ${css('--mono', 'monospace')}`;
  ctx.fillStyle = faint;
  ctx.textAlign = 'left';
  for (const f of [0, 0.25, 0.5, 0.75, 1]) {
    const p = hi - f * (hi - lo);
    ctx.fillText(Math.round(p).toLocaleString(), axisX + 6, Math.round(14 + f * (H - 42)) + 3);
  }
  ctx.fillStyle = ink;
  ctx.fillText(Math.round(m.mark).toLocaleString(), axisX + 6, my + 3);

  // the five loudest walls get their number
  const top = [...m.buckets].filter((b) => b.price >= lo && b.price <= hi)
    .sort((a, b) => (b.longNotional + b.shortNotional) - (a.longNotional + a.shortNotional))
    .slice(0, 5);
  ctx.textAlign = 'right';
  for (const b of top) {
    const total = b.longNotional + b.shortNotional;
    const w = Math.max(2, (total / peak) * (axisX - 30));
    ctx.fillStyle = ink;
    ctx.fillText(fmt(total), axisX - w - 5, Math.round(yOf(b.price)) + 3);
  }
  ctx.textAlign = 'left';

  cv.addEventListener('pointermove', (e) => {
    const r = cv.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    cv.style.cursor = bars.some((bb) => y >= bb.y0 && y <= bb.y1 && x >= bb.x - 4) ? 'pointer' : 'default';
  });
  cv.addEventListener('click', (e) => {
    const r = cv.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const hit = bars.find((bb) => y >= bb.y0 && y <= bb.y1 && x >= bb.x - 4);
    if (hit) onPick(hit.bucket);
  });
  return { cv, bars };
}

export function openLiqmapView(startCoin) {
  if (startCoin) coin = String(startCoin).toUpperCase();
  const body = el('div', 'lv-root');
  body.appendChild(el('div', 'muted pad', 'Loading map…'));

  const paint = (m) => {
    body.innerHTML = '';

    /* coin row: search + the pills that match */
    const bar = el('div', 'lv-bar');
    const wrap = el('span', 'im-searchwrap lv-search');
    wrap.appendChild(lucide('search', 14));
    const inp = el('input', 'search im-search');
    inp.placeholder = 'Coin';
    wrap.appendChild(inp);
    bar.appendChild(wrap);
    const pillrow = el('span', 'lv-pills');
    const paintPills = (needle) => {
      pillrow.innerHTML = '';
      const q = (needle || '').trim().toUpperCase();
      const list = coins.filter((c) => !q || c.includes(q));
      for (const c of [coin, ...list.filter((c2) => c2 !== coin)].slice(0, 14)) {
        const b = el('button', 'ip-pill' + (c === coin ? ' on' : ''), c);
        b.addEventListener('click', () => {
          coin = c;
          load();
        });
        pillrow.appendChild(b);
      }
    };
    paintPills('');
    inp.addEventListener('input', () => paintPills(inp.value));
    bar.appendChild(pillrow);
    body.appendChild(bar);

    if (!m) {
      body.appendChild(el('div', 'lm-empty', 'No map for this coin yet - the sweep may not have reached it.'));
      return;
    }

    const split = el('div', 'lv-split');
    const { cv } = wallCanvas(m, (bucket) => openLiqLevel(bucket, m));
    split.appendChild(cv);

    const side = el('div', 'lv-side');
    side.appendChild(el('div', 'lm-title', 'Cumulative to reach price'));
    side.appendChild(profileCanvas(m));
    let longUsd = 0;
    let shortUsd = 0;
    for (const b of m.buckets) {
      longUsd += b.longNotional;
      shortUsd += b.shortNotional;
    }
    side.appendChild(el('div', 'lm-title', 'Totals'));
    const tot = el('div', 'lv-tot');
    tot.appendChild(el('span', 'lm-side long', `Longs ${fmt(longUsd)}`));
    tot.appendChild(el('span', 'lm-side short', `Shorts ${fmt(shortUsd)}`));
    side.appendChild(tot);
    side.appendChild(el('div', 'lm-title', 'Largest positions'));
    const rows = el('div', 'lm-rows');
    const biggest = [...(m.topLong || []), ...(m.topShort || [])]
      .sort((a, b) => b.notional - a.notional).slice(0, 7);
    for (const r of biggest) {
      const row = el('div', 'lm-row');
      const a = el('button', 'lm-addr');
      a.type = 'button';
      a.textContent = `${r.address.slice(0, 6)}…${r.address.slice(-4)}`;
      a.title = 'Open wallet inspector';
      a.addEventListener('click', () => openWallet(r.address));
      row.appendChild(a);
      row.appendChild(el('span', `lm-side ${r.side}`, `${r.side} ${r.leverage ? r.leverage + 'x' : ''}`));
      if (m.mark) {
        const away = ((r.liqPx - m.mark) / m.mark) * 100;
        row.appendChild(el('span', `lm-away ${away >= 0 ? 'up' : 'down'}`, `${away >= 0 ? '+' : ''}${away.toFixed(1)}%`));
      }
      row.appendChild(el('span', `lm-usd ${r.side}`, fmt(r.notional)));
      rows.appendChild(row);
    }
    side.appendChild(rows);
    split.appendChild(side);
    body.appendChild(split);

    body.appendChild(el('div', 'lm-note',
      `Hyperliquid - ${m.whaleCount} accounts tracked. Longs liquidate below price as forced `
      + 'selling, shorts above as forced buying. Click a wall to see whose it is.'));
  };

  const load = async () => {
    try {
      if (!coins.length) {
        const r0 = await fetch('/api/liqmap/coins');
        const c = await r0.json();
        coins = Array.isArray(c.coins) ? c.coins : [];
      }
      const r = await fetch(`/api/liqmap?coin=${encodeURIComponent(coin)}`);
      const m = r.ok ? await r.json() : null;
      paint(m && m.buckets ? m : null);
    } catch {
      paint(null);
    }
  };

  clearInterval(timer);
  timer = setInterval(load, REFRESH_MS);
  load();

  openWindow({
    id: WIN_ID,
    title: 'Liquidation Map',
    body,
    w: 960,
    h: 640,
    onClose: () => {
      clearInterval(timer);
      timer = 0;
    },
  });
}
