/* THE TRADE VIEW — HyperDiscipline's /trade face, ported into this build.
 *
 * Source of truth: C:\Users\elias\HyperDiscipline (src/components/trade/TradeTerminal.jsx and
 * friends; TRADE_DESIGN_PUNCHLIST.md; GUARDRAIL_FACE_ARCHITECTURE.md). The owner asked for HD's
 * interface and backend to BE the exchange/trading panel here.
 *
 * WHAT THIS SLICE IS (HD's V1 posture, on purpose):
 *   - LIVE Hyperliquid market data from the venue's public edge (info + ws), the way HD's own
 *     hlDatafeed/useHlMarketData read it.
 *   - The HD ticket: Buy/Sell, market/limit, size with one-tap percent snaps, leverage, the stop
 *     row with HD's "required within five minutes" warning, and the verdict card.
 *   - The handoff, NOT the routing: the CTA opens HD's own guarded face on app.hyperdiscipline.xyz
 *     for the same coin. HD's architecture is explicit - order ROUTING is Tier 2, hard-gated and
 *     default-NO: "HD validates against your rules and never holds your funds". This build does
 *     not place orders, and never will on this slice.
 *   - The discipline verdict slot is one function (hdCheck) so the next slice can wire HD's
 *     api-gateway (dev-api.hyperdiscipline.xyz) behind wallet auth without touching the UI.
 *
 * No-build plain JS, like every view here. NO TypeScript annotations.
 */

import { lucide } from './icons.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const HL_INFO = 'https://api.hyperliquid.xyz/info';
const HL_WS = 'wss://api.hyperliquid.xyz/ws';
const HD_APP = 'https://app.hyperdiscipline.xyz/trade';

let st = null; // the whole live view; null when closed

const fmtPx = (v) => (v >= 100000 ? Math.round(v).toLocaleString('en-US')
  : v >= 100 ? Number(v).toFixed(1) : String(Number(Number(v).toPrecision(6))));
const fmtSz = (v) => (Math.abs(v) >= 1000 ? Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 })
  : Number(v).toPrecision(5).replace(/\.?0+$/, ''));
const fmtM = (v) => (v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M'
  : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : String(Math.round(v)));
const fmtUsd = (v) => '$' + fmtM(v);

/* ---------------------------------------------------------------- the HL edge */

