/* TPO renderer.
 *
 * One draw call per session, honouring the twelve TPO panels: blocks and letters with five colour
 * modes and volume fading, session split colours, value area, time and volume POC rays, single
 * prints, buy and sell tails, poor highs and lows, initial balance, an inline volume profile, and
 * two independent statistics strips.
 *
 * The rule the whole file obeys: a setting that is on must change pixels. If a control here is
 * checked and nothing moves on the chart, that is a bug, not a preference.
 *
 * Drawing order is deliberate - blocks, then areas, then lines, then text - because market profile
 * is read as a shape first and a set of levels second.
 */

import { PALETTE, short, full } from './draw.js';

/** #rrggbb + alpha -> rgba(), so one colour control can serve a line and a wash. */
export function withAlpha(hex, alpha) {
  const h = (hex || '#000000').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, alpha))})`;
}

/** Blend two colours in the requested space. hsl travels round the wheel, rgb goes straight. */
function mix(a, b, t, space) {
  const parse = (hex) => {
    const h = (hex || '#000000').replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  if (space === 'rgb' || space === 'lab') {
    // lab is approximated in gamma-corrected space: closer to perceptual than raw rgb, no tables
    const p = space === 'lab' ? 2.2 : 1;
    const ch = (x, y) => Math.round((((x / 255) ** p) * (1 - t) + ((y / 255) ** p) * t) ** (1 / p) * 255);
    return `rgb(${ch(r1, r2)}, ${ch(g1, g2)}, ${ch(b1, b2)})`;
  }
  const toH = (r, g, bb) => {
    const mx = Math.max(r, g, bb) / 255;
    const mn = Math.min(r, g, bb) / 255;
    const l = (mx + mn) / 2;
    const d = mx - mn;
    if (!d) return [0, 0, l];
    const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    const rr = r / 255; const gg = g / 255; const bl = bb / 255;
    let h = 0;
    if (mx === rr) h = ((gg - bl) / d) % 6;
    else if (mx === gg) h = (bl - rr) / d + 2;
    else h = (rr - gg) / d + 4;
    return [h * 60, s, l];
  };
  const [h1, s1, l1] = toH(r1, g1, b1);
  const [h2, s2, l2] = toH(r2, g2, b2);
  let dh = h2 - h1;
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  return `hsl(${(h1 + dh * t + 360) % 360}deg ${((s1 + (s2 - s1) * t) * 100).toFixed(1)}% ${((l1 + (l2 - l1) * t) * 100).toFixed(1)}%)`;
}

/** Four-stop heat ramp across 0..1. */
function heatColor(t, cfg) {
  const stops = cfg.heat34 ? [cfg.heat1, cfg.heat2, cfg.heat3, cfg.heat4] : [cfg.heat1, cfg.heat2];
  const seg = Math.min(stops.length - 2, Math.floor(t * (stops.length - 1)));
  const local = t * (stops.length - 1) - seg;
  return mix(stops[seg], stops[seg + 1], local, cfg.heatInterpolation);
}

/** Fading turns a row's weight into an alpha, by the chosen algorithm. */
function fadeAlpha(weight, cfg) {
  if (!cfg.clusterFading) return 1;
  const t = Math.max(0, Math.min(1, weight));
  const shaped = cfg.fadingAlgo === 'Exponential' ? t * t
    : cfg.fadingAlgo === 'Logarithmic' ? Math.log1p(t * (Math.E - 1))
      : t;
  return cfg.fadingMax + (1 - cfg.fadingMax) * shaped;
}

/** Labels the reference draws at the right edge of a range, e.g. "PH 64,120 - 64,180". */
function rangeLabel(ctx, x, y, textStr, color, size, font) {
  ctx.font = `${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.fillText(textStr, x, y);
}

/** Dashed or solid horizontal line, clipped to the plot. */
function hline(ctx, x0, x1, y, color, width, dash) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x0, Math.round(y) + 0.5);
  ctx.lineTo(x1, Math.round(y) + 0.5);
  ctx.stroke();
  if (dash) ctx.setLineDash([]);
}

/** One statistics strip - MP statistics and MP statistics 2 share this. */
function statValue(type, s, cfg) {
  const n = (x) => (cfg.shortNumbers ? short(x) : full(x, 0));
  switch (type) {
    case 'Total Volume': return n(s.stats.volume);
    case 'Total Delta': return (s.stats.delta >= 0 ? '+' : '') + n(s.stats.delta);
    case 'Rotation Factor': return (s.stats.rotation >= 0 ? '+' : '') + s.stats.rotation;
    case 'Avg. Candle Range': return full(s.stats.acr, s.stats.acr >= 100 ? 0 : 2);
    case 'TPO tPOC': return full(s.poc, s.poc >= 1000 ? 0 : 2);
    case 'TPO vPOC': return full(s.vpoc, s.vpoc >= 1000 ? 0 : 2);
    case 'TPOs Above/Below tPOC': return `${s.stats.tposAbove}/${s.stats.tposBelow}`;
    case 'VA High': return full(s.vah, s.vah >= 1000 ? 0 : 2);
    case 'VA Low': return full(s.val, s.val >= 1000 ? 0 : 2);
    case 'VA Range': return full(s.stats.vaRange, s.stats.vaRange >= 100 ? 0 : 2);
    case 'IB Range': return full(s.stats.ibRange, s.stats.ibRange >= 100 ? 0 : 2);
    case 'Session Range': return full(s.stats.range, s.stats.range >= 100 ? 0 : 2);
    case 'Session Time': return `${Math.round(s.stats.minutes)}m`;
    case 'Trades': return n(s.stats.trades);
    default: return null;
  }
}

function drawStats(ctx, s, x, y, cfg, font) {
  if (!cfg.show) return 0;
  const blocks = [
    [cfg.b1Prefix, cfg.b1Type, cfg.b1Override && cfg.b1Color],
    [cfg.b2Prefix, cfg.b2Type, cfg.b2Override && cfg.b2Color],
    [cfg.b3Prefix, cfg.b3Type, cfg.b3Override && cfg.b3Color],
    [cfg.b4Prefix, cfg.b4Type, cfg.b4Override && cfg.b4Color],
  ];
  ctx.font = `${cfg.fontSize}px ${font}`;
  ctx.textAlign = 'left';
  ctx.globalAlpha = cfg.opacity / 100;
  let cursor = y;
  for (const [prefix, type, override] of blocks) {
    const val = statValue(type, s, cfg);
    if (val == null) continue;
    ctx.fillStyle = override || PALETTE.inkDim;
    ctx.fillText(`${prefix || ''}${prefix ? ' ' : ''}${val}`, x, cursor);
    cursor += cfg.fontSize + 2;
  }
  ctx.globalAlpha = 1;
  return cursor - y;
}
