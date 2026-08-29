/* THE ACCOUNT'S CURVE - HyperDiscipline's wallet chart, ported.
 *
 * "There was, like, a chart for the PnL and stuff on hyperdiscipline... add the one from
 * hyperdiscipline, not generate one or build one." So this follows
 * HyperDiscipline/src/components/WatchedWalletPage.jsx rather than being designed here: the same
 * two metrics, the same four windows, the same Catmull-Rom trace over an area that is green above
 * zero and red below, the same five round rungs with their amounts in a right-hand gutter, and the
 * same headline - a quiet label with the window's number under it.
 *
 * THREE THINGS ARE DELIBERATELY NOT COPIED.
 *
 * The inks. HD is a React build on Tailwind's palette (#4ade80 / #ff7a8a) and this application is
 * on TradingView's; the liquidation map was moved off that pair for exactly this reason, and a
 * wallet page carrying it would set the two side by side again. Direction is PALETTE.candleUp /
 * candleDown, which is what every other surface here means by up and down.
 *
 * The technology. HD draws SVG nodes from React state; this is a canvas like every other plot in
 * the application, so it gets device-pixel crispness and one repaint per frame.
 *
 * The arithmetic behind the line, which is not ours to invent. `pnlHistory` is mark-to-market and
 * already cumulative from the start of its window, so the last point IS the window's net PnL - no
 * summing of fills, and an open position's move is in the line rather than missing from it until
 * the position closes. See fetchHlPortfolio in src/venues/hyperliquid.ts.
 */

import { PALETTE, snapTextOn } from './draw.js';

/* HL keeps one bucket per window and these are four it publishes. `perp*` exists too; the page's
   own totals are combined, so combined is what this draws. */
const RANGES = [
  { id: '24H', period: 'day' },
  { id: '1W', period: 'week' },
  { id: '1M', period: 'month' },
  { id: 'All', period: 'allTime' },
];
const METRICS = [
  { id: 'pnl', label: 'PnL', field: 'pnlHistory' },
  { id: 'value', label: 'Value', field: 'accountValueHistory' },
];

const RANGE_KEY = 'orderflow.wallet.chart.range';
const METRIC_KEY = 'orderflow.wallet.chart.metric';
const PLOT_H = 168;
/* The amounts live OUTSIDE the plot on the right, the same side the chart next door puts its price
   scale. Dropped entirely below 360px, where 52 pixels is a sixth of the width. */
const PAD_R = 52;
const N_VGRID = 10;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

function hexA(hex, a) {
  const s = String(hex).replace('#', '');
  return `rgba(${parseInt(s.slice(0, 2), 16)},${parseInt(s.slice(2, 4), 16)},${parseInt(s.slice(4, 6), 16)},${a})`;
}

/* HD's own axis money: "$0" / "$20M" / "$1.5M". Short, because it has 52px to live in. */
export function fmtAxisUsd(v) {
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  const [div, suffix] = a >= 1e9 ? [1e9, 'B'] : a >= 1e6 ? [1e6, 'M'] : a >= 1e3 ? [1e3, 'K'] : [1, ''];
  const n = a / div;
  const s = (n >= 100 || Number.isInteger(n)) ? n.toFixed(0) : n.toFixed(1);
  return `${sign}$${s}${suffix}`;
}

const fmtSigned = (v) => `${v >= 0 ? '+' : '-'}${fmtAxisUsd(Math.abs(v))}`;

/* Round rungs: 1 / 2 / 5 / 10 against the decade, HD's rule and this application's own. An axis
   stepped into equal slices prints 89,689 and moves as the data does, which reads as a debug
   print rather than a scale. */
export function niceTicks(lo, hi, count) {
  const range = hi - lo;
  if (!(range > 0) || !Number.isFinite(range)) return [];
  const raw = range / Math.max(1, count - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6 && out.length < 20; v += step) {
    out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  }
  return out;
}

const load = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

/**
 * Mount the chart into `host`.
 * @param {HTMLElement} host
 * @returns {{setAddress:(a:string)=>void, destroy:()=>void}}
 */
