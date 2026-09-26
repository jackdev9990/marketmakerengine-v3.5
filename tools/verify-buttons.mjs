/* THE CONTROL SYSTEM IS A RULE, SO IT NEEDS A GATE.
 *
 *   node tools/verify-buttons.mjs
 *
 * The skeuomorphic button this product used to ship was not shipped by accident, and it was not
 * removed by accident either. It survived three rewrites because the way it was removed - one
 * appearance listing, by hand, the controls it wanted flat - is a list, and a list drifts. The two
 * most-looked-at controls in the toolbar were simply never added to it, so the shipping look
 * carried a lit rim and a contact shadow on the symbol box and the period box for months while
 * every other control was flat.
 *
 * This is the check that cannot drift, because it reads the shape of the CSS rather than a roster:
 *
 *   1. NO PRESS TRAVEL.  A control that moves is a control pretending to be an object.
 *   2. NO LIT RIM.       `inset 0 1px 0 <white>` is the top highlight of a raised face, and it is
 *                        the single most recognisable ingredient of the 2008 web button.
 *   3. NO GRADIENT BODY. A vertical gradient on anything with a pointer cursor.
 *   4. ONE RADIUS.       A control's corner is var(--r) - which is THEMED - or the tag capsule.
 *                        A literal px radius cannot follow an appearance, which is how the
 *                        condensed theme ended up with four round-cornered strangers in it.
 *
 * Each rule names the file and line, because a gate that says "something is wrong somewhere" gets
 * switched off.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = fileURLToPath(new URL('../web/', import.meta.url));
const sheets = readdirSync(WEB).filter((f) => f.endsWith('.css'));

/* Everything this product calls a control. A block is judged by this roster OR by carrying a
   pointer cursor, so a new dialect is covered from the moment it is written. */
const CONTROL = /\b(ctl|btn|chip|tab|tfq|navbtn|sb-btn|win-btn|dw-btn|ot-btn|rb-btn|th-preset|newtab-view|toggles|ip-pill|cp-btn|pp-btn|pp-ibtn|pp-addbtn|pp-spinbtn|nw-chip|nw-segbtn|nw-srcbtn|fl-step|fl-chip|up-pill|lv-tf|lv-shot|lv-reset|sym-group|tf-group|stepper|set-btn|wc-pill|wc-mode|wv-tab|lp-more|ot-clear)\b/;

/* A radius a control is allowed to wear. --r is the themed control corner; --r-tag is the one
   capsule, on a tag; --r-surface belongs to a floating surface, and a tile says its own number
   with a comment beside it, which is why 12px is spelt out here rather than left to a literal. */
const RADIUS_OK = /^(var\(--r\)|var\(--r-tag\)|var\(--r-surface\)|0|0px|50%|999px|inherit|calc\(var\(--r\)[^)]*\)|var\(--r\) var\(--r\) 0 0|12px)$/;

/* What makes a rim LIT: white, or white at an alpha, or a hex close enough to it to read as a
   highlight. Anything darker - a hairline token, a line colour - is a divider. */
