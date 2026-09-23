/* THE ORDER TICKET - HyperDiscipline's, ported.
 *
 * His ask: "just make the right side panel more like hyperdiscipline... we had a clean, visuals
 * pixel by pixel. The buttons, typography, the selector of the leverage. It had all of it. Like a
 * front end exchange."
 *
 * So the layout, the controls and the copy below are read out of HyperDiscipline's own
 * OrderTicket.jsx rather than remembered from a screenshot - which is the better reference,
 * because it carries the reasons as well as the numbers. The reasons are worth keeping, and each
 * of these was his call at the time:
 *
 *   LONG / SHORT AT THE TOP, segmented, the active side coloured and the other muted, with one
 *   hairline under both. Direction is the first decision and the loudest thing on the surface.
 *
 *   MARKET / LIMIT AS UNDERLINE TABS with a single sliding bar - "underline selector, not the
 *   filled segmented look".
 *
 *   THE LEVERAGE AND MARGIN CONTROLS ARE NEUTRAL - a flat fill and a hairline, label left and the
 *   affordance icon right. A tinted version of these "read as AI and clashed with the CTA": green
 *   and red are the only accents the ticket is allowed.
 *
 *   THE AMOUNT IS ONE WELL - the word Amount only while it is empty, MAX inside on the left, the
 *   number right-aligned with its unit, and a swap after a hairline. The number gets the whole
 *   field, because a six-figure size was being clipped by chips on both sides.
 *
 *   THE % SLIDER's cyan fill is translucent so the snap dots read through it even at 100%, and the
 *   knob is a small solid white dot with a dark ring so it sits ON the cyan rather than blending
 *   into it.
 *
 * WHAT IS DELIBERATELY NOT PORTED: HD's Pro order types (Scale, TWAP, Stop Limit, Stop Market).
 * The routing tier under this ticket sends market, limit and bracket triggers; a Pro menu whose
 * entries cannot be sent is a menu that lies. It goes in when the routing does.
 *
 * The rules that guard the money are unchanged from the previous ticket, and are neither HD's nor
 * ours to soften: one intent one client id, the button disabled until the exchange answers, a
 * failure never clears the form, and a stop on the wrong side of the entry is refused before it is
 * sent rather than after.
 */
import { fmtUsd, fmtSize, fmtPx, makeCloid } from './format.js';
import { lucide } from '../icons.js';
import { askConfirm } from '../ask.js';
import { pulse } from '../haptics.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* Hyperliquid refuses anything under ten dollars of notional. */
const MIN_NOTIONAL = 10;
/* HD's own leverage rungs. */
const LEV_STEPS = [1, 2, 3, 5, 10, 20, 25, 40];
const PCT_STOPS = [0, 25, 50, 75, 100];
/* The fee tiers the summary quotes - Hyperliquid's ordinary account. */
const TAKER_FEE = 0.00045;
const MAKER_FEE = 0.00015;

/** One decimal point, whatever gets typed: "10.5.5" -> "10.55". */
const decimalSan = (v) => {
  const s = String(v ?? '').replace(/[^0-9.]/g, '');
  const i = s.indexOf('.');
  return i < 0 ? s : s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '');
};

/**
 * @param {HTMLElement} host
 * @param {object} ctx  coin(), asset(), account(), broker(), canTrade(), mark(), chartPrice(),
 *                      status(text, kind), mode(), and optionally onDraft(draft) so the chart can
 *                      draw the levels being typed.
 */
