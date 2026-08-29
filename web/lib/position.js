/* The long / short position instrument: its arithmetic, and the words on its three labels.
 *
 * The tool used to print three numbers - target, stop, and a ratio - which is a drawing of a
 * trade rather than a reading of one. What a position tool is FOR is the size: given what the
 * account is worth and how much of it may be lost, how many coins does this stop distance buy,
 * does the account carry that at the venue's leverage, and what does each outcome do to the
 * balance. Those are the numbers TradingView's Long / Short Position puts on the chart, and the
 * ones this file computes.
 *
 * The model is theirs, taken from the shipping tool rather than remembered:
 *
 *   riskSize   = accountSize x risk%            (or the money figure, capped at the account)
 *   qtyRisk    = riskSize / stop distance       what the risk allows
 *   qtyMargin  = leverage x accountSize / entry what the margin allows
 *   qty        = min(qtyRisk, qtyMargin)        the smaller of the two is the position
 *   amount     = accountSize +/- outcome        the balance after the target or the stop
 *
 * When the margin is the binding constraint the trade cannot be taken at the size the risk
 * asked for. That is the state their screen calls OVER MARGIN, and the leverage that would clear
 * it is qty x entry / accountSize - printed beside it, because the number is the fix.
 *
 * UNITS. Quantity is in the base asset (BTC), money is in the quote (USD), which is how a linear
 * book counts. An inverse contract counts the other way round; `pointValue` is the multiplier
 * that carries a contract's worth into the quote, and it is 1 for everything this chart draws
 * today. The stop distance is a PRICE distance in both.
 */

/** Their tool's own defaults, verbatim, except where this product knows better (see below). */
export const POSITION_DEFAULTS = {
  accountSize: 1000,
  risk: 25,
  /* 'percents' | 'money' - their RiskDisplayMode. */
  riskMode: 'percents',
  lotSize: 1,
  /* Their default is 10,000, which exists to make the margin term unreachable so the cap never
     bites. This chart knows the venue's own ceiling and passes it in; the stored 0 means "use
     the instrument's", and any other number is the trader's own choice. */
  leverage: 0,
  compact: false,
  /* Their infoBlocks, by the name the label reads them under. slPL / tpPL ship off, as theirs do:
     the balance after the outcome (amount) says the same thing against a number the trader
     recognises. */
  showPrice: true,
  showPercent: true,
  showAmount: true,
  showQty: true,
  showRR: true,
  showPL: false,
};

/** The instrument's ceiling when the drawing carries no leverage of its own. Theirs, when unknown. */
export const LEVERAGE_FALLBACK = 10000;

const num = (v, dflt) => (Number.isFinite(v) ? v : dflt);

/**
 * Everything the three labels need, from the three prices and the account.
 *
 * @param {object} o
 * @param {number} o.entry        entry price
 * @param {number} o.stop         stop price
 * @param {number} o.target       target price
 * @param {number} [o.accountSize]
 * @param {number} [o.risk]       percent, or money when riskMode is 'money'
 * @param {string} [o.riskMode]   'percents' | 'money'
 * @param {number} [o.lotSize]
 * @param {number} [o.leverage]   0 -> maxLeverage
 * @param {number} [o.maxLeverage] the instrument's ceiling
 * @param {number} [o.pointValue] quote per unit of price per unit of quantity
 */
