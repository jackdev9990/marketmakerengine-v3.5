/* The type system, enforced.
 *
 * "Make the typography good" is a job you can do once. Keeping it good is a different job, and in
 * a codebase where several people and several sessions touch the stylesheets in a day it is the
 * only one that matters - the first hand-written `font-size: 13px` is not a problem, and the
 * twenty-first is what "looks AI-generated" actually means. The interface had twenty-one
 * hand-written sizes, sixteen letter-spacings, four weights spelled inconsistently and thirteen
 * line-heights when this was written; none of them was wrong on its own.
 *
 * So the rules are checked rather than remembered:
 *
 *   1. SIZE comes from the scale. No literal px in font-size or the font shorthand.
 *   2. TRACKING comes from the four tokens, and is never in pixels - a pixel of tracking stops
 *      being tracking the moment the interface scale moves.
 *   3. WEIGHT comes from the four tokens, and 700 is display only.
 *   4. LEADING comes from the three tokens (bare 1 and 0 are layout, not type, and are allowed).
 *   5. FAMILY comes from --ui / --ui-display / --mono. A stylesheet may not name a font.
 *   6. CANVAS text goes through cfont() or PALETTE, never a literal family in a font string.
 *   7. The SCALE ITSELF is complete: every rung the base theme defines, every other theme and the
 *      interface-scale table define too. A half-declared scale is how a dialog title ends up
 *      smaller than the body text under it.
 *
 * A site that genuinely is not interface type - a monogram measured against the circle it sits
 * in, a caret drawn inside a spin button, the watermark's own stand-in - says so on the line or
 * the line above it with `type-exempt:` and a reason.
 *
 *   node tools/verify-type.mjs
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const CSS_DIR = 'web';
const LIB_DIR = 'web/lib';
const RUNGS = ['--t-2xs', '--t-xs', '--t-sm', '--t-md', '--t-lg', '--t-xl', '--t-2xl', '--t-3xl'];
const TRACK = ['--tr-tight', '--tr-none', '--tr-ticker', '--tr-micro', '--tr-label'];
const WEIGHT = ['--w-regular', '--w-medium', '--w-semi', '--w-bold'];
const LEAD = ['--lh-tight', '--lh-ui', '--lh-text'];

const fails = [];

/** Does this sheet DECLARE that custom property - `--t-md: 12px` - rather than merely read it? */
const declares = (src, name) => src.split(String.fromCharCode(10)).some((l) => l.trim().startsWith(name + ':'));
const note = (file, i, line, msg) => fails.push(`${file}:${i + 1}  ${msg}\n      ${line.trim()}`);

/* An exemption is only an exemption where it is written: on the line, or on the line before it,
   with a reason after the colon. A bare marker with nothing after it is not a reason. */
function exempt(lines, i) {
  /* On the line itself, or anywhere in the comment that runs immediately above it - a reason
     worth writing is often longer than a line, and it has to stay attached to what it excuses. */
  if (/type-exempt:\s*\S/.test(lines[i])) return true;
  for (let k = i - 1; k >= 0 && k > i - 12; k -= 1) {
    if (/type-exempt:\s*\S/.test(lines[k])) return true;
    /* A reason only excuses the declaration it sits directly above. The moment another
       declaration or the end of a block intervenes, it is somebody else's comment. */
    if (/[;{}]/.test(lines[k])) return false;
  }
  return false;
}

/* A PORTED SHEET IS NOT AN UNFINISHED ONE.
 *
 * accounts.css is Exocharts' bottom dock, every number in it read off the running application
 * with a pixel probe, and its own header says it is not themed: a port that drifts with the
 * appearance stops being a port. Rounding its 11px to a rung would make it agree with this
 * product and disagree with the thing it is a copy of, which is the wrong trade - the panel's
 * whole value is that a trader who knows that application recognises this one.
 *
 * The bar for joining this set is the file saying, in its own header, which running product it
 * was measured off. Nothing else gets in. */
const PORTED = new Set(['accounts.css']);

