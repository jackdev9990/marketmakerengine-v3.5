/* MOBILE AUDIT: what a phone actually gets, measured rather than assumed.
 *
 *   npm run serve
 *   npm run audit:mobile [url] [outdir]
 *
 * Every other gate in this repo reads source or a desktop viewport. The reports this exists for
 * were "it looks AI generated", "things glitch everywhere" and "I cannot navigate" - three
 * complaints that are invisible to a source check and to a 1440px screenshot, and all three of
 * which decompose into things a machine can measure:
 *
 *   OVERFLOW      the page scrolls sideways, or a control sits past the right edge. On a phone
 *                 that is not a smudge, it is a control you cannot reach.
 *   TAP TARGETS   anything you press under 40px. Apple's own floor is 44; a 24px chip beside a
 *                 44px one is the "cheap" tell as much as it is a miss.
 *   CLIPPING      a label whose text is wider than its box. "Liquid" instead of "Liquidated" is
 *                 the exact texture people call AI generated: words that end mid-thought.
 *   COVERED       a fixed bar sitting on top of the content it belongs to, or an invisible
 *                 overlay eating taps. That IS "it glitches and I cannot navigate".
 *   DEAD ENDS     a surface you can open and not close. Measured by opening every door this app
 *                 has and asserting something dismisses it.
 *
 * It walks the phone chrome the way a thumb does: the hub sheet and every tile in it, the tab
 * strip, the new-tab menu and every view behind it. Each surface gets a screenshot and a list of
 * findings, so a fix can be checked against the same numbers.
 */
import { chromium, devices } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const URL = process.argv[2] || 'http://localhost:8080/';
const OUT = process.argv[3] || '_mobile';

/* Two real phones rather than one: the 390 is what most iPhones report, and the 360 is the floor
   Android still ships in volume. A layout that only works at one of them is not a layout. */
const PHONES = [
  { name: 'iphone', width: 390, height: 844, dpr: 3 },
  { name: 'android', width: 360, height: 780, dpr: 2.6 },
];

/* THREE TIERS, AND THE NUMBER OF FINDINGS ONLY MEANS SOMETHING BECAUSE THEY EXIST.
 *
 * A flat "anything under 40" produced 235 findings on a build where the things you actually press
 * are all 40, and a wall of 235 is a report nobody reads twice. The tiers are the rule mobile.css
 * is written to, stated here so the audit measures what was intended rather than one number
 * somebody picked:
 *
 *   PRIMARY, 40   - the toolbar, the view bar, the action bar, a menu row, a form field. What the
 *                   application is driven by. Apple's own floor is 44; 40 is where TradingView's
 *                   phone header sits and where this build's --m-ctl is set.
 *   SECONDARY, 34 - a chip in a view's own header strip: the wire's categories, the profile
 *                   board's segments, the map's periods, the ladder's Book|Tape, the watchlist's
 *                   tools. At 40 these fill a 46-point header edge to edge and stop reading as
 *                   chips at all - the lit one becomes a tab. They sit in scrollers, so height is
 *                   the only cost, and 34 still clears touch.css's dense floor by four.
 *   INLINE        - an affordance riding inside a row of data: a price pill in a headline, the
 *                   star on a picker row, the close cross inside a 40-point tab. The ROW is the
 *                   target; these are secondary to it, so a miss lands on something sensible.
 *
 * Anything under the tier it belongs to is a MISS and is what the count reports. The rest are
 * listed as `accepted` so they can still be read, and argued with, without drowning the misses.
 */
const TAP_MIN = 40;
const TAP_SECONDARY = 34;
/* The secondary tier, by selector. Kept here rather than inferred, because "is this chrome or is
   this a chip in a strip" is a judgement about the design and not something a rect can answer. */
const SECONDARY = '.nw-chip, .fl-chip, .lv-tf, .lv-shot, .lv-market, .ladder-segbtn, .ladder-step .ctl, .wl-tool, .wl-listname, .wl-more, .ot-btn, .ip-pill, body.view-page .ctl';
/* The inline tier: not reported at all, because the row behind them is the target. */
/* A CHECKBOX WHOSE ROW PRESSES IT is inline by construction, and the two here are checked rather
   than assumed: settings-dialog.js gives a phone row a click handler that forwards to its box
   (see the note there, and tools/_mobchk.mjs, which presses the empty part of the row and asserts
   the value flipped), and the alert dialog's channels are <label> elements WRAPPING their input,
   so the whole 40-point line including its help sentence is the target. Growing the glyph to 40
   would make a slab of a control that is already easier to hit than any of them.

   `:first-child` on the multi row is not decoration: its label is pointed at its FIRST control
   and only when that control is the checkbox, so a second checkbox further along the row has
   nothing pressing it and is still reported. */
