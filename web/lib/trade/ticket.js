/* THE ORDER TICKET.
 *
 * Buy or sell, market or limit, a size, and one button that commits. Everything else on this
 * surface is in service of the three questions a person actually asks before pressing it: what
 * will this cost me in margin, what am I risking, and what do I already have on.
 *
 * Decisions worth stating, because each of them is a place a trading form usually goes wrong:
 *
 *   THE BUTTON SAYS WHAT IT WILL DO. "Buy 0.05 BTC" and never "Submit". A committing button
 *   whose label does not contain the action is how people fire the wrong side.
 *
 *   SIZE IS IN WHICHEVER UNIT YOU THINK IN, and the other one is shown underneath rather than
 *   hidden behind the toggle. Nobody should have to press a control to find out what they are
 *   about to spend.
 *
 *   ONE INTENT, ONE ID. The client order id is minted when the button is pressed and the button
 *   is disabled until the exchange answers. A double-click cannot become two positions, and a
 *   send whose reply never arrives is reported as unknown - with the id to look it up by - rather
 *   than quietly retried into a doubled position.
 *
 *   THE FORM IS NEVER CLEARED BY A FAILURE. A rejected order leaves everything typed exactly
 *   where it was, because the next thing that happens is a correction, not a re-entry.
 */
import { fmtUsd, fmtSize, fmtPx, makeCloid } from './format.js';
import { askConfirm } from '../ask.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* Hyperliquid refuses anything under ten dollars of notional. Saying so before the send is the
   difference between a form that teaches and one that just goes red. */
const MIN_NOTIONAL = 10;

/**
 * @param {HTMLElement} host      where to mount
 * @param {object} ctx
 *   coin()          the Hyperliquid coin the panel is pointed at
 *   asset()         { szDecimals, maxLeverage, onlyIsolated } or null until meta lands
 *   account()       the live account state object
 *   agent()         the decrypted agent handle, or null
 *   mark()          the current mark price for the coin
 *   chartPrice()    the last price the CHART is showing, as a fallback before marks arrive
 *   broker()        the thing that fills orders - Hyperliquid, or the paper account. One shape
 *                   either way, which is the point: there is exactly one order form in this
 *                   product and what changes is who fills it.
 *   status(text,kind) print a line in the panel's status strip
 */
