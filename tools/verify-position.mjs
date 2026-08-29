/* The long / short position instrument: its arithmetic and its labels.
 *
 * The tool is the one drawing on this chart that states a NUMBER OF COINS, and a size is the one
 * number a trader acts on directly. So the model is pinned here rather than eyeballed on the
 * chart: their sizing rule (the smaller of what the risk allows and what the margin carries),
 * the over-margin state and the leverage that clears it, and the grammar of the three labels.
 *
 * Their rule, from the shipping tool:
 *   qty = min( riskSize / stopDistance , leverage x accountSize / entry )
 */
import { calcPosition, positionLabels, POSITION_DEFAULTS } from '../web/lib/position.js';

let fails = 0;
const ok = (cond, what) => {
  if (!cond) { console.log('FAIL  ' + what); fails++; } else console.log('ok    ' + what);
};
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

/* ---------------------------------------------------------------- the size */
{
  /* $10,000 account, 1% of it at risk, a $100 stop: exactly one coin. */
  const c = calcPosition({
    entry: 78000, stop: 77900, target: 78300,
    accountSize: 10000, risk: 1, riskMode: 'percents', leverage: 40,
  });
  ok(near(c.riskSize, 100), 'risk of 1% on 10,000 is 100');
  ok(near(c.qtyRisk, 1), 'a 100 stop at 100 of risk buys one coin');
  ok(near(c.rr, 3), 'a 300 target against a 100 stop is 3.00');
  ok(!c.overMargin, '1 coin at 78,000 on 40x of 10,000 is inside the margin');
  ok(near(c.plStop, -100), 'the stop costs exactly the risk');
  ok(near(c.plTarget, 300), 'the target pays three times it');
  ok(near(c.amountStop, 9900) && near(c.amountTarget, 10300), 'the balance after each outcome');
  ok(near(c.minLeverage, 7.8), 'one coin at 78,000 against 10,000 needs 7.8x');
}

/* ------------------------------------------------------------ over margin */
{
  /* Same account, a stop so tight the risk asks for more size than the margin carries. */
  const c = calcPosition({
    entry: 78000, stop: 77990, target: 78300,
    accountSize: 10000, risk: 1, riskMode: 'percents', leverage: 5,
  });
  ok(near(c.qtyRisk, 10), 'a 10 stop at 100 of risk asks for ten coins');
  ok(near(c.qtyMargin, 50000 / 78000), '5x of 10,000 carries 0.641 coins');
  ok(near(c.qty, c.qtyMargin), 'the position is the smaller of the two');
  ok(c.overMargin, 'the risk asking for more than the margin IS the over-margin state');
  ok(near(c.minLeverage, 5), 'the leverage it is capped at is the leverage it needs');
}

/* A position that exactly fills the margin is not over it. */
{
  const c = calcPosition({
    entry: 100, stop: 90, target: 130, accountSize: 1000, risk: 100, riskMode: 'money', leverage: 10,
  });
  ok(near(c.qtyRisk, 10) && near(c.qtyMargin, 100), 'risk 10 coins, margin 100 coins');
  ok(!c.overMargin, 'inside the margin is not a warning');
}

/* Money mode cannot risk more than the account holds - theirs clamps it, so does this. */
{
  const c = calcPosition({
    entry: 100, stop: 90, target: 130, accountSize: 500, risk: 5000, riskMode: 'money', leverage: 10,
  });
  ok(near(c.riskSize, 500), 'money risk is capped at the account');
}

/* The side is read off the geometry, not off what the tool was called. */
{
  const short = calcPosition({ entry: 100, stop: 110, target: 80, accountSize: 1000, risk: 10 });
  ok(!short.long, 'a target below the entry is a short');
  ok(near(short.rr, 2), 'a 20 target against a 10 stop is 2.00 either way round');
  ok(short.plStop < 0 && short.plTarget > 0, 'a short loses at its stop and pays at its target');
  ok(near(short.stopPct, 10) && near(short.targetPct, -20), 'the percentages face the way the prices do');
}