/* `.nw-switch` joins them: the wire's source rows forward a press to their switch - see the note
   in news-view.js - so the ROW is the target and the 46-point switch inside it is the affordance,
   exactly like the settings dialog's checkboxes below. */
const INLINE = '.nw-switch, .nw-pill, .ip-star, .mtab-x, .fl-away, .wv-copy, .im-star, .fld > input[type="checkbox"], .fld-multi > input[type="checkbox"]:first-child, .al-chan input[type="checkbox"]';

function findChromium() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found; set CHROME_PATH');
}

/* Runs INSIDE the page. One function so it can be handed to evaluate() as-is. */
function inspect([tapMin, tapSecondary, secondarySel, inlineSel]) {
  const out = { overflow: null, zoomedOut: null, offscreen: [], taps: [], accepted: [], clipped: [], covered: [], bare: [] };
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const de = document.documentElement;
  if (de.scrollWidth > vw + 1) out.overflow = { scrollWidth: de.scrollWidth, viewport: vw };

  /* THE WORSE KIND OF OVERFLOW, and the one the line above cannot see.
   *
   * When content is wider than the screen a mobile browser does not always scroll - it can widen
   * the LAYOUT viewport to hold the content and scale the whole page down to fit. Once it has,
   * scrollWidth equals innerWidth again and the check above reports clean, while every band,
   * glyph and cell on screen is drawn at 64% and anything positioned `fixed` to the bottom is
   * rendered hundreds of points below it. Bar replay did exactly this and the audit called the
   * page tidy.
   *
   * innerWidth is the LAYOUT viewport; visualViewport.width is what is actually on the glass.
   * They agree on a page that fits, and only on one that fits. */
  if (window.visualViewport && vw > window.visualViewport.width + 1) {
    out.zoomedOut = { layout: vw, screen: Math.round(window.visualViewport.width) };
  }

  const name = (n) => {
    const id = n.id ? `#${n.id}` : '';
    const cls = typeof n.className === 'string' && n.className
      ? `.${n.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
    const text = (n.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    return `${n.tagName.toLowerCase()}${id}${cls}${text ? ` "${text}"` : ''}`;
  };

  const visible = (n, r) => {
    if (r.width <= 0 || r.height <= 0) return false;
    const st = getComputedStyle(n);
    if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
    /* Off the bottom is fine - the page scrolls. Off the RIGHT is the bug. */
    return r.bottom > -400 && r.top < vh + 400;
  };

  /* A node inside something that scrolls sideways on purpose (a chip strip, a table) is not
     "off screen" - it is scrolled. Walking up to find that is what stops a real toolbar strip
     from producing forty findings. */
  const inScroller = (n) => {
    for (let p = n.parentElement; p; p = p.parentElement) {
      const st = getComputedStyle(p);
      if (/(auto|scroll)/.test(st.overflowX) && p.scrollWidth > p.clientWidth + 1) return true;
    }
    return false;
  };

  const nodes = [...document.querySelectorAll('body *')];
  for (const n of nodes) {
    const r = n.getBoundingClientRect();
    if (!visible(n, r)) continue;

    if (r.right > vw + 1 && !inScroller(n) && r.width < vw * 2) {
      out.offscreen.push({ el: name(n), right: Math.round(r.right), over: Math.round(r.right - vw) });
    }

    const press = n.matches('button, a[href], input, select, textarea, [role="button"], [role="switch"], [role="tab"], .ctl, .msheet-row, .nw-chip, .nw-pill, .tab');
    if (press && !n.disabled) {
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      if (w > 0 && h > 0) {
        /* Which tier this control belongs to decides what "big enough" means for it - see the
           note at the top of this file. */
        const inline = inlineSel && n.matches(inlineSel);
        const floor = inline ? 0 : (secondarySel && n.matches(secondarySel) ? tapSecondary : tapMin);
        if (floor && (w < floor || h < floor)) out.taps.push({ el: name(n), w, h, want: floor });
        else if (!inline && (w < tapMin || h < tapMin)) out.accepted.push({ el: name(n), w, h });
      }
    }

    /* A label whose text does not fit its own box. Only where the overflow is HIDDEN, because a
       scroller is a choice and an ellipsis is a decision - this is looking for words cut mid-air. */
    const st = getComputedStyle(n);
    const leaf = n.children.length === 0 && (n.textContent || '').trim().length > 2;
    if (leaf && st.overflowX === 'hidden' && st.textOverflow !== 'ellipsis'
        && n.scrollWidth > n.clientWidth + 2) {
      out.clipped.push({ el: name(n), by: n.scrollWidth - n.clientWidth });

    /* A CONTROL WEARING THE BROWSER'S OWN FACE.
     *
     * The liquidation feed's event switches were seven bare <button> elements: no role class, and
     * nothing in the sheet giving them a ground, so Chrome drew them in its default button grey -
     * rgb(107,107,107), two-pixel white border - on a panel made of hairlines and dark glass.
     * That is the texture people mean by "generated": nobody chose it, it is simply what is left
     * when a control is written and never dressed.
     *
     * Every gate here was blind to it. A UA-faced button still names a real field, still has
     * something reading it, still passes its tap floor. So it is measured directly: the default
     * face is a specific colour in a specific place, and no control in a dark application should
     * ever be wearing it. */
    if (/^(BUTTON|SELECT)$/.test(n.tagName) && n.offsetParent !== null) {
      const bg = st.backgroundColor;
      const bc = st.borderTopColor;
      const uaGround = bg === 'rgb(107, 107, 107)' || bg === 'buttonface' || bg === 'rgb(239, 239, 239)';
      const uaBorder = bc === 'rgb(255, 255, 255)' && parseFloat(st.borderTopWidth) >= 2;
      if (uaGround || uaBorder) out.bare.push({ el: name(n), bg, border: `${bc} ${st.borderTopWidth}` });
    }
    }
  }

  /* WHAT IS ACTUALLY UNDER THE THUMB. Three probes down the middle of the screen: if the thing
     the user would press at that point is a full-screen invisible layer, that is the "cannot
     navigate" report. */
  for (const [label, y] of [['top', vh * 0.2], ['middle', vh * 0.5], ['bottom', vh * 0.85]]) {
    const hit = document.elementFromPoint(vw / 2, y);
    if (!hit) continue;
    const r = hit.getBoundingClientRect();
    const st = getComputedStyle(hit);
    const fullScreen = r.width >= vw - 2 && r.height >= vh - 2;
    const invisible = st.backgroundColor === 'rgba(0, 0, 0, 0)' && !hit.textContent.trim();
    if (fullScreen && invisible && hit.tagName !== 'CANVAS') {
      out.covered.push({ at: label, el: name(hit) });
    }
  }
  return out;
}

const findings = [];
const record = (phone, surface, r, errors) => {
  const n = (r.overflow ? 1 : 0) + (r.zoomedOut ? 1 : 0) + r.offscreen.length + r.taps.length + r.clipped.length
    + r.covered.length + r.bare.length + errors.length;
  findings.push({ phone, surface, ...r, errors });
  const bits = [];
  if (r.overflow) bits.push(`page scrolls sideways by ${r.overflow.scrollWidth - r.overflow.viewport}px`);
  if (r.zoomedOut) bits.push(`PAGE SCALED DOWN: layout ${r.zoomedOut.layout} on a ${r.zoomedOut.screen} screen`);
  if (r.offscreen.length) bits.push(`${r.offscreen.length} off the right edge`);
  if (r.taps.length) bits.push(`${r.taps.length} MISSED targets`);
  if (r.clipped.length) bits.push(`${r.clipped.length} clipped`);
  if (r.covered.length) bits.push(`covered at ${r.covered.map((c) => c.at).join('/')}`);
  if (r.bare.length) bits.push(`${r.bare.length} control(s) wearing the browser's own face: ${r.bare.map((b) => b.el).slice(0, 3).join(', ')}`);
  /* Printed, never counted: these are the secondary tier sitting where it was put on purpose. */
  if (r.accepted.length) bits.push(`(${r.accepted.length} secondary at 30-39)`);
  if (errors.length) bits.push(`${errors.length} console error(s)`);
  console.log(`  ${surface.padEnd(22)} ${n ? bits.join(', ') : 'clean'}`);
};

const browser = await chromium.launch({ executablePath: findChromium() });
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });

