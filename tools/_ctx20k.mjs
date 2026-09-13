/* 20k: the trade view's data rides this build's own same-origin HL endpoints (tickers + hl/ctx),
   because a browser cannot POST cross-origin to HL's /info - the reason HD built hl-proxy. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const P = dir + '../web/lib/trade-view.js';
let t = readFileSync(P, 'utf8').replace(/\r\n/g, '\n');
const once = (s, tag) => { const n = t.split(s).length - 1; if (n !== 1) throw new Error(`${tag} x${n}: ${s.slice(0, 70)}`); };

const START = '/* The universe + per-asset context, aligned by index: universe[i] <-> ctxs[i]. */';
const END = '/* ------------------------------------------------------------------ the view */';
once(START, 'start');
once(END, 'end');
const cut = t.indexOf(START);
const cutEnd = t.indexOf(END);
const NEW = `/* The universe comes from this build's OWN backend, same-origin: /api/tickers prices the whole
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

`;
t = t.slice(0, cut) + NEW + t.slice(cutEnd);

/* refreshCtxs: the per-coin ctx now, not a full universe reload. */
const OLD_REFRESH = `async function refreshCtxs() {
  try {
    st.universe = await loadUniverse();
    paintMarket();
    st.paint();
  } catch { /* keep the last honest numbers */ }
}`;
once(OLD_REFRESH, 'refresh');
t = t.replace(OLD_REFRESH, `async function refreshCtxs() {
  try {
    const c = await loadCtx(st.coin);
    if (c) { st.cur = c; paintMarket(); st.paint(); }
  } catch { /* keep the last honest numbers */ }
}`);
writeFileSync(P, t);
console.log('same-origin data wired');
