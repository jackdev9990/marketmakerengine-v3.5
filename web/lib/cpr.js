/* CPR - the composite profile on the right.
 *
 * Where the footprint asks "what happened in each bar", the CPR asks "where did the volume sit
 * over a whole period", and it keeps asking it in the same column no matter how far you zoom the
 * bars. That is why it is a separate indicator with its own data source, session and tick, rather
 * than a wider version of the bar profile.
 *
 * Periods over traded volume - visible range, session, day, week, month - are computed from the
 * same cells the footprint draws. Live DOM is a different source entirely: the resting order book
 * rather than the tape. This project does not subscribe to an order book yet, so those rows are
 * disabled in the panel with that reason on them, and this renderer draws the traded-volume
 * periods it genuinely has.
 */

import { PALETTE, short, full } from './draw.js';
import { volumeProfile } from './profile.js';
import { withAlpha } from './tpo-render.js';

/** Bars belonging to the selected period, counting back from the newest bar. */
export function barsForPeriod(bars, period, sessionOffsetHours = 0) {
  if (!bars.length || period === 'Visible range' || period === 'Live DOM') return bars;
  const off = sessionOffsetHours * 3_600_000;
  const keyOf = (ts) => {
    const d = new Date(ts - off);
    if (period === 'Week') {
      const day = (d.getUTCDay() + 6) % 7;
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
    }
    if (period === 'Month') return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  };
  const want = keyOf(bars[bars.length - 1].timeStart);
  return bars.filter((b) => keyOf(b.timeStart) === want);
}

/**
 * @param {object} profile  volumeProfile() output
 * @param {object} geom     { yOf, tick, clipTop, clipBottom, gutterX, gutterW }
 * @param {object} cfg      flattened CPR settings
 */