export function createTicket(host, ctx) {
  const root = el('div', 'hdt');

  /* ---------------------------------------------------------------- state */
  let side = 'buy';
  let type = 'limit';
  let unit = 'usd';            // 'usd' | 'coin'
  let marginMode = 'cross';
  /* The unit the Gain and Loss fields are expressed in: dollars, or per cent OF THE MARGIN - which
     is return on equity, not a price move. HD's own toggle, and the distinction matters: 20% of a
     $500 margin at 3x is a 6.7% move in the price. */
  let tpSlMode = 'usd';
  let leverage = 3;
  let pct = 0;
  let sending = false;
  let lastSubmit = 0;

  /* ------------------------------------------------------------- builders */
  function makeRow(label, value, tip) {
    const r = el('div', 'hdt-row');
    const k = el('span', tip ? 'hdt-tip' : null, label);
    if (tip) k.title = tip;
    const v = el('span', null, value);
    r.append(k, v);
    return {
      el: r,
      set: (text, tone) => {
        v.textContent = text;
        r.classList.toggle('up', tone === 'up');
        r.classList.toggle('down', tone === 'down');
      },
    };
  }

  function makeCheck(label) {
    const b = el('button', 'hdt-check');
    b.type = 'button';
    const box = el('span', 'hdt-box');
    box.append(lucide('check', 11));
    b.append(box, el('span', null, label));
    let on = false;
    const api = {
      el: b,
      get checked() { return on; },
      set(v) { on = !!v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); },
      onChange: null,
    };
    b.addEventListener('click', () => { api.set(!on); api.onChange?.(on); });
    api.set(false);
    return api;
  }

  function makeCell(label, suffix) {
    const c = el('div', 'hdt-field hdt-cell');
    c.append(el('span', 'hdt-tag', label));
    const i = el('input');
    i.type = 'text'; i.inputMode = 'decimal'; i.placeholder = '0';
    i.setAttribute('aria-label', label);
    c.append(i);
    const suf = el('span', 'hdt-unit', suffix || '');
    if (suffix) c.append(suf);
    return { el: c, input: i, suffix: suf };
  }

  /* ---------------------------------------------------------- long / short */
  const sides = el('div', 'hdt-sides');
  const buyBtn = el('button', 'hdt-side buy on', 'Long');
  const sellBtn = el('button', 'hdt-side sell', 'Short');
  sides.append(buyBtn, sellBtn);

  /* ------------------------------------------------------------- cluster */
  const cluster = el('div', 'hdt-cluster');

  const types = el('div', 'hdt-types');
  const marketTab = el('button', 'hdt-type', 'Market');
  const limitTab = el('button', 'hdt-type on', 'Limit');
  const underline = el('span', 'hdt-underline');
  underline.setAttribute('aria-hidden', 'true');
  types.append(marketTab, limitTab, underline);

  const levRow = el('div', 'hdt-lev');
  const levBtn = el('button', 'hdt-levbtn');
  const levLabel = el('span', null, '3x');
  levBtn.append(levLabel, lucide('sliders', 13));
  levBtn.setAttribute('aria-label', 'Adjust leverage');
  const modeBtn = el('button', 'hdt-levbtn');
  const modeLabel = el('span', null, 'Cross');
  modeBtn.append(modeLabel, lucide('chevronDown', 13));
  modeBtn.setAttribute('aria-label', 'Margin mode');
  levRow.append(levBtn, modeBtn);

  const availRows = el('div', 'hdt-rows');
  const availRow = makeRow('Available to trade', '-');
  const posRow = makeRow('Current position', '0');
  availRows.append(availRow.el, posRow.el);

  cluster.append(types, levRow, availRows);

  /* ------------------------------------------------------------- the price */
  const pxField = el('label', 'hdt-field hdt-px');
  pxField.append(el('span', 'hdt-tag', 'Price'));
  const pxInput = el('input');
  pxInput.type = 'text'; pxInput.inputMode = 'decimal'; pxInput.placeholder = '0';
  pxInput.setAttribute('aria-label', 'Limit price');
  const midBtn = el('button', 'hdt-fieldbtn', 'Mid');
  midBtn.type = 'button';
  midBtn.title = 'Fill with the current mid';
  pxField.append(pxInput, midBtn);

  /* ------------------------------------------------------------ the amount */
  const szField = el('div', 'hdt-field hdt-amount');
  const szTag = el('span', 'hdt-tag', 'Amount');
  const maxBtn = el('button', 'hdt-max', 'MAX');
  maxBtn.type = 'button';
  maxBtn.setAttribute('aria-label', 'Max amount');
  const szInput = el('input');
  szInput.type = 'text'; szInput.inputMode = 'decimal'; szInput.placeholder = '0.00';
  szInput.setAttribute('aria-label', 'Order size');
  const unitLabel = el('span', 'hdt-unit', 'USDC');
  const swapBtn = el('button', 'hdt-fieldbtn');
  swapBtn.type = 'button';
  swapBtn.title = 'Switch USDC / coin';
  swapBtn.setAttribute('aria-label', 'Switch amount unit');
  swapBtn.append(lucide('swap', 13));
  szField.append(szTag, maxBtn, szInput, unitLabel, swapBtn);

  /* ------------------------------------------------------------- the slider */
  const pctWrap = el('div', 'hdt-pct');
  const track = el('div', 'hdt-track');
  track.setAttribute('role', 'slider');
  track.setAttribute('aria-label', 'Size as percent of buying power');
  track.tabIndex = 0;
  const rail = el('div', 'hdt-rail');
  const fill = el('div', 'hdt-fill');
  const dots = el('div', 'hdt-dots');
  const dotEls = PCT_STOPS.map(() => el('span', 'hdt-dot'));
  dots.append(...dotEls);
  const knob = el('div', 'hdt-knob');
  track.append(rail, fill, dots, knob);
  const pctBox = el('div', 'hdt-pctbox');
  const pctInput = el('input');
  pctInput.type = 'text'; pctInput.inputMode = 'numeric'; pctInput.value = '0';
  pctInput.setAttribute('aria-label', 'Percent of buying power');
  pctBox.append(pctInput, el('span', null, '%'));
  pctWrap.append(track, pctBox);

  /* --------------------------------------------------------------- flags */
  const flags = el('div', 'hdt-flags');
  const reduceChk = makeCheck('Reduce only');
  const tpslChk = makeCheck('Take profit / stop loss');
  flags.append(reduceChk.el, tpslChk.el);

  /* ---------------------------------------------------------------- TP/SL */
  const tpsl = el('div', 'hdt-tpsl');
  tpsl.hidden = true;
  const tpslHead = el('div', 'hdt-tpsl-head');
  tpslHead.append(el('span', 'hdt-tpsl-title', 'Take profit / stop loss'));
  const unitToggle = el('button', 'hdt-tpsl-unit');
  unitToggle.type = 'button';
  const unitText = el('span', null, '$');
  unitToggle.append(unitText, lucide('swap', 12));
  unitToggle.title = 'Switch $ / %';
  tpslHead.append(unitToggle);
  const tpGrid = el('div', 'hdt-tpsl-grid');
  const tpCell = makeCell('TP price');
  const tpGain = makeCell('Gain', '$');
  const slCell = makeCell('SL price');
  const slLoss = makeCell('Loss', '$');
  tpGrid.append(tpCell.el, tpGain.el, slCell.el, slLoss.el);
  const rrRow = el('div', 'hdt-rr');
  rrRow.hidden = true;
  const rrVal = el('span', 'hdt-rrval');
  rrRow.append(el('span', null, 'Risk : Reward'), rrVal);
  tpsl.append(tpslHead, tpGrid, rrRow);

  /* --------------------------------------------------------------- commit */
  const submit = el('button', 'hdt-submit', 'Enter a size');
  const summary = el('div', 'hdt-summary');
  const liqRow = makeRow('Liquidation price', 'N/A', 'The price at which this position would be closed by the exchange.');
  const valRow = makeRow('Order value', 'N/A');
  const marRow = makeRow('Margin required', 'N/A');
  const slipRow = makeRow('Slippage', 'Est: 0.00% / Max: 5.00%', 'How far a market order is allowed to cross the book.');
  const feeRow = makeRow('Fees', '0.0450% / 0.0150%', 'Taker and maker, at Hyperliquid’s ordinary tier.');
  summary.append(liqRow.el, valRow.el, marRow.el, slipRow.el, feeRow.el);

  const legal = el('div', 'hdt-legal');

  root.append(sides, cluster, pxField, szField, pctWrap, flags, tpsl, submit, summary, legal);

  /* The account card under the ticket - HD keeps equity and its parts in their own panel. */
  const card = el('div', 'hdt-card');
  const equity = el('div', 'hdt-equity');
  equity.append(el('span', null, 'Total equity'), el('span', null, '-'));
  const note = el('div', 'hdt-note');
  const cardRows = el('div', 'hdt-rows');
  const pnlRow = makeRow('Unrealized PnL', '-');
  const usedRow = makeRow('Margin used', '-');
  const levAccRow = makeRow('Account leverage', '-');
  const wdRow = makeRow('Withdrawable', '-');
  cardRows.append(pnlRow.el, usedRow.el, levAccRow.el, wdRow.el);
  card.append(equity, note, cardRows);

  host.append(root, card);

  /* ------------------------------------------------------------- helpers */
  const num = (v) => {
    const n = Number(decimalSan(v));
    return Number.isFinite(n) ? n : NaN;
  };

  /** The price this order would go on at: the typed limit, or the live mark. */
  function workingPrice() {
    if (type === 'limit') {
      const p = num(pxInput.value);
      if (Number.isFinite(p) && p > 0) return p;
    }
    const m = ctx.mark();
    if (Number.isFinite(m) && m > 0) return m;
    const c = ctx.chartPrice();
    return Number.isFinite(c) && c > 0 ? c : NaN;
  }

  /** Notional in dollars, from whichever unit is being typed in. */
  function notional() {
    const v = num(szInput.value);
    if (!Number.isFinite(v) || v <= 0) return 0;
    if (unit === 'usd') return v;
    const px = workingPrice();
    return Number.isFinite(px) ? v * px : 0;
  }

  const freeCollateral = () => Number(ctx.account()?.withdrawable) || 0;
  const buyingPower = () => freeCollateral() * leverage;
  const positionIn = () => (ctx.account()?.positions || []).find((p) => p.coin === ctx.coin()) || null;

  /* HD's own estimate: the price at which the loss has eaten the margin down to the maintenance
     floor, where maintenance is half the initial margin at the asset's maximum leverage. */
  function estLiq(entry) {
    const maxLev = ctx.asset()?.maxLeverage || 20;
    const mmf = 1 / (2 * Math.max(1, maxLev));
    if (!Number.isFinite(entry) || entry <= 0) return null;
    const px = side === 'buy'
      ? entry * (1 - 1 / leverage + mmf)
      : entry * (1 + 1 / leverage - mmf);
    return px > 0 ? px : null;
  }

  /* --------------------------------------------------------------- wiring */
  buyBtn.addEventListener('click', () => setSide('buy'));
  sellBtn.addEventListener('click', () => setSide('sell'));
  marketTab.addEventListener('click', () => setType('market'));
  limitTab.addEventListener('click', () => setType('limit'));

  levBtn.addEventListener('click', () => void openLeverage());
  modeBtn.addEventListener('click', () => void openMarginMode());

  midBtn.addEventListener('click', () => {
    const m = ctx.mark() || ctx.chartPrice();
    if (Number.isFinite(m) && m > 0) {
      pxInput.value = String(fmtPx(m, ctx.asset()?.szDecimals ?? 2)).replace(/,/g, '');
      render();
    }
  });

  maxBtn.addEventListener('click', () => setPct(100));

  swapBtn.addEventListener('click', () => {
    /* Convert the value rather than reinterpreting it - a "50" that meant dollars must not
       silently become fifty bitcoin because a button was pressed. */
    const px = workingPrice();
    const v = num(szInput.value);
    if (Number.isFinite(v) && v > 0 && Number.isFinite(px) && px > 0) {
      szInput.value = unit === 'usd'
        ? String(Number((v / px).toFixed(8)))
        : String(Math.round(v * px * 100) / 100);
    }
    unit = unit === 'usd' ? 'coin' : 'usd';
    render();
  });

  for (const input of [pxInput, szInput, tpCell.input, slCell.input]) {
    input.addEventListener('input', () => {
      input.value = decimalSan(input.value);
      if (input === szInput) { pct = 0; pctInput.value = '0'; }
      render();
    });
  }

  tpGain.input.addEventListener('input', () => { tpGain.input.value = decimalSan(tpGain.input.value); fromGain(); });
  slLoss.input.addEventListener('input', () => { slLoss.input.value = decimalSan(slLoss.input.value); fromLoss(); });

  unitToggle.addEventListener('click', () => {
    tpSlMode = tpSlMode === 'usd' ? 'pct' : 'usd';
    render();
  });

  reduceChk.onChange = (on) => { if (on) tpslChk.set(false); syncTpSl(); render(); };
  tpslChk.onChange = (on) => { if (on) reduceChk.set(false); syncTpSl(); render(); };

  pctInput.addEventListener('input', () => {
    const v = Math.max(0, Math.min(100, Math.round(Number(pctInput.value.replace(/[^0-9]/g, '')) || 0)));
    setPct(v, { keepBox: true });
  });

  /* The slider. Pointer capture, so a drag survives the pointer leaving the track. */
  track.addEventListener('pointerdown', (e) => {
    if (!buyingPower()) return;
    track.setPointerCapture(e.pointerId);
    const move = (ev) => setPct(pctFromX(ev.clientX));
    setPct(pctFromX(e.clientX));
    const up = () => {
      track.removeEventListener('pointermove', move);
      track.removeEventListener('pointerup', up);
      track.removeEventListener('pointercancel', up);
    };
    track.addEventListener('pointermove', move);
    track.addEventListener('pointerup', up);
    track.addEventListener('pointercancel', up);
  });
  track.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { setPct(pct - step); e.preventDefault(); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { setPct(pct + step); e.preventDefault(); }
    if (e.key === 'Home') { setPct(0); e.preventDefault(); }
    if (e.key === 'End') { setPct(100); e.preventDefault(); }
  });

  /* The press that fires an order pulses (21z.4) - a button cannot carry the label-switch tick
     (button[for] is inert, and a disabled button must not tap anyway), so this is the Android
     receipt; an iPhone stays silent here, exactly like every other button in the app. */
  submit.addEventListener('click', () => { pulse(18); void send(); });

  function pctFromX(clientX) {
    const r = track.getBoundingClientRect();
    return Math.round(((clientX - r.left) / Math.max(1, r.width)) * 100);
  }

  function setPct(next, { keepBox = false } = {}) {
    pct = Math.max(0, Math.min(100, Math.round(next)));
    const px = workingPrice();
    /* Reduce-only means the ceiling is the POSITION, not the balance: 100% of a close is the
       whole position and nothing to do with how much margin is free. */
    if (reduceChk.checked) {
      const pos = positionIn();
      const sz = Math.abs(Number(pos?.szi) || 0) * (pct / 100);
      szInput.value = unit === 'coin'
        ? String(Number(sz.toFixed(8)))
        : String(Math.round(sz * (px || 0) * 100) / 100);
    } else {
      const usd = buyingPower() * (pct / 100);
      szInput.value = unit === 'usd'
        ? String(Math.floor(usd * 100) / 100)
        : String(Number((usd / (px || 1)).toFixed(8)));
    }
    if (!keepBox) pctInput.value = String(pct);
    render();
  }

  function setSide(next) {
    side = next;
    buyBtn.classList.toggle('on', side === 'buy');
    sellBtn.classList.toggle('on', side === 'sell');
    /* Flipping side CLEARS the brackets: a long's take profit sits above the entry and means
       nothing on a short, and a stale level left on the chart is worse than none at all. */
    tpCell.input.value = '';
    slCell.input.value = '';
    tpGain.input.value = '';
    slLoss.input.value = '';
    render();
  }

  function setType(next) {
    type = next;
    marketTab.classList.toggle('on', type === 'market');
    limitTab.classList.toggle('on', type === 'limit');
    pxField.hidden = type === 'market';
    moveUnderline();
    render();
  }

  function moveUnderline() {
    const active = type === 'market' ? marketTab : limitTab;
    underline.style.width = `${active.offsetWidth}px`;
    underline.style.transform = `translateX(${active.offsetLeft}px)`;
  }

  function syncTpSl() {
    tpsl.hidden = !tpslChk.checked;
    if (tpsl.hidden) {
      tpCell.input.value = ''; slCell.input.value = '';
      tpGain.input.value = ''; slLoss.input.value = '';
    }
  }

  /* GAIN AND LOSS ARE MONEY, not a price move - HD's arithmetic, kept exactly.
   *
   * A take profit at price T on a notional of `size` entered at `ent` gains size*(T-ent)/ent
   * dollars, and the per-cent form of that is a share OF THE MARGIN, which is return on equity.
   * The two directions are the same equation solved for the other side, so typing into either
   * field writes the other and neither can disagree with the price.
   *
   * This is the part he asked not to have reinvented, and the first pass had been: it treated the
   * per cent as a price move divided by the leverage, which is a different number entirely. */
  const marginOf = () => {
    const usd = notional();
    return usd > 0 ? usd / leverage : 0;
  };
  const toUnit = (usd) => (tpSlMode === 'pct' ? (marginOf() ? (usd / marginOf()) * 100 : 0) : usd);
  const fromUnit = (v) => (tpSlMode === 'pct' ? (v / 100) * marginOf() : v);

  function gainOf(tp) {
    const t = Number(tp);
    const size = notional();
    const ent = workingPrice();
    if (!size || !ent || !t) return '';
    const g = side === 'buy' ? (size * (t - ent)) / ent : (size * (ent - t)) / ent;
    return g > 0 ? toUnit(g).toFixed(tpSlMode === 'pct' ? 1 : 2) : '';
  }

  function lossOf(sl) {
    const v = Number(sl);
    const size = notional();
    const ent = workingPrice();
    if (!size || !ent || !v) return '';
    const l = side === 'buy' ? (size * (ent - v)) / ent : (size * (v - ent)) / ent;
    return l > 0 ? toUnit(l).toFixed(tpSlMode === 'pct' ? 1 : 2) : '';
  }

  function fromGain() {
    const v = num(tpGain.input.value);
    const size = notional();
    const ent = workingPrice();
    if (!size || !ent || !v) { render(); return; }
    const usd = fromUnit(v);
    const tp = side === 'buy' ? ent * (1 + usd / size) : ent * (1 - usd / size);
    tpCell.input.value = tp > 0 ? String(Number(tp.toFixed(6))) : '';
    render();
  }

  function fromLoss() {
    const v = num(slLoss.input.value);
    const size = notional();
    const ent = workingPrice();
    if (!size || !ent || !v) { render(); return; }
    const usd = fromUnit(v);
    const sl = side === 'buy' ? ent * (1 - usd / size) : ent * (1 + usd / size);
    slCell.input.value = sl > 0 ? String(Number(sl.toFixed(6))) : '';
    render();
  }

  /* ------------------------------------------------------------- the modals
   * One small chooser, used by leverage and by margin mode. It is the shape HD's margin-mode
   * modal is: the choice is consequential, so it is an explicit pick that spells out what it
   * does - never a silent toggle - and it only applies on confirm. */

  function pickOne(title, options, current) {
    return new Promise((resolve) => {
      const back = el('div', 'hdt-modal-back');
      const box = el('div', 'hdt-modal');
      box.append(el('h3', null, title));
      let choice = current;
      const btns = options.map((o) => {
        const b = el('button', `hdt-opt${o.value === current ? ' on' : ''}`);
        b.type = 'button';
        const head = el('div', 'hdt-opthead');
        const mark = el('span', 'hdt-optmark');
        mark.append(lucide('check', 12));
        head.append(mark, el('span', 'hdt-optlabel', o.label));
        b.append(head);
        if (o.note) b.append(el('p', 'hdt-optnote', o.note));
        b.addEventListener('click', () => {
          choice = o.value;
          for (const other of btns) other.classList.toggle('on', other === b);
        });
        return b;
      });
      box.append(...btns);
      const confirm = el('button', 'hdt-confirm', 'Confirm');
      confirm.type = 'button';
      const close = () => { back.remove(); document.removeEventListener('keydown', onKey); };
      const onKey = (e) => { if (e.key === 'Escape') { close(); resolve(null); } };
      confirm.addEventListener('click', () => { close(); resolve(choice); });
      box.append(confirm);
      back.addEventListener('click', (e) => { if (e.target === back) { close(); resolve(null); } });
      document.addEventListener('keydown', onKey);
      back.append(box);
      (host.closest('.tradepanel') || document.body).appendChild(back);
    });
  }

  async function openLeverage() {
    const maxLev = ctx.asset()?.maxLeverage || 20;
    const steps = LEV_STEPS.filter((n) => n <= maxLev);
    if (steps[steps.length - 1] !== maxLev) steps.push(maxLev);
    const picked = await pickOne(
      `${ctx.coin() || ''} leverage`,
      steps.map((n) => ({ label: `${n}x`, value: n })),
      leverage,
    );
    if (picked == null) return;
    leverage = picked;
    levLabel.textContent = `${leverage}x`;
    commitLeverage();
  }

  async function openMarginMode() {
    if (ctx.asset()?.onlyIsolated) { ctx.status('This market is isolated-margin only.', 'warn'); return; }
    const picked = await pickOne(
      `${ctx.coin() || ''} margin mode`,
      [
        { label: 'Cross', value: 'cross', note: 'Every cross position shares the same collateral. A loss in one can liquidate another.' },
        { label: 'Isolated', value: 'isolated', note: 'Only the margin assigned to this position is at risk. It liquidates on its own.' },
      ],
      marginMode,
    );
    if (picked == null) return;
    marginMode = picked;
    modeLabel.textContent = marginMode === 'cross' ? 'Cross' : 'Isolated';
    commitLeverage();
  }

  /* Leverage is exchange state, not form state: it applies to the whole position in that coin, so
     it is sent when it changes rather than riding along with the order. Debounced, because a
     stepper held down would otherwise be one signed action per press. */
  let levTimer = null;
  function commitLeverage() {
    render();
    if (!ctx.canTrade()) return;
    clearTimeout(levTimer);
    levTimer = setTimeout(async () => {
      try {
        await ctx.broker().setLeverage({ coin: ctx.coin(), leverage, isCross: marginMode === 'cross' });
        ctx.status(`Leverage ${leverage}x ${marginMode}`, 'ok');
      } catch (err) {
        ctx.status(err?.message || 'Could not set leverage', 'error');
      }
    }, 450);
  }

  /* ---------------------------------------------------------------- render */
  function render() {
    const coin = ctx.coin() || '';
    const dp = ctx.asset()?.szDecimals ?? 2;
    const acct = ctx.account();
    const px = workingPrice();
    const usd = notional();
    const coinSize = Number.isFinite(px) && px > 0 ? usd / px : 0;

    unitLabel.textContent = unit === 'usd' ? 'USDC' : (coin || 'COIN');
    szTag.hidden = !!szInput.value;
    maxBtn.disabled = !buyingPower();
    pctWrap.classList.toggle('is-off', !buyingPower());

    fill.style.width = `${pct}%`;
    knob.style.left = `${pct}%`;
    dotEls.forEach((d, i) => d.classList.toggle('lit', pct >= PCT_STOPS[i]));

    availRow.set(acct?.ready ? fmtUsd(acct.withdrawable) : '-');
    const pos = positionIn();
    posRow.set(
      pos ? `${fmtSize(Math.abs(pos.szi), dp)} ${coin}` : `0 ${coin}`,
      pos ? (pos.szi > 0 ? 'up' : 'down') : null,
    );

    const margin = usd > 0 ? usd / leverage : 0;
    valRow.set(usd > 0 ? `${fmtUsd(usd)}${coinSize > 0 ? ` · ${fmtSize(coinSize, dp)} ${coin}` : ''}` : 'N/A');
    marRow.set(margin > 0 ? fmtUsd(margin) : 'N/A');
    const liq = usd > 0 ? estLiq(px) : null;
    liqRow.set(liq ? fmtPx(liq, dp) : 'N/A');
    slipRow.set(type === 'market' ? 'Est: 0.00% / Max: 5.00%' : 'Limit — no slippage');
    const feeRate = type === 'market' ? TAKER_FEE : MAKER_FEE;
    feeRow.set(usd > 0 ? `${fmtUsd(usd * feeRate)} · ${(feeRate * 100).toFixed(4)}%` : '0.0450% / 0.0150%');

    /* The button says what it will do, always. "Submit" is how people fire the wrong side. */
    const verb = side === 'buy' ? 'Buy' : 'Sell';
    const sizeText = unit === 'coin' && num(szInput.value) > 0
      ? `${fmtSize(num(szInput.value), dp)} ${coin}`
      : usd > 0 ? fmtUsd(usd) : '';
    const why = blockingReason(usd, px);
    submit.classList.toggle('sell', side === 'sell');
    submit.disabled = sending || !!why;
    submit.title = why || '';
    submit.textContent = sending ? 'Sending...'
      : !usd ? 'Enter a size'
        : `${verb} ${sizeText}${coin && unit === 'usd' ? ` ${coin}` : ''}`;

    const paper = ctx.mode?.() === 'paper';
    legal.textContent = paper
      ? 'Practice orders. Nothing is routed to an exchange and no funds are involved.'
      : 'By submitting this trade you agree to the terms, and attest that you are not trading from a restricted territory.';

    const eqVal = equity.lastElementChild;
    eqVal.textContent = acct?.ready ? fmtUsd(acct.equity) : '-';
    const unreal = (acct?.positions || []).reduce((a, p) => a + (Number(p.unrealizedPnl) || 0), 0);
    pnlRow.set(acct?.ready ? fmtUsd(unreal, { sign: true }) : '-', unreal > 0 ? 'up' : unreal < 0 ? 'down' : null);
    usedRow.set(acct?.ready ? fmtUsd(acct.marginUsed) : '-');
    const accLev = acct?.equity > 0 ? acct.marginUsed / acct.equity : 0;
    levAccRow.set(acct?.ready ? `${accLev.toFixed(2)}x` : '-');
    wdRow.set(acct?.ready ? fmtUsd(acct.withdrawable) : '-');
    note.hidden = !paper;
    note.textContent = 'Practice account - the balance lives in this browser.';

    /* THE BRACKET BLOCK. The derived half of each pair is written from the price, unless it is the
       field being typed into - overwriting under the cursor is how a form fights its user. */
    const suf = tpSlMode === 'pct' ? '%' : '$';
    unitText.textContent = suf;
    tpGain.suffix.textContent = suf;
    slLoss.suffix.textContent = suf;
    if (document.activeElement !== tpGain.input) tpGain.input.value = gainOf(tpCell.input.value);
    if (document.activeElement !== slLoss.input) slLoss.input.value = lossOf(slCell.input.value);

    /* RISK : REWARD - HD's line, and its reasoning: the single biggest discipline tell, shown the
       moment both levels exist. Green at 1:2 or better, gold below, red when the target is smaller
       than what is being risked for it. */
    const tpN = num(tpCell.input.value);
    const slN = num(slCell.input.value);
    const reward = px > 0 && tpN > 0 ? Math.abs(tpN - px) : 0;
    const risk = px > 0 && slN > 0 ? Math.abs(px - slN) : 0;
    const rr = risk > 0 && reward > 0 ? reward / risk : null;
    rrRow.hidden = rr == null || tpsl.hidden;
    if (rr != null) {
      const note = rr < 1 ? ' · risking more than your target' : rr >= 3 ? ' · disciplined' : '';
      rrVal.textContent = `1 : ${rr.toFixed(rr < 10 ? 1 : 0)}${note}`;
      rrVal.className = `hdt-rrval ${rr >= 2 ? 'good' : rr >= 1 ? 'warn' : 'bad'}`;
    }

    /* Anything typed that the chart can draw, it should be drawing. */
    ctx.onDraft?.(api.draft());
  }

  /** Why the button is off, in words, or null when it is on. */
  function blockingReason(usd, px) {
    if (!ctx.coin()) return 'This instrument is not listed on Hyperliquid';
    if (!ctx.canTrade()) return 'Enable trading first';
    if (!ctx.account()?.ready) return 'Waiting for the account';
    if (type === 'limit' && !(Number.isFinite(px) && px > 0)) return 'Enter a limit price';
    if (!(usd > 0)) return 'Enter a size';
    if (usd < MIN_NOTIONAL) return `Hyperliquid needs at least ${fmtUsd(MIN_NOTIONAL)} of notional`;
    if (!reduceChk.checked && usd > buyingPower() * 1.001) return 'That is more than this account can margin';
    if (reduceChk.checked) {
      const pos = positionIn();
      if (!pos) return 'Reduce only, but there is no position in this market';
      const wrongWay = (side === 'buy' && pos.szi > 0) || (side === 'sell' && pos.szi < 0);
      if (wrongWay) return `Reduce only: a ${pos.szi > 0 ? 'long' : 'short'} is closed by ${pos.szi > 0 ? 'selling' : 'buying'}`;
    }
    if (tpslChk.checked) {
      const tp = num(tpCell.input.value);
      const sl = num(slCell.input.value);
      const ref = Number.isFinite(px) ? px : NaN;
      if (tpCell.input.value && !(tp > 0)) return 'That take profit is not a price';
      if (slCell.input.value && !(sl > 0)) return 'That stop loss is not a price';
      if (Number.isFinite(ref)) {
        if (tp > 0 && ((side === 'buy' && tp <= ref) || (side === 'sell' && tp >= ref))) {
          return `A ${side === 'buy' ? 'long' : 'short'} takes profit ${side === 'buy' ? 'above' : 'below'} the entry`;
        }
        if (sl > 0 && ((side === 'buy' && sl >= ref) || (side === 'sell' && sl <= ref))) {
          return `A ${side === 'buy' ? 'long' : 'short'} stops out ${side === 'buy' ? 'below' : 'above'} the entry`;
        }
      }
    }
    return null;
  }

  /* ------------------------------------------------------------------ send */
  async function send() {
    if (sending) return;
    if (Date.now() - lastSubmit < 250) return;   // a second press inside a quarter second is a double-click
    lastSubmit = Date.now();

    const coin = ctx.coin();
    if (!coin || !ctx.canTrade()) return;

    /* The book fills at the price the CHART is showing, so make sure it has that price before the
       order rather than a moment after: this form reads the chart directly and can arm before the
       broker's own copy has arrived. */
    ctx.syncPrice?.();

    const usd = notional();
    const px = workingPrice();
    const dp = ctx.asset()?.szDecimals ?? 2;
    const isBuy = side === 'buy';
    const reduceOnly = reduceChk.checked;

    /* A market order is the one shape with no price on it, so it is the one shape where a fat
       finger has nothing to catch it. Big means most of what the account could do, not a number
       we invented. */
    if (type === 'market' && !reduceOnly && usd > Math.max(1000, buyingPower() * 0.5)) {
      const ok = await askConfirm(
        'Market order',
        `${isBuy ? 'Buy' : 'Sell'} ${fmtUsd(usd)} of ${coin} at market, crossing the book now.`,
        isBuy ? 'Buy' : 'Sell',
        !isBuy,
      );
      if (!ok) return;
    }

    const cloid = makeCloid();
    sending = true;
    render();
    ctx.status(`${isBuy ? 'Buying' : 'Selling'} ${fmtUsd(usd)} of ${coin}...`, 'pending');

    const tp = tpslChk.checked && num(tpCell.input.value) > 0 ? num(tpCell.input.value) : null;
    const sl = tpslChk.checked && num(slCell.input.value) > 0 ? num(slCell.input.value) : null;
    const sizeArg = unit === 'coin' ? { size: num(szInput.value) } : { sizeUsd: usd };

    try {
      const broker = ctx.broker();
      const res = type === 'market'
        ? await broker.placeMarket({ coin, isBuy, reduceOnly, tpPx: tp, slPx: sl, cloid, ...sizeArg })
        : await broker.placeLimit({ coin, isBuy, limitPx: px, reduceOnly, tif: 'Gtc', tpPx: tp, slPx: sl, cloid, ...sizeArg });
      reportResult(res, { isBuy, coin, dp });
    } catch (err) {
      /* An OrderSubmitError carries the cloid precisely so this message can be honest about the
         one case that matters: we do not know whether it landed. */
      if (err?.name === 'OrderSubmitError') {
        ctx.status(`No answer from Hyperliquid. The order may or may not have been accepted - check positions before re-sending. (id ${String(err.cloid || cloid).slice(0, 10)})`, 'error');
      } else {
        ctx.status(err?.message || 'Order failed', 'error');
      }
    } finally {
      sending = false;
      render();
    }
  }

  /* Hyperliquid answers with a per-order status array; a rejection is a 200 with an `error` in
     it, so reading only the HTTP code would report every rejected order as a success. */
  function reportResult(res, { isBuy, coin, dp }) {
    const statuses = res?.response?.data?.statuses || [];
    const bad = statuses.find((s) => s?.error);
    if (bad) { ctx.status(bad.error, 'error'); return; }
    const filled = statuses.find((s) => s?.filled)?.filled;
    if (filled) {
      /* The FILL is announced by the account watcher, which sees every fill however it happened -
         this one, a resting limit the tape reached, a stop that triggered while nobody was
         looking. Saying it here as well would put the same sentence on screen twice. */
      ctx.status('', 'clear');
      clearSize();
      return;
    }
    if (statuses.find((s) => s?.resting)) {
      ctx.status(`Order resting at ${fmtPx(workingPrice(), dp)}`, 'ok');
      clearSize();
      return;
    }
    ctx.status('Order sent', 'ok');
  }

  function clearSize() {
    szInput.value = '';
    pct = 0;
    pctInput.value = '0';
    render();
  }

  /* ------------------------------------------------------------------ api */

  /** Called when the coin, the account or the meta changes underneath the form. */
  async function sync() {
    const coin = ctx.coin();
    if (coin) {
      const pos = positionIn();
      if (pos?.leverage) {
        leverage = pos.leverage.value;
        marginMode = pos.leverage.type === 'isolated' ? 'isolated' : 'cross';
      }
      try {
        const a = await ctx.broker().assetInfo(coin);
        if (a.onlyIsolated) marginMode = 'isolated';
        if (leverage > a.maxLeverage) leverage = a.maxLeverage;
      } catch { /* the panel already says the market is not tradable */ }
      levLabel.textContent = `${leverage}x`;
      modeLabel.textContent = marginMode === 'cross' ? 'Cross' : 'Isolated';
    }
    moveUnderline();
    render();
  }

  /**
   * Put a price into the ticket. The chart's click-to-price and its draggable order lines land
   * here, which is what makes the chart and the form one surface rather than two.
   */
  function setPrice(px, what = 'limit') {
    const dp = ctx.asset()?.szDecimals ?? 2;
    if (!Number.isFinite(px) || px <= 0) return;
    const text = String(fmtPx(px, dp)).replace(/,/g, '');
    if (what === 'tp') { tpslChk.set(true); syncTpSl(); tpCell.input.value = text; }
    else if (what === 'sl') { tpslChk.set(true); syncTpSl(); slCell.input.value = text; }
    else { setType('limit'); pxInput.value = text; }
    render();
  }

  const api = {
    root,
    sync,
    render,
    setPrice,
    setSide,
    /** What the chart should be drawing for the order being typed. */
    draft: () => ({
      side,
      type,
      limitPx: type === 'limit' ? num(pxInput.value) : NaN,
      tpPx: tpslChk.checked ? num(tpCell.input.value) : NaN,
      slPx: tpslChk.checked ? num(slCell.input.value) : NaN,
      reduceOnly: reduceChk.checked,
    }),
    destroy() {
      clearTimeout(levTimer);
      root.remove();
      card.remove();
    },
  };

  setType('limit');
  requestAnimationFrame(moveUnderline);
  render();

  return api;
}
