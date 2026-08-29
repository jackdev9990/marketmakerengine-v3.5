/* The shared image.
 *
 * This exists because every failure here is silent and only visible to somebody who is no longer
 * looking at our site: a picture posted with the wrong timestamp, or forty pixels of empty chrome
 * band at the top, or - the one that actually matters - an image with no attribution on it at all.
 * Nobody files a bug for those. So the composition is checked here rather than by eye.
 *
 *   node tools/verify-liqshot.mjs
 */

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

/* A canvas stand-in that records what was asked of it. composeShot only needs a 2D context with
   fills, text and one drawImage, so that is all this pretends to be. */
const made = [];
function fakeCanvas() {
  const calls = [];
  const cv = {
    width: 0,
    height: 0,
    calls,
    getContext: () => new Proxy({
      fillStyle: '', strokeStyle: '', font: '', textAlign: '', textBaseline: '', lineWidth: 1,
      measureText: (t) => ({ width: String(t).length * 6 }),
    }, {
      get: (t, k) => {
        if (k in t) return t[k];
        return (...a) => calls.push({ op: String(k), args: a, fill: t.fillStyle, font: t.font, align: t.textAlign });
      },
      set: (t, k, v) => { t[k] = v; return true; },
    }),
  };
  made.push(cv);
  return cv;
}
globalThis.document = { createElement: (tag) => (tag === 'canvas' ? fakeCanvas() : { style: {} }) };

const S = await import('../web/lib/liqshot.js');

/* ------------------------------------------------------------------ stamp */

const ms = Date.UTC(2026, 7, 23, 9, 4, 0);
check('the stamp is unambiguous UTC', S.stampOf(ms) === '2026-08-23 09:04 UTC', S.stampOf(ms));
check('the file name says what and when',
  S.fileNameOf('BTC', 'Liquidation heatmap', ms) === 'btc-liquidation-heatmap-20260823-0904.png',
  S.fileNameOf('BTC', 'Liquidation heatmap', ms));
/* A builder DEX namespaces its assets - "xyz:SP500" - and a colon is not a file name. */
check('a namespaced asset still makes a legal file name',
  S.fileNameOf('xyz:SP500', 'Liquidation map', ms) === 'sp500-liquidation-map-20260823-0904.png',
  S.fileNameOf('xyz:SP500', 'Liquidation map', ms));

/* --------------------------------------------------------------- compose */

const STRIP = 34;
{
  /* A retina source: 2400x1600 backing store behind a 1200x800 element. */
  made.length = 0;
  const src = { width: 2400, height: 1600, clientWidth: 1200 };
  const out = S.composeShot(src, { coin: 'BTC', instrument: 'Liquidation heatmap', window: '24H', ms });
  check('the image keeps the source\'s own pixels', out.width === 2400, String(out.width));
  check('a strip is added under it, at the source\'s scale',
    out.height === 1600 + STRIP * 2, `${out.height} vs ${1600 + STRIP * 2}`);

  const calls = out.calls;
  const draw = calls.find((c) => c.op === 'drawImage');
  /* drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh) - so sy is args[2] and sh is args[4]. */
  check('the whole source is drawn when nothing is cropped',
    draw && draw.args[2] === 0 && draw.args[4] === 1600, JSON.stringify(draw && draw.args));

  const texts = calls.filter((c) => c.op === 'fillText').map((c) => String(c.args[0]));
  check('the image says which market and instrument',
    texts.some((t) => t === 'BTC · Liquidation heatmap'), texts.join(' | '));
  check('the image carries the window and the time',
    texts.some((t) => t.includes('24H') && t.includes('2026-08-23 09:04 UTC')), texts.join(' | '));
  /* The one that matters to us: a picture with no source on it is worth nothing to us however
     good it looks. */
  check('the image is attributed', texts.some((t) => t === 'liquiditycharts.xyz'), texts.join(' | '));
  check('the attribution is set to the right edge',
    calls.some((c) => c.op === 'fillText' && c.args[0] === 'liquiditycharts.xyz' && c.align === 'right'));
}

{
  /* Cropping the chrome band: the controls are DOM, so the top of the canvas is empty in an
     image, and shipping it is the difference between a chart and a screenshot of a chart. */
  made.length = 0;
  const src = { width: 1200, height: 800, clientWidth: 1200 };
  const out = S.composeShot(src, { coin: 'BTC', instrument: 'Liquidation heatmap', ms, cropTop: 50 });
  check('cropping takes the band off the top', out.height === 750 + STRIP, String(out.height));
  const draw = out.calls.find((c) => c.op === 'drawImage');
  check('the crop is taken from the SOURCE, not the destination',
    draw && draw.args[2] === 50 && draw.args[4] === 750 && draw.args[6] === 0,
    JSON.stringify(draw && draw.args));

  /* And at 2x the crop is in device pixels, or a retina image loses twice as much as asked. */
  made.length = 0;
  const hi = S.composeShot({ width: 2400, height: 1600, clientWidth: 1200 },
    { coin: 'BTC', instrument: 'x', ms, cropTop: 50 });
  const hdraw = hi.calls.find((c) => c.op === 'drawImage');
  check('the crop scales with the device', hdraw && hdraw.args[2] === 100,
    JSON.stringify(hdraw && hdraw.args));
  check('a retina crop keeps the rest', hi.height === 1500 + STRIP * 2, String(hi.height));
}

{
  /* Degenerate inputs must not produce a zero-height canvas that encodes to nothing. */
  made.length = 0;
  const out = S.composeShot({ width: 300, height: 40, clientWidth: 300 },
    { coin: '', instrument: 'x', ms, cropTop: 500 });
  check('an over-crop still leaves an image', out.height > STRIP, String(out.height));
}

console.log(`\n${failed ? failed + ' FAILING' : 'all shared-image checks pass'}`);
process.exitCode = failed ? 1 : 0;