export function drawCpr(ctx, profile, geom, cfg) {
  if (!cfg.show || !profile || !profile.rows.length) return;
  const { yOf, gutterX, gutterW } = geom;
  const rowTick = geom.tick * Math.max(1, cfg.tickSync ? 1 : cfg.tickMultiplier);
  const font = cfg.font || PALETTE.mono;

  if (cfg.background && !cfg.themeOverride) {
    ctx.fillStyle = cfg.backgroundColor;
    ctx.fillRect(gutterX, geom.clipTop, gutterW, geom.clipBottom - geom.clipTop);
  }

  if (cfg.showEdgeLine) {
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(cfg.flipSide ? gutterX + gutterW : gutterX) + 0.5, geom.clipTop);
    ctx.lineTo(Math.round(cfg.flipSide ? gutterX + gutterW : gutterX) + 0.5, geom.clipBottom);
    ctx.stroke();
  }

  const margin = cfg.removeClusterMargin ? 0 : 1;
  const inVa = (p) => Number.isFinite(profile.vah) && p <= profile.vah && p >= profile.val;
  const threshold = cfg.clusterFilter ? cfg.filterThreshold : 0;
  const valueOf = (r) => (cfg.filterBy === 'Delta' ? Math.abs(r.delta) : cfg.filterBy === 'Trades' ? r.trades : r.total);

  for (const r of profile.rows) {
    if (threshold && valueOf(r) < threshold) continue;
    const yTop = yOf(r.price + rowTick);
    const h = Math.max(1, yOf(r.price) - yTop);
    if (yTop + h < geom.clipTop || yTop > geom.clipBottom) continue;

    const w = Math.max(1, (r.total / profile.maxTotal) * (gutterW - 2));
    const x = cfg.flipSide ? gutterX + gutterW - w : gutterX;
    const isPoc = r.price === profile.poc;

    ctx.globalAlpha = inVa(r.price) ? 1 : cfg.outsideVaOpacity / 100;
    ctx.fillStyle = cfg.textType === 'Text Split' && r.delta !== 0
      ? (r.delta > 0 ? cfg.colorDeltaPos : cfg.colorDeltaNeg)
      : cfg.colorVolume;
    ctx.fillRect(x, yTop + margin / 2, w, Math.max(1, h - margin));

    if (cfg.showVa && inVa(r.price)) {
      ctx.strokeStyle = withAlpha(cfg.vaLineColor, 0.6);
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, yTop + 0.5, w - 1, Math.max(1, h - 1));
    }

    if (isPoc) {
      if (cfg.pocFill) {
        ctx.fillStyle = withAlpha(cfg.pocBorderColor, 0.35);
        ctx.fillRect(x, yTop, w, Math.max(1, h - margin));
      }
      if (cfg.pocBorder) {
        ctx.strokeStyle = cfg.pocBorderColor;
        ctx.lineWidth = cfg.pocBorderWidth;
        ctx.strokeRect(x + 0.5, yTop + 0.5, Math.max(1, w - 1), Math.max(1, h - 1));
      }
    }
    ctx.globalAlpha = 1;

    if (cfg.textType !== 'None' && h >= 8) {
      const val = cfg.textType === 'Text Split' ? r.delta : r.total;
      const label = cfg.domShortNumbers ? short(val) : full(val, 0);
      ctx.font = `${Math.max(7, Math.min(10, h - 2))}px ${font}`;
      ctx.fillStyle = !cfg.filterTextColor ? PALETTE.inkDim
        : cfg.textType === 'Text Split'
          ? (r.delta >= 0 ? cfg.textColorDeltaPos : cfg.textColorDeltaNeg)
          : cfg.textColorVolume;
      if (cfg.overrideTextColor) ctx.fillStyle = cfg.textColorVolume;
      ctx.textAlign = cfg.flipSide ? 'right' : 'left';
      ctx.fillText(label, cfg.flipSide ? gutterX + gutterW - 2 : gutterX + 2, yTop + h - Math.max(0, (h - 8) / 2));
      ctx.textAlign = 'left';
    }
  }

  if (cfg.vaLine && Number.isFinite(profile.vah)) {
    for (const p of [profile.vah + rowTick, profile.val]) {
      ctx.strokeStyle = cfg.vaLineColor;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(gutterX, Math.round(yOf(p)) + 0.5);
      ctx.lineTo(gutterX + gutterW, Math.round(yOf(p)) + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  if (cfg.showOhlcCandle && profile.ohlc) {
    const cx = cfg.flipSide ? gutterX + 6 : gutterX + gutterW - 6;
    const o = profile.ohlc;
    ctx.strokeStyle = PALETTE.inkDim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(cx) + 0.5, yOf(o.high));
    ctx.lineTo(Math.round(cx) + 0.5, yOf(o.low));
    ctx.stroke();
    ctx.fillStyle = withAlpha(o.close >= o.open ? PALETTE.candleUp : PALETTE.candleDown, 0.7);
    ctx.fillRect(Math.round(cx) - 2, Math.min(yOf(o.open), yOf(o.close)), 5,
      Math.max(1, Math.abs(yOf(o.close) - yOf(o.open))));
  }
}

/** Period profile plus the period's own OHLC, which the display panel can draw beside it. */
export function cprProfile(bars, cfg, sessionOffsetHours = 0) {
  const set = barsForPeriod(bars, cfg.period, sessionOffsetHours);
  if (!set.length) return null;
  const p = volumeProfile(set, { valueAreaPct: cfg.vaPerc / 100 });
  if (cfg.rawPoc) {
    let best = p.rows[0];
    for (const r of p.rows) if (r.total > best.total) best = r;
    p.poc = best.price;
  }
  p.ohlc = {
    open: set[0].open,
    close: set[set.length - 1].close,
    high: Math.max(...set.map((b) => b.high)),
    low: Math.min(...set.map((b) => b.low)),
  };
  p.barCount = set.length;
  return p;
}

/* -------------------------------------------------------------- settings map */

export function buildCprConfig(cfg, font) {
  return {
    font,
    show: cfg('cprSettings.show'),
    period: cfg('cprSettings.period'),
    textType: cfg('cprSettings.textType'),
    overrideTextColor: cfg('cprSettings.overrideTextColor'),
    clusterFilter: cfg('cprSettings.clusterFilter'),
    filterBy: cfg('cprSettings.filterBy'),
    filterThreshold: cfg('cprSettings.filterThreshold'),
    colorVolume: cfg('cprSettings.colorVolume'),
    colorDeltaPos: cfg('cprSettings.colorDeltaPos'),
    colorDeltaNeg: cfg('cprSettings.colorDeltaNeg'),
    filterTextColor: cfg('cprSettings.filterTextColor'),
    textColorVolume: cfg('cprSettings.textColorVolume'),
    textColorDeltaPos: cfg('cprSettings.textColorDeltaPos'),
    textColorDeltaNeg: cfg('cprSettings.textColorDeltaNeg'),
    domShortNumbers: cfg('cprSettings.domShortNumbers'),
    tickSync: cfg('cprSettings.tickSync'),
    tickMultiplier: cfg('cprSettings.tickMultiplier'),
    removeClusterMargin: cfg('cprSettings.removeClusterMargin'),

    pocFill: cfg('cprVaPoc.pocFill'),
    pocBorder: cfg('cprVaPoc.pocBorder'),
    pocBorderColor: cfg('cprVaPoc.pocBorderColor'),
    pocBorderWidth: cfg('cprVaPoc.pocBorderWidth'),
    rawPoc: cfg('cprVaPoc.rawPoc'),
    pocTextCustomColor: cfg('cprVaPoc.pocTextCustomColor'),
    pocTextColor: cfg('cprVaPoc.pocTextColor'),
    showVa: cfg('cprVaPoc.showVa'),
    vaLine: cfg('cprVaPoc.vaLine'),
    vaLineColor: cfg('cprVaPoc.vaLineColor'),
    outsideVaOpacity: cfg('cprVaPoc.outsideVaOpacity'),
    vaPerc: cfg('cprVaPoc.vaPerc'),

    showOhlcCandle: cfg('cprDisplay.showOhlcCandle'),
    showEdgeLine: cfg('cprDisplay.showEdgeLine'),
    background: cfg('cprDisplay.background'),
    backgroundColor: cfg('cprDisplay.backgroundColor'),
    themeOverride: cfg('cprDisplay.themeOverride'),
    flipSide: cfg('cprDisplay.flipSide'),
    width: cfg('cprDisplay.width'),

    /* Data-source panel. Filters and reconstruction change how the tape is BINNED, so they can
       only apply where the CPR is rebuilt from trades; on precomputed cells they are inert and the
       panel says so. */
    useChartDataSource: cfg('cprSrc.useChartDataSource'),
    filterSmall: cfg('cprSrc.filterSmall'),
    filterLarge: cfg('cprSrc.filterLarge'),
    syntheticVolume: cfg('cprSrc.syntheticVolume'),
    reconstructMarketOrders: cfg('cprSrc.reconstructMarketOrders'),
    useChartAggrPairs: cfg('cprSrc.useChartAggrPairs'),
    useChartSession: cfg('cprSrc.useChartSession'),
    onlySession: cfg('cprSrc.onlySession'),
  };
}