const sheets = readdirSync(CSS_DIR).filter((f) => f.endsWith('.css') && !PORTED.has(f));
for (const f of sheets) {
  const src = readFileSync(join(CSS_DIR, f), 'utf8');
  const lines = src.split('\n');
  /* @font-face is where the literals belong - it is the only place that DEFINES a face. */
  let inFace = false;
  lines.forEach((line, i) => {
    if (/@font-face/.test(line)) inFace = true;
    else if (inFace && line.includes('}')) inFace = false;
    if (inFace) return;
    const isTokenLine = /^\s*--[a-z0-9-]+:/.test(line);

    if (/font-size: *[\d.]+(px|rem|em|%)/.test(line) && !exempt(lines, i)) {
      note(f, i, line, `size is a literal - use one of ${RUNGS.join(' ')}`);
    }
    if (/font: [^;]*?(?<![\w-])[\d.]+(px|rem)/.test(line) && !exempt(lines, i)) {
      note(f, i, line, 'size is a literal inside the font shorthand - use a rung');
    }
    const ls = /letter-spacing: *([^;}]+)/.exec(line);
    if (ls && !ls[1].trim().startsWith('var(') && !isTokenLine && !exempt(lines, i)) {
      note(f, i, line, `tracking is a literal - use one of ${TRACK.join(' ')}`);
    }
    if (/font-weight: *\d/.test(line) && !isTokenLine && !exempt(lines, i)) {
      note(f, i, line, `weight is a literal - use one of ${WEIGHT.join(' ')}`);
    }
    if (/font: *\d{3} /.test(line) && !exempt(lines, i)) {
      note(f, i, line, 'weight is a literal inside the font shorthand - use a token');
    }
    /* Bare 1 and 0 are vertical centring devices rather than leading, and a px value is a fixed
       row height; anything with a decimal point is type and belongs on a token. */
    const lh = /line-height: *([^;}]+)/.exec(line);
    if (lh && /^[\d.]*\.\d/.test(lh[1].trim()) && !isTokenLine && !exempt(lines, i)) {
      note(f, i, line, `leading is a literal - use one of ${LEAD.join(' ')}`);
    }
    if (/font(?:-family)?: *[^;]*['"][A-Z]/.test(line) && !isTokenLine && !exempt(lines, i)) {
      note(f, i, line, 'a stylesheet may not name a face - use --ui, --ui-display or --mono');
    }
  });
}

/* THE FONT SHORTHAND HAS A SHAPE.
 *
 * CSS fails silently: an invalid declaration is dropped and the rule around it still applies. A
 * sweep that rewrote values across nine stylesheets once produced `font: var(--t-md)None var(--ui)`
 * thirty times - every one of them parsed as nothing, so thirty rules quietly inherited their type
 * instead of setting it, and every static check above still passed because the tokens were all
 * present and correctly named.
 *
 * So the shorthand is matched against what it is allowed to be, rather than only against what it
 * must not contain: an optional weight token, a size rung, an optional /leading token, and a
 * family token. Anything else is a typo that the browser will not report.
 */
const FONT_SHAPE = /^(var\(--w-[a-z]+\) )?var\(--t-[a-z0-9]+\)(\/(var\(--lh-[a-z]+\)|1|0))? var\(--(ui|ui-display|mono)\)$/;
for (const f of sheets) {
  const lines = readFileSync(join(CSS_DIR, f), 'utf8').split(String.fromCharCode(10));
  lines.forEach((line, i) => {
    if (/@font-face|font-family:/.test(line)) return;
    /* A comment is prose about type, not type. "On the font: Noto Sans Display Condensed is what
       the reference bundles" is a sentence, and matching it would make every explanation in these
       sheets a violation - which is the fastest way to teach somebody to ignore a gate. */
    if (/^\s*(\/\*|\*)/.test(line)) return;
    const m = /(^|[;{\s])font: *([^;}]+)/.exec(line);
    if (!m) return;
    const value = m[2].trim();
    if (value === 'inherit' || exempt(lines, i)) return;
    if (!FONT_SHAPE.test(value)) {
      note(f, i, line, 'the font shorthand is not a shape the parser will keep: expected '
        + '[weight] size[/leading] family, all tokens');
    }
  });
}

/* TRACKING AT DISPLAY SIZES.
 *
 * A face's own spacing is drawn for text, so at --t-xl and above it is measurably too open - and
 * a loose headline over tight body copy is one of the two or three things that reads as "nobody
 * set this". Every rule that reaches those rungs has to say what its tracking is; --tr-none is a
 * perfectly good answer, but it has to be an answer. */
const DISPLAY = ['--t-xl', '--t-2xl', '--t-3xl'];
for (const f of sheets) {
  const lines = readFileSync(join(CSS_DIR, f), 'utf8').split(String.fromCharCode(10));
  let open = -1;
  let body = [];
  lines.forEach((line, i) => {
    if (open < 0 && /\{/.test(line) && !/@/.test(line)) { open = i; body = [line]; return; }
    if (open < 0) return;
    body.push(line);
    if (!/\}/.test(line)) return;
    const blk = body.join(String.fromCharCode(10));
    const rung = DISPLAY.find((r) => blk.includes(`var(${r})`));
    if (rung && !blk.includes('letter-spacing') && !/type-exempt:/.test(blk)
        && !body.some((l, k) => exempt(body, k))) {
      fails.push(`${f}:${open + 1}  a rule at ${rung} declares no tracking - display sizes are `
        + 'set too open by default; say --tr-tight, or --tr-none if that is the intent.');
    }
    open = -1;
  });
}