const LIT = /^(#fff(f|fff)?|white|rgba?\(\s*2[45][0-9]\s*,\s*2[45][0-9]\s*,\s*2[45][0-9]|hsla?\(\s*0\s*,\s*0%\s*,\s*(9[0-9]|100)%|var\(--(ink|ink-hi|white)\))/i;

/* Blocks a rule deliberately exempts, each with the reason it is not a control face. */
const EXEMPT = [
  /\bkbd\b/,                       // a picture of a key on a desk, not a control
  /\bcp-chip\b/,                   // a colour swatch: its hairline sits over an arbitrary colour
  /\bcf-swatch\b/,
  /\blv-ramp\b/,                   // likewise - a strip of colour, marked by its border
  /\bwin-grip\b/,                  // the resize corner, drawn with a gradient because it IS one
  /\bnw-srcmark\b/, /\bnw-mark\b/,
  /\btab-tf\b/,                    // the period chip inside a tab: a label, not a control
  /\bboot\b/, /\bskel\b/,
];

/* mobile.css is exempt from the RADIUS rule, and that is a decision rather than a hole: under a
   coarse pointer every control is rebuilt at thumb size - 40px tall, 44px wide - and a corner
   drawn for a 24px chip does not scale to that. Phone geometry is its own geometry. The other
   three rules still apply there, so a raised face cannot hide on a phone. */
/* accounts.css joins it for a different reason: it is a pixel-probed port of Exocharts' bottom
   dock and its tab corner is 2px because theirs is. See the note in verify-type.mjs. */
const RADIUS_EXEMPT_FILES = new Set(['mobile.css', 'accounts.css']);

let bad = 0;
const fail = (file, line, msg) => { console.log(`  FAIL  ${file}:${line}  ${msg}`); bad++; };

for (const file of sheets) {
  const text = readFileSync(join(WEB, file), 'utf8');
  const lines = text.split(/\r?\n/);

  /* Walk declaration blocks: a selector, then everything to the closing brace. Comments are
     stripped first so prose about a removed gradient does not fail the gate that removed it. */
  const stripped = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(stripped)) !== null) {
    const selector = m[1].trim();
    const body = m[2];
    if (!selector || selector.startsWith('@')) continue;
    const line = stripped.slice(0, m.index).split('\n').length;
    const exempt = EXEMPT.some((r) => r.test(selector));
    /* Rules 1-3 judge anything pressable, so a new dialect is covered the moment it is written.
       Rule 4 - the radius - judges the ROSTER only: a list row, a colour swatch and a phone-sized
       tile all carry a pointer and all have geometry of their own for good reasons. */
    const pressable = CONTROL.test(selector) || /cursor:\s*pointer/.test(body);
    const isControl = CONTROL.test(selector);

    /* 1. press travel */
    if (/:active/.test(selector) && /transform:\s*translate/.test(body)) {
      fail(file, line, `press travel on \`${selector.slice(0, 60)}\` - a control changes ground, it does not move`);
    }
    /* 2. the lit rim.
     *
     * The SHAPE alone is not the fault, and reading it that way made this gate cry wolf. A raised
     * face is lit from above in a LIGHT colour - white, or white at some alpha. The identical
     * shape in the hairline token is a divider: `inset 0 1px 0 var(--line)` is how a list draws a
     * rule between two rows without a border changing their height, which is the flat answer, not
     * the skeuomorphic one. Judging the colour as well as the shape is what separates them. */
    /* Up to the semicolon, not to the first comma: a colour is allowed to CONTAIN commas, and
       cutting at one left `rgba(255` - which is a light colour that no longer looks like one. */
    const rim = body.match(/box-shadow:[^;]*inset\s+0\s+1px\s+0\s+([^;]+)/);
    if (!exempt && rim && LIT.test(rim[1].trim())) {
      fail(file, line, `lit rim on \`${selector.slice(0, 60)}\` - inset 0 1px 0 in a light colour is the top highlight of a raised face`);
    }
    /* 3. a gradient body on something pressable */
    if (!exempt && pressable && /linear-gradient\(\s*(180deg|to bottom)/.test(body)) {
      fail(file, line, `gradient body on \`${selector.slice(0, 60)}\` - a control is a flat ground`);
    }
    /* 4. one radius */
    if (!exempt && isControl && !RADIUS_EXEMPT_FILES.has(file) && !/::(after|before)/.test(selector)) {
      const r = body.match(/(?:^|[;{\s])border-radius:\s*([^;]+)/);
      if (r && !RADIUS_OK.test(r[1].trim())) {
        fail(file, line, `radius \`${r[1].trim()}\` on \`${selector.slice(0, 60)}\` - a control's corner is var(--r), which follows the appearance`);
      }
    }
  }
  void lines;
}

/* And the system has to actually be loaded. A sheet nobody links is a sheet that does nothing,
   and this one carries the face of every button in the product. */
for (const doc of ['index.html', 'chart.html']) {
  const html = readFileSync(join(WEB, doc), 'utf8');
  /* the href carries a ?v= stamp these days - the gate wants the SHEET loaded, query or not */
  if (!/href="\/controls\.css(\?[^"]*)?"/.test(html)) fail(doc, 1, 'does not load controls.css - its buttons would fall back to the browser\'s own');
  const i = html.indexOf('/controls.css');
  const j = html.indexOf('/style.css');
  if (i >= 0 && j >= 0 && i < j) fail(doc, 1, 'loads controls.css before style.css - the system extends the base sheet, it does not precede it');
}

console.log(bad
  ? `\n${bad} control(s) outside the system - see web/controls.css`
  : `\nchecked ${sheets.length} stylesheets: no press travel, no lit rims, no gradient bodies, one radius`);
process.exit(bad ? 1 : 0);