export function createWalletChart(host) {
  const st = {
    address: '',
    periods: null,
    loading: false,
    error: '',
    range: RANGES.some((r) => r.id === load(RANGE_KEY, '')) ? load(RANGE_KEY, '') : '1W',
    metric: METRICS.some((m) => m.id === load(METRIC_KEY, '')) ? load(METRIC_KEY, '') : 'pnl',
    hover: null,
    raf: 0,
    ro: null,
    timer: 0,
    /* True once the server has said it does not have the portfolio route at all. */
    absent: false,
  };

  const root = el('div', 'wc-root');
  const bar = el('div', 'wc-bar');
  const pills = el('div', 'wc-pills');
  const modes = el('div', 'wc-modes');
  const headline = el('div', 'wc-headline');
  const hLabel = el('div', 'wc-hlabel');
  const hValue = el('div', 'wc-hvalue');
  headline.append(hLabel, hValue);
  bar.append(pills, modes, headline);
  const stage = el('div', 'wc-stage');
  const cv = document.createElement('canvas');
  cv.className = 'wc-canvas';
  const card = el('div', 'wc-card');
  card.hidden = true;
  stage.append(cv, card);
  root.append(bar, stage);
  host.appendChild(root);

  const paintControls = () => {
    pills.textContent = '';
    for (const r of RANGES) {
      const b = el('button', `wc-pill${r.id === st.range ? ' on' : ''}`, r.id);
      b.type = 'button';
      b.addEventListener('click', () => {
        st.range = r.id;
        save(RANGE_KEY, r.id);
        st.hover = null;
        paintControls();
        render();
      });
      pills.appendChild(b);
    }
    modes.textContent = '';
    for (const m of METRICS) {
      const b = el('button', `wc-mode${m.id === st.metric ? ' on' : ''}`, m.label);
      b.type = 'button';
      b.addEventListener('click', () => {
        st.metric = m.id;
        save(METRIC_KEY, m.id);
        st.hover = null;
        paintControls();
        render();
      });
      modes.appendChild(b);
    }
  };

  /** The {t,v} series for the chosen window and metric; [] when the venue has no bucket. */
  const series = () => {
    const r = RANGES.find((x) => x.id === st.range);
    const m = METRICS.find((x) => x.id === st.metric);
    const bucket = st.periods && r ? st.periods[r.period] : null;
    const arr = bucket && m ? bucket[m.field] : null;
    if (!Array.isArray(arr)) return [];
    return arr
      .map((row) => ({ t: Number(row[0]), v: Number(row[1]) }))
      .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v));
  };

  /* ONE RETRY, AND THEN KEEP IT FRESH.
   *
   * The route answers 200 with an `error` in it rather than a 502, because it is polled by a page
   * that stays open and Hyperliquid refuses for a few seconds at a time under its own rate limit.
   * The first version of this treated that as final and printed "Hyperliquid did not answer" for
   * as long as the wallet was open - which is exactly what it did the first time it was driven,
   * on an account whose history was sitting one retry away.
   *
   * A refusal is not news about the account, so the last good series stays on screen while the
   * next attempt goes out, and the message only appears when there has never been one.
   */
  const REFRESH_MS = 60_000;

  const fetchOnce = async (address) => {
    const res = await fetch(`/api/hl/portfolio?address=${encodeURIComponent(address)}`);
    /* A SERVER WITHOUT THE ROUTE IS NOT A SERVER THAT FAILED, and the difference has to be visible
       from here: this module can be deployed before the route it reads, and a 404 answered with
       "Hyperliquid did not answer" would be a lie printed across a wallet page. `absent` retires
       the chart entirely - see below - so an older server simply has no chart rather than a broken
       one. */
    if (res.status === 404) { st.absent = true; return null; }
    const d = await res.json();
    return d && d.periods ? d.periods : null;
  };

  const fetchFor = async (address) => {
    st.loading = !st.periods;
    st.error = '';
    render();
    try {
      let periods = await fetchOnce(address);
      if (!periods) {
        await new Promise((r) => setTimeout(r, 1500));
        if (st.address !== address) return;
        periods = await fetchOnce(address);
      }
      if (st.address !== address) return;   // moved on while this was in flight
      if (periods) { st.periods = periods; st.error = ''; } else if (!st.periods) st.error = 'unavailable';
    } catch {
      if (st.address === address && !st.periods) st.error = 'unavailable';
    } finally {
      if (st.absent) {
        clearInterval(st.timer);
        root.hidden = true;
      } else if (st.address === address) { st.loading = false; render(); }
    }
  };

  const renderNow = () => {
    const w = Math.max(1, Math.round(stage.clientWidth));
    const h = PLOT_H;
    const padR = w > 360 ? PAD_R : 0;
    const plotW = Math.max(1, w - padR);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    if (cv.width !== cw || cv.height !== ch) {
      cv.width = cw;
      cv.height = ch;
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
    }
    /* Text on the device grid - see snapTextOn. */
    const ctx = snapTextOn(cv.getContext('2d'));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const data = series();
    const isValue = st.metric === 'value';
    const rangeWord = st.range === 'All' ? 'All-time' : st.range;
    hLabel.textContent = isValue ? 'Account value' : `${rangeWord} PnL`;
    const face = PALETTE.ui || '"Plex Sans", system-ui';

    if (data.length < 2) {
      hValue.textContent = '';
      hValue.className = 'wc-hvalue';
      /* HD's empty state: the shape of the chart with a dashed middle rather than a void. Somebody
         with no history should see an instrument that works and has nothing to say. */
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, Math.round(h / 2) + 0.5);
      ctx.lineTo(plotW, Math.round(h / 2) + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = PALETTE.inkFaint;
      ctx.font = `12px ${face}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.loading ? 'Reading the account…'
        : st.error ? 'Hyperliquid did not answer.'
          : `No activity in the ${st.range} window.`, plotW / 2, h / 2);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      card.hidden = true;
      return;
    }

    const tMin = data[0].t;
    const tMax = data[data.length - 1].t;
    const tSpan = Math.max(1, tMax - tMin);
    let yMin = Infinity;
    let yMax = -Infinity;
    for (const p of data) {
      if (p.v < yMin) yMin = p.v;
      if (p.v > yMax) yMax = p.v;
    }
    /* ZERO IS ALWAYS ON A PnL AXIS - broke-even is the line the whole chart is read against.
       Account value skips it, or a hundred-thousand-dollar wallet sits in the top hair of an axis
       that starts at nothing. HD's rule exactly. */
    if (!isValue) { yMin = Math.min(yMin, 0); yMax = Math.max(yMax, 0); }
    const pad = Math.max(0.01, yMax - yMin) * 0.1;
    const yLo = yMin - pad;
    const yHi = yMax + pad;
    const yRange = yHi - yLo || 1;
    const xAt = (t) => ((t - tMin) / tSpan) * plotW;
    const yAt = (v) => h - ((v - yLo) / yRange) * h;

    const last = data[data.length - 1].v;
    const positive = isValue ? last >= data[0].v : last >= 0;
    const ink = positive ? PALETTE.candleUp : PALETTE.candleDown;
    hValue.textContent = isValue ? fmtAxisUsd(last) : fmtSigned(last);
    hValue.className = `wc-hvalue ${positive ? 'up' : 'down'}`;

    /* The grid first, so the area and the trace paint over it. Solid hairlines, the way this
       application's own chart draws them - a dashed grid reads as decorative chrome. */
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    const ticks = niceTicks(yLo, yHi, 5);
    for (const v of ticks) {
      const gy = Math.round(yAt(v)) + 0.5;
      if (gy < 0 || gy > h) continue;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(plotW, gy);
      ctx.stroke();
    }
    for (let i = 0; i <= N_VGRID; i++) {
      const gx = Math.round((plotW * i) / N_VGRID) + 0.5;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }

    const pts = data.map((p) => ({ x: xAt(p.t), y: yAt(p.v) }));
    /* Catmull-Rom through every point, as cubics, and it matters more than it sounds: a portfolio
       series is sampled coarsely - a day window is a point every few minutes - and a polyline
       through those reads as a sawtooth the account never traded. */
    const trace = new Path2D();
    trace.moveTo(pts[0].x, pts[0].y);
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2] || p2;
      trace.bezierCurveTo(
        p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6,
        p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6,
        p2.x, p2.y,
      );
    }

    /* THE AREA IS CUT AT ZERO, which is what makes the chart readable at a glance: the ground
       under the trace is green where the account is up and red where it is down, so a crossing is
       a colour change rather than a number you have to go and find. Account value has no
       meaningful zero, so its area takes the trace's own direction throughout. */
    const area = new Path2D();
    area.addPath(trace);
    area.lineTo(pts[pts.length - 1].x, h);
    area.lineTo(pts[0].x, h);
    area.closePath();
    const band = (top, bottom, colour, fromTop) => {
      if (!(bottom - top > 0)) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, top, plotW, bottom - top);
      ctx.clip();
      const g = ctx.createLinearGradient(0, fromTop ? top : bottom, 0, fromTop ? bottom : top);
      g.addColorStop(0, hexA(colour, 0.18));
      g.addColorStop(1, hexA(colour, 0));
      ctx.fillStyle = g;
      ctx.fill(area);
      ctx.restore();
    };
    if (isValue) band(0, h, ink, true);
    else {
      const yZero = Math.max(0, Math.min(h, yAt(0)));
      band(0, yZero, PALETTE.candleUp, true);
      band(yZero, h, PALETTE.candleDown, false);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, plotW, h);
    ctx.clip();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke(trace);
    ctx.restore();

    if (padR) {
      ctx.font = `10px ${face}`;
      ctx.fillStyle = PALETTE.inkDim;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (const v of ticks) {
        const gy = yAt(v);
        if (gy < 6 || gy > h - 4) continue;
        ctx.fillText(fmtAxisUsd(v), plotW + 7, gy);
      }
      ctx.textBaseline = 'alphabetic';
    }

    if (st.hover && st.hover.x >= 0 && st.hover.x <= plotW) {
      const t = tMin + (st.hover.x / plotW) * tSpan;
      let lo = 0;
      let hi = data.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >>> 1;
        if (data[mid].t <= t) lo = mid; else hi = mid;
      }
      const a = data[lo];
      const b = data[hi];
      const f = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t);
      const v = a.v + (b.v - a.v) * f;
      const hx = xAt(t);
      const hy = yAt(v);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(Math.round(hx) + 0.5, 0);
      ctx.lineTo(Math.round(hx) + 0.5, h);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(hx, hy, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = ink;
      ctx.fill();
      /* Ringed in the page's own ground so the dot reads as sitting ON the line rather than as a
         bead threaded through it. */
      ctx.strokeStyle = PALETTE.bg;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      card.textContent = '';
      card.appendChild(el('div', 'wc-card-t', new Date(t).toLocaleString(undefined, {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
      })));
      card.appendChild(el('div', `wc-card-v ${isValue || v >= 0 ? 'up' : 'down'}`,
        isValue ? fmtAxisUsd(v) : fmtSigned(v)));
      const flip = hx > plotW * 0.6;
      card.style.left = flip ? '' : `${hx + 12}px`;
      card.style.right = flip ? `${w - hx + 12}px` : '';
      card.hidden = false;
    } else {
      card.hidden = true;
    }
  };

  const render = () => {
    if (st.raf) return;
    st.raf = requestAnimationFrame(() => { st.raf = 0; renderNow(); });
  };

  cv.addEventListener('pointermove', (e) => {
    const r = cv.getBoundingClientRect();
    st.hover = { x: e.clientX - r.left, y: e.clientY - r.top };
    render();
  });
  cv.addEventListener('pointerleave', () => { st.hover = null; render(); });

  st.ro = new ResizeObserver(() => render());
  st.ro.observe(stage);
  paintControls();
  renderNow();

  return {
    setAddress(address) {
      const a = String(address || '').toLowerCase();
      if (a === st.address) return;
      st.address = a;
      st.periods = null;
      st.hover = null;
      clearInterval(st.timer);
      if (st.absent) return;
      if (/^0x[0-9a-f]{40}$/.test(a)) {
        void fetchFor(a);
        /* The curve moves with the mark, so a page left open should not be showing the account as
           it stood when it was opened. Same cadence as the tables beside it. */
        st.timer = setInterval(() => { if (st.address === a) void fetchFor(a); }, REFRESH_MS);
      } else render();
    },
    destroy() {
      st.ro?.disconnect();
      clearInterval(st.timer);
      if (st.raf) cancelAnimationFrame(st.raf);
      root.remove();
    },
  };
}
