# Typography

Read this before you set any text. `npm run verify:type` enforces all of it, and it is in
`npm run check`.

## What was wrong

The interface wore **Inter at 400 and 600**, and nothing else. In 2026 that is not a neutral
choice - it is the signature of a generated interface, because it is what every generator reaches
for. Worse, the shipping appearance defined `--mono` as Inter too, so the one rule the stylesheets
already stated - *labels in the UI face, figures in a tabular one* - was quietly a no-op. An
instrument's name in the picker was set in "the monospace", which resolved to the interface font at
its heaviest weight with a fraction of a pixel of tracking. Six capitals, no join, indistinguishable
from the column heading directly above it.

Underneath that, the numbers:

| | before | after |
|---|---|---|
| font sizes | 3 tokens **plus 21 hand-written px** | 8 rungs, no literals |
| letter-spacing | 16 values, 3 of them in **pixels**, several spelled two ways | 5 tokens, all em |
| font weights | 400 / 500 / 600 / 700 / **650**, applied by feel | 4 tokens, applied by role |
| line-heights | 13 values | 3 tokens |
| rendered faces | Inter, everywhere, including "mono" | Plex Sans + Plex Mono |
| canvas font strings | 21 literals naming Inter by hand | one `cfont()` |

None of those was wrong on its own. Together they are exactly what "looks AI-generated" means in
practice: type that is *almost* consistent. The eye cannot name the fault, so it reads the whole
screen as unresolved.

## The face

**IBM Plex Sans** for everything, **IBM Plex Mono** for figures that sit in columns. Self-hosted in
`web/fonts/`, declared once at the top of `style.css`, never linked from a CDN - a font host is a
third party in the critical path of a page whose whole promise is that the tape is live.

Chosen for three things this screen needs:

- **Figures.** Lining, single-width, level baseline, unambiguous `1`. `tnum` is on `body`, so the
  columns lock without forcing the labels into a monospace.
- **A sibling for the digits.** Plex Sans and Plex Mono are one design at two widths. Mixing them
  reads as one decision; Inter had no sibling, which is why `--mono` kept collapsing back onto it.
- **Voice at 11px.** Plex was drawn for engineering documents - open apertures, low stroke
  contrast, squared curve joins, a straight-tailed `y`. Those survive rasterisation at the sizes
  this chrome is actually set in.

Inter is still declared and still offered under *Interface font*, so anyone who has chosen it keeps
it. It is named by no token, so a profile that never touched that setting never fetches the file.

## The tokens

All in `web/style.css`, all overridable by an appearance. **A theme moves the whole scale or none
of it** - the gate checks that, because a scale that only moves its middle is how a dialog title
ends up smaller than the body text under it.

```
SIZE      --t-2xs  --t-xs  --t-sm  --t-md  --t-lg  --t-xl  --t-2xl  --t-3xl
  base       9       10      11      12      14      17      22       27
  tv        10       11      12      13      15      18      24       29
```

`--t-sm` is the workhorse. `--t-md` is emphasis and data rows. `--t-xs` is the micro-label. Steps
are small at the bottom and open up at the top, because a UI reads 10 against 11 as two different
things and 20 against 21 as a mistake.

```
WEIGHT    --w-regular 400   it says a sentence
          --w-medium  500   it states a value    <- the workhorse
          --w-semi    600   it LABELS other content
          --w-bold    700   drawn marks and display only
```

`--w-semi` is for things that label other content - titles, section heads, column heads, the one
thing on a surface that has to be found first. It is **not** for every name in a list: a row's own
name is that row's *content*, and twelve semibold rows in a column emphasise nothing. Those take
`--w-medium`.

The interface ran on 400 and 600 with nothing between, which is why it read as either washed out or
shouting. On a dark ground 400 loses its stems at 11px and 600 is a highlighter. **500 is the
default for anything carrying a value.** 700 never appears in chrome.

```
TRACKING  --tr-tight   -.012em   --t-lg and above
          --tr-none     0        text sizes: the face is already right
          --tr-ticker   .015em   tickers, chips, values
          --tr-micro    .04em    badges and drawn marks - LONG, SHORT, the 123 glyph
          --tr-label    .07em    THE MICRO-LABEL, which is always uppercase

LEADING   --lh-tight 1.2   --lh-ui 1.4   --lh-text 1.55
```

Bare `line-height: 1` and `0` are vertical-centring devices, not leading, and are left alone.

## Two roles worth knowing by name

**The micro-label.** `--t-xs` / `--w-semi` / `--tr-label` / uppercase / `--ink-faint`. Everything
that *names* a group rather than belonging to one: column heads, section heads, category heads,
menu headings. It was fifteen near-misses before - 10 to 13px, 500 and 600, six tracking values,
some uppercase and some not - so a head and the rows under it were often the same size and weight
and the eye had nothing to hold on to. Uppercase is not decoration here: at 10px a title-case head
and a title-case row differ only in colour, and colour is the first thing a dim panel takes away.

**The ticker.** `web/lib/ticker.js`, one home. A ticker is a NAME, so it is set in the UI face in
every appearance - the toolbar's monospace is for columns of digits and an instrument's name is
not a column. The asset takes full ink, the settlement half sits one step back:

```
BTC USD      BTC USDT      BTC PERP        (same string, no separator added - the eye is
^^^ ink      ^^^ ink       ^^^ ink          just given the join, the way every venue's own
    ^^^ dim      ^^^^ dim      ^^^^ dim     screen prints them)
```

Call `setTicker(host, symbol, base?)`. It adds `.tk` to the host - the halves are two elements and
most hosts are flex rows with a gap, which would otherwise open a word space inside one word.

## Canvas

Canvas2D takes a font shorthand and cannot read a custom property, so the families live in
`PALETTE` in `web/lib/draw.js` and reach a call site through **`cfont(px, weight)`**. Twenty-one
call sites across the liquidation views each wrote their own literal naming Inter; when the
product's face changed the chart changed and those views did not. The gate rejects a canvas font
literal now. `${font}` interpolations are fine - that is the chart's own *Font* setting resolving
through `fontStack()`, which is the point of that setting.

## Adding type

1. Pick a rung, a weight and a tracking. If none fits, the answer is almost always that the thing
   is one of the roles above and you have not spotted which.
2. If it genuinely is not interface type - a monogram measured against the circle it sits in, a
   caret drawn inside a spin button, the boot screen's stand-in for the canvas watermark - write
   `type-exempt: <reason>` on the line or in the comment directly above it. A bare marker with no
   reason does not count.
3. `npm run verify:type`.

## The gate

`tools/verify-type.mjs` checks: no literal sizes, no literal or pixel tracking, no literal weights,
no literal leading, no stylesheet naming a face, no canvas font literal, every theme declaring the
whole scale, the interface-scale table writing every rung, and every rule at `--t-xl` or above
declaring what its tracking is.
