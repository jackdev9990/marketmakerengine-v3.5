/* Take the picture off the screen and put it somewhere it can be posted.
 *
 * Every liquidation heatmap anybody has ever seen, they saw as a screenshot. That is how this
 * instrument travels: somebody posts "look where the wall is" with an image attached. Until now
 * this app had no way to produce one - the reader's options were their operating system's snipping
 * tool, which crops badly, keeps none of the context and carries no attribution at all.
 *
 * So: one button, the plot exactly as drawn, and a footer strip that survives the trip - which
 * market, which instrument, which window, what time it was taken and where it came from. A chart
 * screenshot with no timestamp is worthless a day later, and one with no source is worthless to
 * us.
 *
 * Clipboard first, download second, and never both. Pasting straight into a post is the whole
 * point; a file in the downloads folder is the fallback for browsers that will not write an image
 * to the clipboard (and for pages that are not in a secure context, where the API is simply
 * absent).
 */

import { cfont, snapTextOn } from './draw.js';

const PAD = 14;
const STRIP = 34;

const label = (coin) => (coin && String(coin).includes(':')
  ? String(coin).split(':').slice(1).join(':')
  : coin || '');

/** `2026-08-23 11:42 UTC` - the one format that is unambiguous to everybody who will see this. */
export function stampOf(ms = Date.now()) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} `
    + `${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

/** `btc-liquidation-heatmap-2026-08-23-1142.png` */
export function fileNameOf(coin, instrument, ms = Date.now()) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  const slug = `${label(coin)}-${instrument}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug}-${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}.png`;
}

/**
 * Copy the source canvas onto a new one with a footer strip under it.
 *
 * Drawn at the SOURCE's own pixel size, not its CSS size, so a retina screen produces a retina
 * image rather than a soft one - the whole value of the picture is that the streaks are crisp.
 *
 * @param {HTMLCanvasElement} src
 * @param {{coin:string, instrument:string, window?:string, ms?:number, host?:string}} meta
 */
export function composeShot(src, meta) {
  const scale = src.width / Math.max(1, src.clientWidth || src.width);
  /* The band the on-screen controls float over is empty in an image - they are DOM, so they are
     not in the canvas at all - and shipping forty pixels of nothing at the top of every shared
     picture is the difference between a chart and a screenshot of a chart. The caller says how
     much of its own chrome band to cut; whatever is drawn ON the canvas up there (the legend) is
     what decides the number. */
  const cut = Math.max(0, Math.round((meta.cropTop || 0) * scale));
  const srcH = Math.max(1, src.height - cut);
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = srcH + Math.round(STRIP * scale);
  /* The export gets the same grid as the screen - see snapTextOn. A PNG is the artefact that
     leaves the building, so soft text in it is the version other people see. */
  const ctx = snapTextOn(out.getContext('2d'));
  ctx.fillStyle = '#0b0d13';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(src, 0, cut, src.width, srcH, 0, 0, src.width, srcH);

  /* One transform, so the strip is written in CSS pixels whatever the device did. */
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const w = src.width / scale;
  const y = srcH / scale;
  ctx.fillStyle = '#0b0d13';
  ctx.fillRect(0, y, w, STRIP);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(0, y, w, 1);

  ctx.textBaseline = 'middle';
  const mid = y + STRIP / 2;
  ctx.textAlign = 'left';
  ctx.font = cfont(12, 600);
  ctx.fillStyle = '#e4e1e9';
  const left = `${label(meta.coin)} · ${meta.instrument}`;
  ctx.fillText(left, PAD, mid);
  const lw = ctx.measureText(left).width;
  ctx.font = cfont(11);
  ctx.fillStyle = 'rgba(154,160,178,0.9)';
  ctx.fillText(`${meta.window ? meta.window + ' · ' : ''}${stampOf(meta.ms)}`, PAD + lw + 10, mid);

  ctx.textAlign = 'right';
  ctx.font = cfont(12, 600);
  ctx.fillStyle = 'rgba(226,229,238,0.72)';
  ctx.fillText(meta.host || 'liquiditycharts.xyz', w - PAD, mid);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return out;
}

const toBlob = (cv) => new Promise((res) => {
  if (cv.toBlob) cv.toBlob(res, 'image/png');
  else res(null);
});

/**
 * Compose, then copy - falling back to a download.
 *
 * @returns {Promise<'copied'|'downloaded'|'failed'>} what actually happened, so the caller can say
 *   so rather than guessing. Telling somebody their image is on the clipboard when it is in their
 *   downloads folder is worse than saying nothing.
 */
export async function shareShot(src, meta) {
  let out;
  try {
    out = composeShot(src, meta);
  } catch {
    return 'failed';
  }
  const blob = await toBlob(out);
  if (!blob) return 'failed';

  /* Both guards matter. `navigator.clipboard` is absent outside a secure context, and
     ClipboardItem is absent in browsers that have the clipboard API but not the image half of
     it - reading one without checking the other is how this throws on somebody's Firefox. */
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard && navigator.clipboard.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return 'copied';
    } catch {
      /* denied, or not permitted from this gesture - fall through to the file */
    }
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileNameOf(meta.coin, meta.instrument, meta.ms);
    document.body.appendChild(a);
    a.click();
    a.remove();
    /* Revoked on the next frame rather than immediately: some browsers have not finished reading
       the blob when click() returns, and a revoked URL there silently downloads nothing. */
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}