for (const phone of PHONES) {
  console.log(`
=== ${phone.name} ${phone.width}x${phone.height} ===`);

  /* A CONTEXT PER SURFACE, and the reason is worth writing down.
   *
   * Half these tiles open a VIEW, a view is a TAB, and the tab record is persisted - on `pagehide`,
   * which fires on the way out of the very navigation that was meant to leave it behind. So
   * clearing localStorage and reloading puts the record back, the walk lands on the news feed
   * where there is no thumb bar, and every tile after the fifth reports nothing at all while the
   * run prints as though it had covered them. It did that silently for the whole of its life.
   *
   * A fresh context has a fresh origin store and cannot be talked out of it. */
  const open = async () => {
    const ctx = await browser.newContext({
      viewport: { width: phone.width, height: phone.height },
      deviceScaleFactor: phone.dpr,
      isMobile: true,
      hasTouch: true,
      userAgent: devices['iPhone 13']?.userAgent,
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    const shot = async (surface) => {
      await page.waitForTimeout(400);
      const r = await page.evaluate(inspect, [TAP_MIN, TAP_SECONDARY, SECONDARY, INLINE]);
      record(phone.name, surface, r, errors.splice(0));
      await page.screenshot({ path: join(OUT, `${phone.name}-${surface}.png`) });
    };
    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4000);
    return { ctx, page, shot };
  };

  const first = await open();
  await first.shot('chart');

  /* The hub, and every tile in it: this is the phone's whole menu system, so a tile that opens
     something unusable is the navigation complaint in one screenshot. */
  const hubOf = (page) => page.locator('.mobilebar button[data-act="more"]').first();
  if (await hubOf(first.page).count()) {
    await hubOf(first.page).click({ timeout: 5000 }).catch(() => {});
    await first.shot('hub');
    const names = [];
    for (const t of await first.page.locator('.msheet-row').all()) {
      names.push(((await t.textContent()) || '').trim().split('\n')[0].slice(0, 18));
    }
    await first.ctx.close();

    for (let i = 0; i < names.length; i++) {
      const label = names[i] || `tile${i}`;
      const s = await open();
      await hubOf(s.page).click({ timeout: 5000 }).catch(() => {});
      await s.page.waitForTimeout(400);
      const tile = s.page.locator('.msheet-row').nth(i);
      if (!(await tile.count())) {
        console.log(`  ${label.padEnd(22)} TILE MISSING`);
        await s.ctx.close();
        continue;
      }
      await tile.click({ timeout: 4000 }).catch(() => {});
      await s.shot(`hub-${label.replace(/[^\w]+/g, '-').toLowerCase()}`);
      /* AND THE VIEW'S OWN SETTINGS, which is where the last unstyled controls in this
         application were found: the liquidation feed's event switches were bare <button>s
         wearing Chrome's default grey. A surface reached by pressing the one control in a
         view's header is not an obscure corner - it is the second thing anybody does in that
         view - and nothing here had ever opened one. */
      for (const opener of ['.fl-fbtn', '.nw-tool:last-child', '.wl-tool', '.lv-shot', '.ladder-segbtn ~ .ctl']) {
        const btn = s.page.locator(opener).first();
        if (!(await btn.count())) continue;
        await btn.click({ timeout: 3000 }).catch(() => {});
        await s.page.waitForTimeout(500);
        await s.shot(`hub-${label.replace(/[^\w]+/g, '-').toLowerCase()}-settings`);
        await s.page.keyboard.press('Escape').catch(() => {});
        break;
      }
      /* Every surface must be dismissible. Escape first, then a tap on the top-left corner. */
      await s.page.keyboard.press('Escape').catch(() => {});
      await s.page.waitForTimeout(200);
      await s.page.mouse.click(8, 8).catch(() => {});
      await s.page.waitForTimeout(300);
      const stuck = await s.page.evaluate(() => {
        const open = [...document.querySelectorAll('.win, .hub, .newtab, .ctx')]
          .filter((n) => n.offsetParent !== null || getComputedStyle(n).display !== 'none');
        return open.length ? open.map((n) => n.className).slice(0, 3) : null;
      }).catch(() => null);
      if (stuck) findings.push({ phone: phone.name, surface: `hub-${label} DEAD END`, overflow: null,
        offscreen: [], taps: [], clipped: [], covered: [], errors: [`will not dismiss: ${stuck.join(', ')}`] });
      await s.ctx.close();
    }
  } else {
    console.log('  NO HUB BUTTON FOUND - the phone has no menu door');
    await first.ctx.close();
  }
}

writeFileSync(join(OUT, 'findings.json'), JSON.stringify(findings, null, 1));
const total = findings.reduce((a, f) => a + (f.overflow ? 1 : 0) + (f.zoomedOut ? 1 : 0) + f.offscreen.length + f.taps.length
  + f.clipped.length + f.covered.length + f.errors.length, 0);
console.log(`\n${findings.length} surfaces, ${total} findings -> ${join(OUT, 'findings.json')}`);
await browser.close();