/* THE MICRO-LABEL IS ONE COMPOSITION, NOT A HABIT.
 *
 * style.css states it in prose and then states it as a rule: everything that NAMES a group rather
 * than belonging to one is small, semibold, uppercase, tracked, in the faintest ink. The prose was
 * there for months and the rule was not, so it drifted straight back to eleven near-misses - four
 * sizes, three inks, half of them at regular weight because nothing said otherwise, and one pair
 * of column heads that had left the family altogether and set itself in title case.
 *
 * A caption is recognised by its SHAPE - uppercase plus the label tracking - so a caption written
 * next month is covered the day it is written. What it may not do is restate what it is set in:
 * size, weight and ink belong to the one rule. Where a component genuinely needs its own
 * (a phone scales its chrome; a live badge is a mark, not a caption) it says `type-exempt:` and
 * why, which is a sentence somebody has to write rather than a number they can drift.
 */
const DEVICE_SCALE = new Set(['mobile.css', 'touch.css']);
for (const f of sheets.filter((x) => !DEVICE_SCALE.has(x))) {
  const lines = readFileSync(join(CSS_DIR, f), 'utf8').split(String.fromCharCode(10));
  let open = -1;
  let body = [];
  lines.forEach((line, i) => {
    if (open < 0 && /\{/.test(line) && !/@/.test(line)) { open = i; body = [line]; return; }
    if (open < 0) return;
    body.push(line);
    if (!/\}/.test(line)) return;
    const blk = body.join(String.fromCharCode(10));
    open = -1;
    if (!/text-transform:\s*uppercase/.test(blk)) return;
    if (!/letter-spacing:\s*var\(--tr-label\)/.test(blk)) return;
    if (/type-exempt:/.test(blk)) return;
    const said = ['font-size', 'font-weight', 'color']
      .filter((k) => new RegExp('(^|[;{ ])' + k + ' *:').test(blk));
    if (/(^|[;{\s])font\s*:/.test(blk)) said.push('font');
    if (said.length) {
      fails.push(`${f}:${body.length ? i - body.length + 2 : i + 1}  a micro-label restates `
        + `${said.join(', ')} - size, weight and ink belong to the one rule in style.css`);
    }
  });
}

/* THE SCALE MUST BE WHOLE.
 *
 * Every theme that redefines any rung has to redefine all of them, and the interface-scale table
 * in appearance.js has to write all of them too - otherwise the rungs it does not write stay at
 * the base theme's pixels while the rest of the scale moves around them. */
const base = readFileSync(join(CSS_DIR, 'style.css'), 'utf8');
for (const r of RUNGS) {
  if (!declares(base, r)) fails.push(`style.css  the scale is missing ${r}`);
}
for (const f of sheets.filter((x) => x.startsWith('theme-'))) {
  const src = readFileSync(join(CSS_DIR, f), 'utf8');
  const has = RUNGS.filter((r) => declares(src, r));
  if (has.length && has.length !== RUNGS.length) {
    fails.push(`${f}  redefines ${has.length} of ${RUNGS.length} rungs - a theme moves the whole `
      + `scale or none of it. Missing: ${RUNGS.filter((r) => !has.includes(r)).join(' ')}`);
  }
}
const app = readFileSync(join(LIB_DIR, 'appearance.js'), 'utf8');
for (const r of RUNGS) {
  if (!app.includes(`'${r}'`)) fails.push(`appearance.js  the interface scale never writes ${r}`);
}

/* CANVAS TEXT names no face either. Canvas2D cannot read a custom property, so the families live
   in PALETTE and reach a call site through cfont(); a literal here is a face that will not change
   when the product's does, which is how three views stayed on the old one. */
for (const f of readdirSync(LIB_DIR).filter((x) => x.endsWith('.js'))) {
  const src = readFileSync(join(LIB_DIR, f), 'utf8');
  src.split('\n').forEach((line, i) => {
    if (f === 'draw.js') return;
    if (!/\.font *= *['"`]/.test(line)) return;
    if (/cfont\(|PALETTE\.|fontStack\(|FONT\./.test(line)) return;
    /* `${font}` here is the family the CHART SETTING resolved through fontStack() - the whole
       point of that setting is that these call sites do not name a face, and they do not. */
    if (/\$\{[^}]*(font|face|stack)[^}]*\}/i.test(line)) return;
    note(f, i, line, 'a canvas font literal - use cfont() from draw.js');
  });
}

if (fails.length) {
  console.error(`\nverify-type: ${fails.length} violation${fails.length === 1 ? '' : 's'}\n`);
  for (const m of fails) console.error('  ' + m);
  console.error('');
  process.exit(1);
}
console.log(`type system intact: ${RUNGS.length} rungs, ${TRACK.length} tracking, `
  + `${WEIGHT.length} weights, ${LEAD.length} leadings, ${sheets.length} stylesheets clean`);
