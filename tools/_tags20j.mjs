/* 20j: phone price tags on the biggest liq levels + the tagTop option at the call site. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));

/* ---------------------------------------------------------------- liqmap.js */
{
  const P = dir + '../web/lib/liqmap.js';
  let t = readFileSync(P, 'utf8');
  const once = (s) => { const n = t.split(s).length - 1; if (n !== 1) throw new Error(`lm marker x${n}: ${s.slice(0, 60)}`); };

  const ANCHOR = '  if (interactive && state.hot != null && state.tip) drawTip(ctx, g, palette, font, map);';
  once(ANCHOR);
  t = t.replace(ANCHOR, `  /* 20j, THE PHONE CANNOT HOVER. The desktop's answer to "what does one of these say" is the
     hover tip; a thumb has none, so the biggest levels on screen name themselves - price then
     size, biggest first, and a tag that would print on top of the last one is skipped. The
     desktop keeps the quiet ladder: "it's not supposed to say any text" was his verdict on the
     DESKTOP overlay, where the hover readout exists to answer the question. */
  const tagTop = Math.max(0, Number(o.tagTop) || 0);
  if (tagTop > 0 && rows.length) {
    const tagged = [...rows].sort((a, b) => b.total - a.total).slice(0, tagTop);
    ctx.save();
    ctx.font = \`10px \${font}\`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    let lastY = -100;
    for (const r of tagged) {
      const mid = r.top + r.h / 2;
      if (Math.abs(mid - lastY) < 13) continue;
      const price = r.b.price >= 1000 ? Math.round(r.b.price).toLocaleString() : r.b.price.toFixed(2);
      const text = \`$\${price}  $\${compact(r.total)}\`;
      const tw = ctx.measureText(text).width;
      const y = Math.max(8, Math.min(mid, g.priceH - 8));
      ctx.fillStyle = 'rgba(10, 12, 16, 0.72)';
      ctx.fillRect(g.plotW - tw - 12, y - 8, tw + 10, 16);
      ctx.fillStyle = palette.ink;
      ctx.fillText(text, g.plotW - 7, y);
      lastY = mid;
    }
    ctx.restore();
  }
` + ANCHOR);
  writeFileSync(P, t);
}

/* -------------------------------------------------------------------- app.js */
{
  const P = dir + '../web/app.js';
  let t = readFileSync(P, 'utf8');
  const once = (s) => { const n = t.split(s).length - 1; if (n !== 1) throw new Error(`app marker x${n}: ${s.slice(0, 60)}`); };
  const ANCHOR = "      shortColor: cfg('liqmap.shortColor'),";
  once(ANCHOR);
  t = t.replace(ANCHOR, ANCHOR + `
      /* 20j, the phone cannot hover: its biggest levels name themselves. The desktop keeps the
         quiet ladder - there the hover tip answers, and his "no text" verdict stands. */
      tagTop: PHONE ? 3 : 0,`);
  writeFileSync(P, t);
}

console.log('tag patches applied');