export function createTicket(host, ctx) {
  const root = el('div', 'tp-ticket');

  /* ---------------------------------------------------------------- state */
  let side = 'buy';
  let type = 'limit';
  let unit = 'usd';          // 'usd' | 'coin'
  let sending = false;
  let lastSubmit = 0;

  /* --------------------------------------------------------------- markup */
  const sideRow = el('div', 'tp-sides');
  const buyBtn = el('button', 'btn tp-side tp-buy on', 'Buy');
  const sellBtn = el('button', 'btn tp-side tp-sell', 'Sell');
  sideRow.append(buyBtn, sellBtn);

  /* Limit and Market are a two-up SWITCH, so they take the field role and the system's one
     answer to "this is the selected one" - not the quiet verb role, which paints nothing at rest
     and left the pair reading as two words floating in the panel. */
  const typeRow = el('div', 'tp-types');
  const limitBtn = el('button', 'btn tp-type on', 'Limit');
  const marketBtn = el('button', 'btn tp-type', 'Market');
  typeRow.append(limitBtn, marketBtn);

  /* Leverage. A stepper rather than a slider - leverage is a number people know, and a slider
     invites a drag past the number they meant - and it is the SAME welded stepper the toolbar
     uses for the tick, because a second dialect for "step a number" is how a product stops
     looking like one product. */
  const levRow = el('div', 'tp-row tp-lev');
  levRow.append(el('span', 'tp-lab', 'Leverage'));
  const levBox = el('span', 'stepper tp-levbox');
  const levDown = el('button', 'ctl tiny', '−');
  levDown.setAttribute('aria-label', 'lower leverage');
  const levVal = el('input', 'val tp-levval');
  levVal.type = 'number'; levVal.min = '1'; levVal.step = '1'; levVal.value = '3';
  levVal.setAttribute('aria-label', 'leverage');
  const levUp = el('button', 'ctl tiny', '+');
  levUp.setAttribute('aria-label', 'raise leverage');
  levBox.append(levDown, levVal, levUp);
  const levMode = el('button', 'btn tp-levmode', 'Cross');
  levRow.append(levBox, levMode);

  const pxRow = el('label', 'tp-row tp-px');
  pxRow.append(el('span', 'tp-lab', 'Price'));
  const pxInput = el('input', 'txt tp-input');
  pxInput.type = 'text'; pxInput.inputMode = 'decimal'; pxInput.placeholder = 'market';
  const pxMid = el('button', 'btn tp-mini', 'Mid');
  pxRow.append(pxInput, pxMid);

  const szRow = el('label', 'tp-row tp-sz');
  szRow.append(el('span', 'tp-lab', 'Size'));
  const szInput = el('input', 'txt tp-input');
  szInput.type = 'text'; szInput.inputMode = 'decimal'; szInput.placeholder = '0';
  const unitBtn = el('button', 'btn tp-mini tp-unit', 'USD');
  szRow.append(szInput, unitBtn);

  const pctRow = el('div', 'tp-pcts');
  const pctBtns = [10, 25, 50, 75, 100].map((p) => {
    const b = el('button', 'btn tp-pct', `${p}%`);
    b.dataset.pct = String(p);
    return b;
  });
  pctRow.append(...pctBtns);

  const flags = el('div', 'tp-flags');
  const reduceWrap = el('label', 'tp-check');
  const reduceBox = el('input', 'fld-input');
  reduceBox.type = 'checkbox';
  reduceWrap.append(reduceBox, el('span', null, 'Reduce only'));
  const postWrap = el('label', 'tp-check');
  const postBox = el('input', 'fld-input');
  postBox.type = 'checkbox';
  postWrap.append(postBox, el('span', null, 'Post only'));
  flags.append(reduceWrap, postWrap);

  /* Brackets are folded away by default. A stop is the most important control on this form and
     also the one that most people set after the entry, so it is one click, not a second screen. */
  const bracketToggle = el('button', 'ctl tp-bracket-toggle', 'Add take profit / stop loss');
  const brackets = el('div', 'tp-brackets');
  brackets.hidden = true;
  const tpRow = el('label', 'tp-row');
  tpRow.append(el('span', 'tp-lab', 'Take profit'));
  const tpInput = el('input', 'txt tp-input');
  tpInput.type = 'text'; tpInput.inputMode = 'decimal'; tpInput.placeholder = 'price';
  tpRow.append(tpInput);
  const slRow = el('label', 'tp-row');
  slRow.append(el('span', 'tp-lab', 'Stop loss'));
  const slInput = el('input', 'txt tp-input');
  slInput.type = 'text'; slInput.inputMode = 'decimal'; slInput.placeholder = 'price';
  slRow.append(slInput);
  brackets.append(tpRow, slRow);

  const readout = el('div', 'tp-readout');
  /* NOT the system's `primary` class. This button is filled, but it is filled with the SIDE's
     colour, and wearing the primary role as well meant fighting an appearance that re-states
     .btn.primary at a higher specificity - which is how a Buy button came out blue. It is a
     field-role button with its own fill, and it is still the only filled thing on the surface. */
  const submit = el('button', 'btn tp-submit', 'Buy');

  root.append(sideRow, typeRow, levRow, pxRow, szRow, pctRow, flags, bracketToggle, brackets, readout, submit);
  host.appendChild(root);

  /* ------------------------------------------------------------- helpers */
  const num = (v) => {
    const n = Number(String(v ?? '').replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(n) ? n : NaN;
  };

  /** The price this order would go on at: the typed limit, or the live mark for a market. */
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

  /** Notional in USD from whatever unit the person is typing in. */
  function notional() {
    const v = num(szInput.value);
    if (!Number.isFinite(v) || v <= 0) return 0;
    if (unit === 'usd') return v;
    const px = workingPrice();
    return Number.isFinite(px) ? v * px : 0;
  }

  const leverage = () => Math.max(1, Math.floor(num(levVal.value) || 1));

  /** What the account could put on at this leverage, in USD. */
  function buyingPower() {
    const a = ctx.account();
    const free = Number(a?.withdrawable) || 0;
    return free * leverage();
  }

  function setSide(next) {
    side = next;
    buyBtn.classList.toggle('on', side === 'buy');
    sellBtn.classList.toggle('on', side === 'sell');
    root.classList.toggle('is-sell', side === 'sell');
    render();
  }

  function setType(next) {
    type = next;
    limitBtn.classList.toggle('on', type === 'limit');
    marketBtn.classList.toggle('on', type === 'market');
    pxRow.hidden = type === 'market';
    postWrap.hidden = type === 'market';
    if (type === 'market') postBox.checked = false;
    render();
  }

  /* ---------------------------------------------------------------- wiring */
  buyBtn.addEventListener('click', () => setSide('buy'));
  sellBtn.addEventListener('click', () => setSide('sell'));
  limitBtn.addEventListener('click', () => setType('limit'));
  marketBtn.addEventListener('click', () => setType('market'));

  levDown.addEventListener('click', () => { levVal.value = String(Math.max(1, leverage() - 1)); commitLeverage(); });
  levUp.addEventListener('click', () => {
    const max = ctx.asset()?.maxLeverage || 50;
    levVal.value = String(Math.min(max, leverage() + 1));
    commitLeverage();
  });
  levVal.addEventListener('change', commitLeverage);
  levMode.addEventListener('click', () => {
    const isolatedOnly = !!ctx.asset()?.onlyIsolated;
    if (isolatedOnly) { ctx.status('This market is isolated-margin only.', 'warn'); return; }
    levMode.textContent = levMode.textContent === 'Cross' ? 'Isolated' : 'Cross';
    commitLeverage();
  });

  pxMid.addEventListener('click', () => {
    const m = ctx.mark() || ctx.chartPrice();
    const dp = ctx.asset()?.szDecimals ?? 2;
    if (Number.isFinite(m) && m > 0) { pxInput.value = fmtPx(m, dp).replace(/,/g, ''); render(); }
  });

  unitBtn.addEventListener('click', () => {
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
    unitBtn.textContent = unit === 'usd' ? 'USD' : (ctx.coin() || 'COIN');
    render();
  });

  for (const b of pctBtns) {
    b.addEventListener('click', () => {
      const pct = Number(b.dataset.pct) / 100;
      /* Reduce-only means the ceiling is the POSITION, not the balance: 100% of a close is the
         whole position and nothing to do with how much margin is free. */
      if (reduceBox.checked) {
        const pos = ctx.account()?.positions?.find((p) => p.coin === ctx.coin());
        const sz = Math.abs(Number(pos?.szi) || 0) * pct;
        const px = workingPrice();
        szInput.value = unit === 'coin'
          ? String(Number(sz.toFixed(8)))
          : String(Math.round(sz * (px || 0) * 100) / 100);
      } else {
        const usd = buyingPower() * pct;
        const px = workingPrice();
        szInput.value = unit === 'usd'
          ? String(Math.floor(usd * 100) / 100)
          : String(Number((usd / (px || 1)).toFixed(8)));
      }
      render();
    });
  }

  bracketToggle.addEventListener('click', () => {
    brackets.hidden = !brackets.hidden;
    bracketToggle.textContent = brackets.hidden ? 'Add take profit / stop loss' : 'Hide take profit / stop loss';
    if (brackets.hidden) { tpInput.value = ''; slInput.value = ''; }
    render();
  });

  reduceBox.addEventListener('change', () => {
    /* A close does not get its own brackets, so the section goes away rather than sitting there
       looking available. */
    bracketToggle.hidden = reduceBox.checked;
    if (reduceBox.checked) { brackets.hidden = true; tpInput.value = ''; slInput.value = ''; }
    render();
  });

  for (const input of [pxInput, szInput, tpInput, slInput]) {
    input.addEventListener('input', render);
  }
  postBox.addEventListener('change', render);

  submit.addEventListener('click', send);

  /* Leverage is exchange state, not form state: it applies to the whole position in that coin,
     so it is sent when it changes rather than riding along with the order. Debounced, because a
     stepper held down would otherwise be one signed action per press. */
  let levTimer = null;
  function commitLeverage() {
    render();
    if (!ctx.canTrade()) return;
    clearTimeout(levTimer);
    levTimer = setTimeout(async () => {
      try {
        await ctx.broker().setLeverage({
          coin: ctx.coin(),
          leverage: leverage(),
          isCross: levMode.textContent === 'Cross',
        });
        ctx.status(`Leverage ${leverage()}x ${levMode.textContent.toLowerCase()}`, 'ok');
      } catch (err) {
        ctx.status(err?.message || 'Could not set leverage', 'error');
      }
    }, 450);
  }

  /* ---------------------------------------------------------------- render */
  function render() {
    const coin = ctx.coin() || '';
    const asset = ctx.asset();
    const dp = asset?.szDecimals ?? 2;
    const px = workingPrice();
    const usd = notional();
    const coinSize = Number.isFinite(px) && px > 0 ? usd / px : 0;

    unitBtn.textContent = unit === 'usd' ? 'USD' : (coin || 'COIN');

    /* The other unit, always visible. */
    const other = unit === 'usd'
      ? (coinSize > 0 ? `${fmtSize(coinSize, dp)} ${coin}` : '')
      : (usd > 0 ? fmtUsd(usd) : '');
    const margin = usd > 0 ? usd / leverage() : 0;

    readout.textContent = '';
    if (other) readout.append(row('Order value', `${fmtUsd(usd)}${unit === 'usd' && other ? ` · ${other}` : ''}`));
    if (margin > 0) readout.append(row('Margin', fmtUsd(margin)));
    const free = Number(ctx.account()?.withdrawable) || 0;
    readout.append(row('Available', fmtUsd(free)));

    const verb = side === 'buy' ? 'Buy' : 'Sell';
    const sizeText = unit === 'coin' && num(szInput.value) > 0
      ? `${fmtSize(num(szInput.value), dp)} ${coin}`
      : usd > 0 ? fmtUsd(usd) : '';
    submit.textContent = sending ? 'Sending...' : `${verb}${sizeText ? ` ${sizeText}` : ''}${coin && unit === 'usd' ? ` ${coin}` : ''}`;
    submit.classList.toggle('tp-sell-btn', side === 'sell');

    const why = blockingReason(usd, px);
    submit.disabled = sending || !!why;
    submit.title = why || '';
  }

  function row(label, value) {
    const r = el('div', 'tp-readrow');
    r.append(el('span', null, label), el('span', 'tp-readval', value));
    return r;
  }

  /** Why the button is off, in words, or null when it is on. */
  function blockingReason(usd, px) {
    if (!ctx.coin()) return 'This instrument is not listed on Hyperliquid';
    if (!ctx.canTrade()) return 'Enable trading first';
    if (!ctx.account()?.ready) return 'Waiting for the account';
    if (type === 'limit' && !(Number.isFinite(px) && px > 0)) return 'Enter a limit price';
    if (!(usd > 0)) return 'Enter a size';
    if (usd < MIN_NOTIONAL) return `Hyperliquid needs at least ${fmtUsd(MIN_NOTIONAL)} of notional`;
    if (!reduceBox.checked && usd > buyingPower() * 1.001) return 'That is more than this account can margin';
    if (reduceBox.checked) {
      const pos = ctx.account()?.positions?.find((p) => p.coin === ctx.coin());
      if (!pos) return 'Reduce only, but there is no position in this market';
      const wrongWay = (side === 'buy' && pos.szi > 0) || (side === 'sell' && pos.szi < 0);
      if (wrongWay) return `Reduce only: a ${pos.szi > 0 ? 'long' : 'short'} is closed by ${pos.szi > 0 ? 'selling' : 'buying'}`;
    }
    if (!brackets.hidden) {
      const tp = num(tpInput.value);
      const sl = num(slInput.value);
      const ref = Number.isFinite(px) ? px : NaN;
      if (tpInput.value && !(tp > 0)) return 'That take profit is not a price';
      if (slInput.value && !(sl > 0)) return 'That stop loss is not a price';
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
    /* A second press inside a quarter second is a double-click, not a second order. */
    if (Date.now() - lastSubmit < 250) return;
    lastSubmit = Date.now();

    const coin = ctx.coin();
    if (!coin || !ctx.canTrade()) return;

    const usd = notional();
    const px = workingPrice();
    const dp = ctx.asset()?.szDecimals ?? 2;
    const isBuy = side === 'buy';
    const reduceOnly = reduceBox.checked;

    /* A market order is the one shape with no price on it, so it is the one shape where a fat
       finger has nothing to catch it. Confirm the big ones - big meaning most of what the
       account could do, not a number we invented. */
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

    const tp = !brackets.hidden && num(tpInput.value) > 0 ? num(tpInput.value) : null;
    const sl = !brackets.hidden && num(slInput.value) > 0 ? num(slInput.value) : null;
    const sizeArg = unit === 'coin' ? { size: num(szInput.value) } : { sizeUsd: usd };

    try {
      const broker = ctx.broker();
      const res = type === 'market'
        ? await broker.placeMarket({ coin, isBuy, reduceOnly, tpPx: tp, slPx: sl, cloid, ...sizeArg })
        : await broker.placeLimit({
          coin, isBuy, limitPx: px, reduceOnly,
          tif: postBox.checked ? 'Alo' : 'Gtc', tpPx: tp, slPx: sl, cloid, ...sizeArg,
        });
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
      ctx.status(`${isBuy ? 'Bought' : 'Sold'} ${fmtSize(Number(filled.totalSz), dp)} ${coin} at ${fmtPx(Number(filled.avgPx), dp)}`, 'ok');
      szInput.value = '';
      render();
      return;
    }
    const resting = statuses.find((s) => s?.resting)?.resting;
    if (resting) {
      ctx.status(`Order resting at ${fmtPx(workingPrice(), dp)}`, 'ok');
      szInput.value = '';
      render();
      return;
    }
    ctx.status('Order sent', 'ok');
  }

  /* ------------------------------------------------------------------ api */

  /** Called when the coin, the account or the meta changes underneath the form. */
  async function sync() {
    const coin = ctx.coin();
    if (coin) {
      /* Leverage the account is ALREADY on for this coin, so the form opens telling the truth
         rather than announcing a default the exchange has never heard of. */
      const pos = ctx.account()?.positions?.find((p) => p.coin === coin);
      if (pos?.leverage) {
        levVal.value = String(pos.leverage.value);
        levMode.textContent = pos.leverage.type === 'isolated' ? 'Isolated' : 'Cross';
      }
      try {
        const a = await ctx.broker().assetInfo(coin);
        if (a.onlyIsolated) levMode.textContent = 'Isolated';
        if (leverage() > a.maxLeverage) levVal.value = String(a.maxLeverage);
      } catch { /* the panel already says the market is not tradable */ }
    }
    render();
  }

  /** Put a price into the ticket - the chart's click-to-price path lands here. */
  function setPrice(px) {
    const dp = ctx.asset()?.szDecimals ?? 2;
    if (!Number.isFinite(px) || px <= 0) return;
    setType('limit');
    pxInput.value = fmtPx(px, dp).replace(/,/g, '');
    render();
    pxInput.focus();
  }

  render();
  return { root, sync, render, setPrice, destroy() { clearTimeout(levTimer); root.remove(); } };
}