async function info(body) {
  const r = await fetch(HL_INFO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('hl ' + r.status);
  return r.json();
}

/* The universe comes from this build's OWN backend, same-origin: /api/tickers prices the whole
   Hyperlinear linear universe (HD's hlDatafeed reads the venue edge directly, but a browser
   cannot POST cross-origin /info - the reason HD built hl-proxy and this build has tickers). */
async function loadUniverse() {
  const r = await fetch('/api/tickers');
  if (!r.ok) throw new Error('tickers ' + r.status);
  const m = await r.json();
  const out = [];
  for (const k in (m.tickers || {})) {
    const x = m.tickers[k];
    if (x.venue !== 'hyperliquid' || x.market !== 'linear') continue;
    const last = Number(x.last) || 0;
    out.push({ name: x.symbol, maxLeverage: 40, szDecimals: 2,
      mark: last, prev: x.changePct ? last / (1 + x.changePct / 100) : last, vol: Number(x.turnover) || 0 });
  }
  return out;
}

/* The live per-coin context, same-origin too: mark, previous day and volume for ONE coin. */
async function loadCtx(coin) {
  const r = await fetch('/api/hl/ctx?coin=' + encodeURIComponent(coin));
  if (!r.ok) throw new Error('ctx ' + r.status);
  const c = await r.json();
  if (!c || !c.mark || c.unavailable) return null;
  return { name: c.coin, maxLeverage: 40, mark: Number(c.mark) || 0,
    prev: Number(c.prevDayPx) || 0, vol: Number(c.dayNtlVlm) || 0 };
}

/* ------------------------------------------------------------------ the view */

export function renderTradeView(host, opts = {}) {
  closeTradeView();
  st = { opts, coin: opts.coin || 'BTC', side: 'buy', kind: 'market', sizePct: 10, lev: 3,
    universe: [], ws: null, timers: [], book: null, trades: [], tab: 'book', maxLev: 20 };

  const wrap = el('div', 'hdtv');
  const head = el('div', 'hdtv-head panel-head');
  const back = el('button', 'newtab-back');
  back.type = 'button';
  back.appendChild(lucide('chevronLeft', 14));
  back.appendChild(el('span', null, 'Back'));
  back.addEventListener('click', () => opts.onBack && opts.onBack());
  head.appendChild(back);
  head.appendChild(el('div', 'hdtv-brand', 'Trade'));
  const hd = el('a', 'hdtv-hdchip');
  hd.href = HD_APP; hd.target = '_blank'; hd.rel = 'noopener';
  hd.appendChild(el('span', null, 'HyperDiscipline'));
  hd.appendChild(lucide('chevronRight', 12));
  head.appendChild(hd);
  wrap.appendChild(head);

  /* market header: the selector, the mark, the day */
  const mkt = el('div', 'hdtv-mkt');
  const pick = el('button', 'hdtv-coin');
  pick.type = 'button';
  pick.appendChild(el('span', 'hdtv-coin-name', st.coin));
  pick.appendChild(lucide('chevronDown', 13));
  pick.addEventListener('click', () => pickCoin());
  mkt.appendChild(pick);
  const mktRight = el('div', 'hdtv-mkt-right');
  st.markEl = el('div', 'hdtv-mark', '\u2014');
  mktRight.appendChild(st.markEl);
  st.chgEl = el('div', 'hdtv-chg', '');
  mktRight.appendChild(st.chgEl);
  mkt.appendChild(mktRight);
  wrap.appendChild(mkt);
  st.pick = pick;

  wrap.appendChild(buildTicket());
  wrap.appendChild(buildTape());
  wrap.appendChild(el('div', 'hdtv-foot', 'HD validates against your rules and never holds your funds. Routing stays on HyperDiscipline\u2019s guarded face.'));

  host.appendChild(wrap);
  st.wrap = wrap;
  boot();
}

function buildTicket() {
  const t = el('div', 'hdtv-ticket');
  const seg = el('div', 'hdtv-seg');
  const mkSeg = (id, label) => {
    const b = el('button', 'hdtv-seg-btn' + (st.side === id ? ' on' : '') + ' is-' + id);
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', () => { st.side = id; [...seg.children].forEach((c) => c.classList.remove('on')); b.classList.add('on'); paintAll(); });
    return b;
  };
  seg.appendChild(mkSeg('buy', 'Buy'));
  seg.appendChild(mkSeg('sell', 'Sell'));
  t.appendChild(seg);

  const kinds = el('div', 'hdtv-kinds');
  const mkKind = (id) => {
    const b = el('button', 'hdtv-kind' + (st.kind === id ? ' on' : ''));
    b.type = 'button';
    b.textContent = id === 'market' ? 'Market' : 'Limit';
    b.addEventListener('click', () => { st.kind = id; [...kinds.children].forEach((c) => c.classList.remove('on')); b.classList.add('on'); paintAll(); });
    return b;
  };
  kinds.appendChild(mkKind('market'));
  kinds.appendChild(mkKind('limit'));
  t.appendChild(kinds);

  const limRow = el('div', 'hdtv-row');
  limRow.appendChild(el('span', 'hdtv-row-k', 'Limit price'));
  st.limIn = el('input', 'hdtv-in');
  st.limIn.type = 'text'; st.limIn.inputMode = 'decimal'; st.limIn.placeholder = '\u2014';
  st.limIn.addEventListener('input', paintAll);
  limRow.appendChild(st.limIn);
  t.appendChild(limRow); st.limRow = limRow;

  const sizeRow = el('div', 'hdtv-row');
  sizeRow.appendChild(el('span', 'hdtv-row-k', 'Size'));
  st.sizeIn = el('input', 'hdtv-in');
  st.sizeIn.type = 'text'; st.sizeIn.inputMode = 'decimal'; st.sizeIn.value = String(st.sizePct);
  st.sizeIn.addEventListener('input', paintAll);
  sizeRow.appendChild(st.sizeIn);
  sizeRow.appendChild(el('span', 'hdtv-row-unit', '% max'));
  t.appendChild(sizeRow);
  const snaps = el('div', 'hdtv-snaps');
  for (const p of [10, 25, 50, 75, 100]) {
    const b = el('button', 'hdtv-snap' + (p === st.sizePct ? ' on' : ''));
    b.type = 'button';
    b.textContent = p + '%';
    b.addEventListener('click', () => { st.sizePct = p; st.sizeIn.value = String(p); [...snaps.children].forEach((c) => c.classList.remove('on')); b.classList.add('on'); paintAll(); });
    snaps.appendChild(b);
  }
  t.appendChild(snaps); st.snaps = snaps;

  const levRow = el('div', 'hdtv-row');
  levRow.appendChild(el('span', 'hdtv-row-k', 'Leverage'));
  const levBox = el('div', 'hdtv-lev');
  const minus = el('button', 'hdtv-lev-btn'); minus.type = 'button'; minus.textContent = '\u2212';
  st.levEl = el('span', 'hdtv-lev-v', st.lev + 'x');
  const plus = el('button', 'hdtv-lev-btn'); plus.type = 'button'; plus.textContent = '+';
  const step = (d) => { st.lev = Math.max(1, Math.min(st.maxLev, st.lev + d)); st.levEl.textContent = st.lev + 'x'; paintAll(); };
  minus.addEventListener('click', () => step(-1));
  plus.addEventListener('click', () => step(1));
  levBox.appendChild(minus); levBox.appendChild(st.levEl); levBox.appendChild(plus);
  levRow.appendChild(levBox);
  t.appendChild(levRow);

  const slRow = el('div', 'hdtv-row hdtv-sl');
  slRow.appendChild(el('span', 'hdtv-row-k', 'Stop loss'));
  st.slIn = el('input', 'hdtv-in');
  st.slIn.type = 'text'; st.slIn.inputMode = 'decimal'; st.slIn.placeholder = '\u2014';
  st.slIn.addEventListener('input', paintAll);
  slRow.appendChild(st.slIn);
  t.appendChild(slRow); st.slRow = slRow;
  st.warn = el('div', 'hdtv-warn on', 'Heads up \u2014 set your stop. Required within 5 min of entry.');
  t.appendChild(st.warn);

  st.calc = el('div', 'hdtv-calc');
  t.appendChild(st.calc);
  const verdict = el('div', 'hdtv-verdict');
  verdict.appendChild(el('div', 'hdtv-verdict-k', 'Discipline'));
  st.verdictEl = el('div', 'hdtv-verdict-v', '');
  verdict.appendChild(st.verdictEl);
  t.appendChild(verdict);

  st.cta = el('a', 'hdtv-cta');
  t.appendChild(st.cta);

  st.paint = paintAll;
  st.paint();
  return t;
}
/* The verdict slot. HD's api-gateway answers this behind wallet auth; until that auth lands in
   this build, the deterministic LOCAL half of HD's ticket check runs (sl_sanity: present, correct
   side, beyond the noise floor) and the CTA hands the intent to HD's own face. One function, so
   the real dev-api.hyperdiscipline.xyz call replaces it without touching the UI. */
function hdCheck(s) {
  const px = currentPx();
  const sl = Number(s.slIn && s.slIn.value);
  if (!px) return { tone: 'warn', text: 'Waiting for the market\u2026' };
  if (Number.isFinite(sl) && sl > 0) {
    const wrongSide = s.side === 'buy' ? sl >= px : sl <= px;
    if (wrongSide) return { tone: 'block', text: 'Blocked by your rules: stop is on the wrong side.' };
    const dist = Math.abs(px - sl) / px;
    if (dist < 0.002) return { tone: 'block', text: 'Blocked by your rules: stop inside the noise floor.' };
    return { tone: 'allow', text: 'In line with your rules \u00b7 ' + (dist * 100).toFixed(1) + '% stop distance.' };
  }
  return { tone: 'warn', text: 'Rule warning: no stop set. HD requires one within 5 min of entry.' };
}

function currentPx() { return st.cur ? st.cur.mark : 0; }

function paintAll() {
  const px = st.kind === 'limit' ? Number(st.limIn && st.limIn.value) || currentPx() : currentPx();
  const pct = Math.max(0, Math.min(100, Number(st.sizeIn && st.sizeIn.value) || 0));
  const usd = st.maxUsd ? Math.round(st.maxUsd * (pct / 100)) : 0;
  const qty = px && usd ? usd / px : 0;
  st.limRow.classList.toggle('off', st.kind !== 'limit');
  st.calc.textContent = '';
  st.calc.appendChild(el('span', null, 'Order value ' + fmtUsd(usd)));
  st.calc.appendChild(el('span', 'hdtv-calc-sep', ' \u00b7 '));
  st.calc.appendChild(el('span', null, qty ? fmtSz(qty) + ' ' + st.coin : '\u2014'));
  st.calc.appendChild(el('span', 'hdtv-calc-sep', ' \u00b7 '));
  st.calc.appendChild(el('span', null, 'margin ' + fmtUsd(usd / Math.max(1, st.lev))));
  const v = hdCheck(st);
  st.verdictEl.textContent = v.text;
  st.verdictEl.className = 'hdtv-verdict-v is-' + v.tone;
  st.warn.classList.toggle('on', !(Number(st.slIn && st.slIn.value) > 0));
  st.cta.href = HD_APP + '?coin=' + encodeURIComponent(st.coin);
  st.cta.className = 'hdtv-cta is-' + st.side;
  st.cta.textContent = '';
  st.cta.appendChild(el('span', null, (st.side === 'buy' ? 'Buy ' : 'Sell ') + st.coin));
  st.cta.appendChild(el('span', 'hdtv-cta-sub', 'place on Hyperliquid \u00b7 via HyperDiscipline'));
}

/* --------------------------------------------------------------- book / trades */

function buildTape() {
  const box = el('div', 'hdtv-tape');
  const tabs = el('div', 'hdtv-ttabs');
  const mk = (id, label) => {
    const b = el('button', 'hdtv-ttab' + (st.tab === id ? ' on' : ''));
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', () => { st.tab = id; [...tabs.children].forEach((c) => c.classList.remove('on')); b.classList.add('on'); paintTape(); });
    return b;
  };
  tabs.appendChild(mk('book', 'Book'));
  tabs.appendChild(mk('trades', 'Trades'));
  box.appendChild(tabs);
  st.tapeBody = el('div', 'hdtv-tbody');
  box.appendChild(st.tapeBody);
  return box;
}
function paintTape() {
  const body = st.tapeBody;
  if (!body) return;
  body.textContent = '';
  if (st.tab === 'book') {
    const b = st.book;
    if (!b || !b.bids || !b.bids.length || !b.asks || !b.asks.length) {
      body.appendChild(el('div', 'hdtv-tempty', 'Waiting for the book\u2026'));
      return;
    }
    const grid = el('div', 'hdtv-book');
    grid.appendChild(el('div', 'hdtv-book-k', 'Price'));
    grid.appendChild(el('div', 'hdtv-book-k', 'Size'));
    grid.appendChild(el('div', 'hdtv-book-k', 'Total'));
    const mid = (Number(b.asks[0].px) + Number(b.bids[0].px)) / 2;
    for (const r of b.asks.slice(0, 9).reverse()) addBookRow(grid, r, 'is-ask', mid);
    grid.appendChild(el('div', 'hdtv-book-mid', fmtPx(mid)));
    for (const r of b.bids.slice(0, 9)) addBookRow(grid, r, 'is-bid', mid);
    body.appendChild(grid);
  } else {
    if (!st.trades.length) { body.appendChild(el('div', 'hdtv-tempty', 'Waiting for trades\u2026')); return; }
    const list = el('div', 'hdtv-trades');
    for (const t of st.trades.slice(0, 24)) {
      const row = el('div', 'hdtv-trade ' + (t.side === 'B' ? 'is-buy' : 'is-sell'));
      row.appendChild(el('span', 'hdtv-trade-px', fmtPx(Number(t.px))));
      row.appendChild(el('span', 'hdtv-trade-sz', fmtSz(Number(t.sz))));
      const tm = new Date(t.time);
      row.appendChild(el('span', 'hdtv-trade-tm', String(tm.getHours()).padStart(2, '0') + ':' + String(tm.getMinutes()).padStart(2, '0') + ':' + String(tm.getSeconds()).padStart(2, '0')));
      list.appendChild(row);
    }
    body.appendChild(list);
  }
}

function addBookRow(grid, r, cls, mid) {
  const px = Number(r.px), sz = Number(r.sz);
  const row = el('div', 'hdtv-book-row ' + cls);
  row.appendChild(el('span', 'hdtv-book-px', fmtPx(px)));
  row.appendChild(el('span', null, fmtSz(sz)));
  row.appendChild(el('span', 'hdtv-book-notional', fmtM(px * sz)));
  const depth = mid ? Math.min(1, Math.abs(px - mid) / (mid * 0.004)) : 0;
  row.style.setProperty('--depth', depth.toFixed(3));
  grid.appendChild(row);
}

/* ------------------------------------------------------------------ the coin picker */

function pickCoin() {
  const old = st.wrap.querySelector('.hdtv-sheet');
  if (old) { old.remove(); return; }
  const sheet = el('div', 'hdtv-sheet');
  const rows = [...st.universe].sort((a, b) => b.vol - a.vol).slice(0, 24);
  if (!rows.length) sheet.appendChild(el('div', 'hdtv-tempty', 'Universe still loading\u2026'));
  for (const u of rows) {
    const row = el('button', 'hdtv-sheet-row' + (u.name === st.coin ? ' on' : ''));
    row.type = 'button';
    row.appendChild(el('span', 'hdtv-sheet-name', u.name));
    row.appendChild(el('span', 'hdtv-sheet-px', fmtPx(u.mark)));
    row.addEventListener('click', () => {
      sheet.remove();
      if (u.name !== st.coin) {
        st.coin = u.name; st.maxLev = u.maxLeverage; st.lev = Math.min(st.lev, st.maxLev);
        st.levEl.textContent = st.lev + 'x';
        st.pick.firstChild.textContent = st.coin;
        st.book = null; st.trades = []; paintTape();
        resub(); paintAll();
      }
    });
    sheet.appendChild(row);
  }
  st.wrap.appendChild(sheet);
}
/* ------------------------------------------------------------------ live wiring */

async function boot() {
  try {
    st.universe = await loadUniverse();
    st.cur = st.universe.find((u) => u.name === st.coin) || null;
    if (st.cur) st.maxLev = st.cur.maxLeverage;
    /* slice-1 notional ceiling; the account slice replaces it with real free collateral */
    st.maxUsd = 100000;
    paintMarket();
    st.paint();
  } catch { st.markEl.textContent = 'HL offline'; }
  resub();
  st.timers.push(setInterval(refreshCtxs, 15000));
}

async function refreshCtxs() {
  try {
    const c = await loadCtx(st.coin);
    if (c) { st.cur = c; paintMarket(); st.paint(); }
  } catch { /* keep the last honest numbers */ }
}

function paintMarket() {
  const cur = st.universe.find((u) => u.name === st.coin) || st.cur;
  if (!cur) return;
  st.cur = cur;
  st.markEl.textContent = fmtPx(cur.mark);
  const chg = cur.prev ? ((cur.mark - cur.prev) / cur.prev) * 100 : 0;
  st.chgEl.textContent = (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%  24h';
  st.chgEl.className = 'hdtv-chg ' + (chg >= 0 ? 'is-up' : 'is-down');
}

function resub() {
  if (st.ws) { try { st.ws.close(); } catch { /* already dead */ } st.ws = null; }
  const ws = new WebSocket(HL_WS);
  st.ws = ws;
  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'l2Book', coin: st.coin } }));
    ws.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'trades', coin: st.coin } }));
  });
  ws.addEventListener('message', (e) => {
    if (!st) return;
    let m = null;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m.channel === 'l2Book' && m.data && m.data.coin === st.coin && Array.isArray(m.data.levels)) {
      /* levels arrives as [asks, bids] - whichever list opens above the other is the ask side. */
      const [l0, l1] = m.data.levels;
      const p0 = Number(l0[0]?.px) || 0, p1 = Number(l1[0]?.px) || 0;
      st.book = p0 > p1 ? { asks: l0, bids: l1 } : { asks: l1, bids: l0 };
      if (st.tab === 'book') paintTape();
    } else if (m.channel === 'trades' && Array.isArray(m.data)) {
      const mine = m.data.filter((t) => t.coin === st.coin);
      if (mine.length) {
        st.trades = mine.concat(st.trades).slice(0, 60);
        if (st.tab === 'trades') paintTape();
      }
    }
  });
  ws.addEventListener('close', () => { if (st && st.ws === ws) st.timers.push(setTimeout(resub, 3000)); });
}

export function closeTradeView() {
  if (!st) return;
  for (const t of st.timers) { clearTimeout(t); clearInterval(t); }
  if (st.ws) { try { st.ws.close(); } catch { /* already dead */ } }
  st = null;
}