/* A stop dragged onto the entry cannot divide by zero. */
{
  const c = calcPosition({ entry: 100, stop: 100, target: 130, accountSize: 1000, risk: 10 });
  ok(c.rr === 0, 'no stop distance is no ratio, not Infinity');
  ok(!Number.isFinite(c.qtyRisk), 'and no size the risk can name');
  ok(Number.isFinite(c.qty), 'the margin still names one, so the label has a number');
}

/* ------------------------------------------------------------- the labels */
const f = {
  price: (v) => v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  money: (v) => '$' + Math.abs(v).toFixed(2),
  coin: (v) => v.toFixed(3),
  unit: 'BTC',
};
const ALL = {
  compact: false, showPrice: true, showPercent: true, showAmount: true,
  showQty: true, showRR: true, showPL: false,
};
{
  const c = calcPosition({
    entry: 78000, stop: 77900, target: 78300, accountSize: 10000, risk: 1, leverage: 40,
  });
  const L = positionLabels(c, f, ALL);
  ok(L.stop[0] === 'Stop: 77,900.0 (-0.13%) -$100.00', 'the stop label: level, distance, cost - ' + L.stop[0]);
  ok(L.target[0] === 'Target: 78,300.0 (+0.38%) +$300.00', 'the target label - ' + L.target[0]);
  ok(L.middle[0] === 'Qty: 1.000 BTC', 'the size, in the asset - ' + L.middle[0]);
  ok(L.middle[1] === 'R:R 3.00', 'and the ratio - ' + L.middle[1]);
  ok(L.middle.length === 2, 'a position that fits carries no warning lines');
  /* A PRINTED NUMBER GROUPS ITS THOUSANDS. The drawing layer printed 78382.3 while the axis two
     inches away printed 78,382.3, which is the whole "almost consistent" tell in one number. */
  ok(/\d,\d{3}/.test(L.stop[0]), 'thousands are grouped, as they are everywhere else on the chart');
}
{
  const c = calcPosition({
    entry: 78000, stop: 77990, target: 78300, accountSize: 10000, risk: 1, leverage: 5,
  });
  const L = positionLabels(c, f, ALL);
  ok(L.middle.includes('OVER MARGIN'), 'over margin is said');
  ok(L.middle.some((t) => /^Min leverage: [\d.]+x$/.test(t)), 'and the leverage that clears it');
  ok(L.warnFrom === L.middle.length - 2, 'the warning lines are the ones that wear the risk colour');
}
{
  /* Every switch off is no label at all - the painter draws no box, which is their behaviour. */
  const c = calcPosition({ entry: 100, stop: 90, target: 130, accountSize: 1000, risk: 10 });
  const L = positionLabels(c, f, {
    compact: false, showPrice: false, showPercent: false, showAmount: false,
    showQty: false, showRR: false, showPL: false,
  });
  ok(L.stop.length === 0 && L.target.length === 0 && L.middle.length === 0, 'nothing switched on says nothing');
}
{
  const c = calcPosition({ entry: 100, stop: 90, target: 130, accountSize: 1000, risk: 10 });
  const L = positionLabels(c, f, { ...ALL, compact: true });
  ok(!L.stop[0].startsWith('Stop:'), 'compact drops the words and keeps the numbers - ' + L.stop[0]);
  ok(!L.middle[0].startsWith('Qty:'), 'compact size is bare - ' + L.middle[0]);
}

/* ------------------------------------------------------------- the defaults */
ok(POSITION_DEFAULTS.riskMode === 'percents' && POSITION_DEFAULTS.accountSize === 1000,
  'their defaults, unless the chart knows an account');
ok(POSITION_DEFAULTS.showPL === false, 'the balance-after line ships off, as theirs does');

console.log(fails ? `\n${fails} FAILED` : '\nposition tool: sizing, warnings and labels all hold');
process.exit(fails ? 1 : 0);