export function calcPosition(o) {
  const entry = num(o.entry, NaN);
  const stop = num(o.stop, NaN);
  const target = num(o.target, NaN);
  const accountSize = Math.max(0, num(o.accountSize, POSITION_DEFAULTS.accountSize));
  const riskMode = o.riskMode === 'money' ? 'money' : 'percents';
  const risk = Math.max(0, num(o.risk, POSITION_DEFAULTS.risk));
  const lotSize = Math.max(1e-12, num(o.lotSize, POSITION_DEFAULTS.lotSize));
  const pointValue = Math.max(1e-12, num(o.pointValue, 1));
  const askedLeverage = Math.max(0, num(o.leverage, 0));
  /* A ceiling of zero is not a ceiling of nothing: it is the chart saying it does not know one,
     and the fallback stands in. Reading it as 1x priced every drawing at spot and put OVER MARGIN
     on a position that was never over anything. */
  const venue = Math.max(0, num(o.maxLeverage, 0));
  const leverage = askedLeverage > 0 ? askedLeverage : (venue > 0 ? venue : LEVERAGE_FALLBACK);

  /* Which way the trade faces is read off the geometry, not off a stored side: a long that has
     had its stop dragged above its entry is a short, whatever it was drawn as. */
  const long = target >= entry;
  const stopDist = Math.abs(entry - stop);
  const targetDist = Math.abs(target - entry);
  const riskPerUnit = stopDist * lotSize * pointValue;
  const rewardPerUnit = targetDist * lotSize * pointValue;
  const rr = riskPerUnit > 0 ? rewardPerUnit / riskPerUnit : 0;

  /* Money mode cannot risk more than the account holds - theirs clamps the input itself. */
  const riskSize = riskMode === 'percents' ? (risk / 100) * accountSize : Math.min(risk, accountSize);

  const qtyRisk = riskPerUnit > 0 ? riskSize / riskPerUnit : NaN;
  const qtyMargin = entry > 0 ? (leverage * accountSize) / (entry * pointValue * lotSize) : NaN;
  const bothKnown = Number.isFinite(qtyRisk) && Number.isFinite(qtyMargin);
  const qty = bothKnown ? Math.min(qtyRisk, qtyMargin) : (Number.isFinite(qtyRisk) ? qtyRisk : qtyMargin);
  /* OVER MARGIN is the risk asking for more size than the margin carries - and only that. A
     rounding tie is not a warning, so the comparison keeps a hair of tolerance. */
  const overMargin = bothKnown && qtyRisk > qtyMargin * (1 + 1e-9);

  const notional = Number.isFinite(qty) ? qty * entry * pointValue * lotSize : NaN;
  const minLeverage = accountSize > 0 && Number.isFinite(notional) ? notional / accountSize : NaN;

  const plStop = Number.isFinite(qty) ? -riskPerUnit * qty : NaN;
  const plTarget = Number.isFinite(qty) ? rewardPerUnit * qty : NaN;

  return {
    long,
    entry,
    stop,
    target,
    rr,
    riskSize,
    qty,
    qtyRisk,
    qtyMargin,
    overMargin,
    leverage,
    minLeverage,
    notional,
    plStop,
    plTarget,
    /* Their "Amount": what the account is worth once the level is hit. */
    amountStop: accountSize + plStop,
    amountTarget: accountSize + plTarget,
    stopPct: entry ? ((stop - entry) / entry) * 100 : 0,
    targetPct: entry ? ((target - entry) / entry) * 100 : 0,
  };
}

const signed = (s, v) => (v >= 0 ? '+' : '-') + s(Math.abs(v));

/**
 * The three labels, as arrays of lines. A label with nothing switched on returns no lines and
 * the painter draws no box - which is their behaviour, and the reason the toggles are worth
 * having at all.
 *
 * @param {ReturnType<calcPosition>} c
 * @param {object} f   formatters: price, money, coin, unit
 * @param {object} vis the show* switches
 */
export function positionLabels(c, f, vis) {
  const pct = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
  const stop = [];
  const target = [];

  /* Their grammar: the level, its distance from entry in percent, then what the outcome leaves
     in the account. Compact drops the words and keeps the numbers, as theirs does. */
  const head = (word, price, p, amount, pl) => {
    const parts = [];
    if (vis.showPrice) parts.push(vis.compact ? f.price(price) : `${word}: ${f.price(price)}`);
    if (vis.showPercent) parts.push(`(${pct(p)})`);
    if (vis.showAmount) parts.push(signed(f.money, pl));
    if (vis.showPL) parts.push(vis.compact ? f.money(amount) : `Amount: ${f.money(amount)}`);
    return parts.length ? [parts.join(' ')] : [];
  };
  stop.push(...head('Stop', c.stop, c.stopPct, c.amountStop, c.plStop));
  target.push(...head('Target', c.target, c.targetPct, c.amountTarget, c.plTarget));

  const middle = [];
  if (vis.showQty && Number.isFinite(c.qty)) {
    middle.push(vis.compact ? `${f.coin(c.qty)} ${f.unit}` : `Qty: ${f.coin(c.qty)} ${f.unit}`);
  }
  if (vis.showRR) middle.push(vis.compact ? c.rr.toFixed(2) : `R:R ${c.rr.toFixed(2)}`);
  /* The two lines their screen only shows when the trade will not fit. Silence is the normal
     state, so a position that fits carries no warning furniture at all. */
  if (c.overMargin) {
    middle.push('OVER MARGIN');
    if (Number.isFinite(c.minLeverage)) middle.push(`Min leverage: ${c.minLeverage.toFixed(1)}x`);
  }

  return { stop, target, middle, warnFrom: c.overMargin ? middle.length - (Number.isFinite(c.minLeverage) ? 2 : 1) : -1 };
}
