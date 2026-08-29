/* LAYOUT AUDIT: boxes that do not fit, and grid cells sitting in the wrong track.
 *
 * The other gates read source. This one reads the RENDERED page, because the two bugs it is
 * written for are invisible to source and easy to miss in a screenshot:
 *
 *   A CELL IN THE WRONG TRACK. `display: none` removes a grid item from the flow entirely, so a
 *   template that keeps a zero-width slot for the thing it hides shifts every cell after it one
 *   track left. The liquidation feed's narrow layout did exactly this: the price landed in the
 *   zero-width slot and only appeared at all because nothing clipped it, the time took the track
 *   meant for the price, and the last track sat empty. It LOOKED nearly right, which is how it
 *   shipped.
 *
 *   CONTENT WIDER THAN ITS BOX. A fixed track a few pixels too narrow reads as a smudge rather
 *   than as a bug. Every wallet address in the liquidation map ran seven pixels past its column,
 *   and at split-screen width its title ran 217px past the header.
 *
 *   THE TOOLBAR SCROLLING SIDEWAYS. Invisible to the test above, which skips real scrollers on
 *   purpose. The top bar carried 358px of itself off the right edge at 1440 for weeks: every gate
 *   passed, and a third of the toolbar was behind a chevron.
 *
 * Needs a running build and a browser, so it is not part of `npm run check`.
 *
 *   npm run serve
 *   npm run audit:layout [url]
 */
import { chromium } from 'playwright-core';

const exe = process.env.CHROME_PATH
  || 'C:/Users/elias/AppData/Local/ms-playwright/chromium-1228/chrome-win64/chrome.exe';
const URL = process.argv[2] || 'http://localhost:8080/';
const WIDTHS = [1440, 900, 460];
/* The views are DISCOVERED from the new-tab menu, not listed here. A hard-coded list has now gone
   stale twice - "Flows" became "Liquidations" in someone else's session and this reported the view
   as unopenable, which reads as a product defect and is really a stale string in the tool. Whatever
   the menu offers is what gets audited, so a view added tomorrow is covered without touching this. */
const VIEW_ROW = '.newtab-mrow, button.newtab-view';
/* The floating windows, opened by the id of the control that raises them. They are surfaces
   people spend real time in - the settings tree especially - and nothing else looks at them. */
const WINDOWS = [
  ['settings', '#settingsBtn'],
  ['symbols', '#symBtn'],
  ['indicators', '#indicatorsBtn'],
];

/* Runs inside the page. Kept in one function so it can be handed to evaluate() as-is. */
const AUDIT = () => {
  const out = { gridMismatch: [], overflow: [], zeroTrack: [], barScroll: [] };
  for (const el of document.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;

    if (cs.display === 'grid' || cs.display === 'inline-grid') {
      const tracks = cs.gridTemplateColumns.split(' ').filter(Boolean);
      if (tracks.length > 1 && tracks[0] !== 'none') {
        const kids = [...el.children].filter((c) => getComputedStyle(c).display !== 'none');
        if (tracks.some((t) => t === '0px')) {
          out.zeroTrack.push({ cls: String(el.className).slice(0, 30), tracks: cs.gridTemplateColumns });
        }
        /* Fewer visible children than tracks, on a row-flow grid with no named areas, means the
           template is describing a layout the DOM no longer has. */
        if (kids.length && kids.length < tracks.length
            && !cs.gridTemplateAreas.includes('"')
            && cs.gridAutoFlow.startsWith('row')) {
          out.gridMismatch.push({ cls: String(el.className).slice(0, 30), kids: kids.length, tracks: tracks.length });
        }
      }
    }

    /* A CHILD THAT ESCAPES ITS PARENT.
     *
     * The overflow test below asks whether an element's own content fits inside itself. It cannot
     * see the other shape: a child laid out so wrongly that it spills across its parent's
     * neighbours. That is what a class collision looks like - the liquidation feed's PnL chip
     * carried a bare `win` modifier, which landed on `.win`, the floating-window class, so an
     * eight-character chip was laid out as `position: fixed` and painted a 260px box across the
     * rows beneath it. Everything measured fine individually; only the relationship was wrong. */
    const par = el.parentElement;
    if (par && cs.position !== 'absolute' && cs.position !== 'sticky') {
      const ps = getComputedStyle(par);
      /* A NEGATIVE horizontal margin is a row bleeding into its container's padding on purpose -
         a hover ground that reaches the panel edge rather than stopping short of it. It is the
         one way an element leaves its parent by intent, and it says so in its own declaration. */
      /* ...and a container whose CHILD bleeds is carried past its own edge by that child, which is
         the same intent one level up. One level is enough: the padding a row bleeds into belongs
         to the box that holds the list. */
      const neg = (e) => parseFloat(getComputedStyle(e).marginLeft) < 0
        || parseFloat(getComputedStyle(e).marginRight) < 0;
      const bleeds = neg(el) || [...el.children].some((c) => c instanceof HTMLElement && neg(c));
      if (!bleeds && ps.overflow === 'visible' && ps.overflowX === 'visible' && ps.display !== 'block') {
        const r = el.getBoundingClientRect();
        const pr = par.getBoundingClientRect();
        const spill = Math.round(Math.max(0, r.right - pr.right, pr.left - r.left));
        if (spill > 8 && pr.width > 0 && r.width > 0) {
          out.overflow.push({
            cls: `${String(el.className).slice(0, 24)} escapes ${String(par.className).slice(0, 18)}`,
            by: spill,
            txt: (el.textContent || '').trim().slice(0, 16),
          });
        }
      }
    }

    /* PAINTED, BUT PAINTING NOTHING.
     *
     * An element carrying a background and a real width but ZERO height is invisible, and it is
     * invisible in a screenshot too - there is nothing to notice missing. The liquidation panel's
     * long/short split bar did this: declared six pixels tall, collapsed to zero because it is a
     * fixed-height child of a column flex container whose content overflows, and the default
     * flex-shrink squeezed it away. It was in the DOM, it had a colour, it had width, and it
     * drew no pixels at all. */
    const bg = cs.backgroundColor;
    if (bg && bg !== 'transparent' && !/rgba\(0, 0, 0, 0\)/.test(bg)) {
      const r2 = el.getBoundingClientRect();
      if (r2.width > 2 && r2.height === 0) {
        out.overflow.push({
          cls: `${String(el.className).slice(0, 26)} has colour and width but zero height`,
          by: 0,
          txt: (el.textContent || '').trim().slice(0, 14),
        });
      }
    }

    const over = el.scrollWidth - el.clientWidth;
    if (over > 1 && cs.overflowX === 'visible' && el.clientWidth > 0 && !/^(HTML|BODY)$/.test(el.tagName)) {
      out.overflow.push({
        cls: String(el.className || el.tagName).slice(0, 30),
        by: over,
        txt: (el.textContent || '').trim().slice(0, 20),
      });
    }
  }
  /* THE TOOLBAR IS NOT ALLOWED TO SCROLL SIDEWAYS.
   *
   * The overflow test above deliberately skips anything whose overflow-x is `auto`, because a
   * scroller that scrolls is doing its job. The top toolbar is the exception: it scrolls, and a
   * toolbar with 358px of itself off the right edge behind a chevron is a toolbar with controls
   * hidden in it. That shipped, unnoticed by every gate, for exactly this reason.
   *
   * It compresses now (see .fit-1/2/3), so the honest test is whether the compression was enough.
   * Below 900 nothing can be - a chart in a quarter of a 2x2 grid has to give something up - so
   * that is where the rule stops rather than where it starts lying. */
  const bar = document.getElementById('bar');
  if (bar && innerWidth >= 900) {
    const by = bar.scrollWidth - bar.clientWidth;
    if (by > 1) out.barScroll.push({ cls: 'toolbar scrolls', by, txt: bar.className });
  }

  /* One example per shape: a list of forty addresses overflowing by seven pixels is one bug. */
  const dedupe = (a) => {
    const seen = new Set();
    return a.filter((x) => {
      const k = JSON.stringify(x).replace(/\d+/g, '#');
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
  return { gridMismatch: dedupe(out.gridMismatch), overflow: dedupe(out.overflow).slice(0, 6), zeroTrack: dedupe(out.zeroTrack), barScroll: out.barScroll };
};

/* OPEN THE DOOR BEFORE CALLING IT LOCKED.
 *
 * This reported settings, symbols and indicators as unopenable at 900px and 460px, which read as a
 * product bug and was not one: at 900 the toolbar has scrolled them behind its `>` chevron - whole
 * buttons, cut cleanly, by design - and at 460 the phone layout puts them behind the bottom bar's
 * "..." door. A check that cannot reach its subject and says "broken" is worse than no check,
 * because the next real failure reads like more of the same noise. So it works the controls a
 * person would work, and only then reports.
 */
/* WAIT FOR THE APP TO SAY IT IS READY, not for a shape to disappear.
 *
 * The boot overlay covers the whole stage, so a click before it lifts is aimed at a sheet - which
 * is what made three windows look unopenable at 900px while the buttons underneath were plainly
 * visible and plainly clickable. Two wrong ways to wait, both tried: the skeleton is never removed
 * from the DOM, and its own box keeps a size forever because the overlay is hidden with
 * `visibility` on the PARENT. `body.chart-ready` is the signal the app itself uses to reveal the
 * canvas, so it cannot disagree with what is on screen. */
async function settled(fr, page, width) {
  await fr.waitForFunction(() => document.body.classList.contains('chart-ready'), null, { timeout: 25_000 })
    .catch(() => console.log(`  --   ${width}px: never reached chart-ready`));
  await page.waitForTimeout(2000);
}

async function reach(page, fr, sel) {
  const visible = async () => {
    const el = fr.locator(sel).first();
    if (!(await el.count())) return false;
    try { return await el.isVisible({ timeout: 500 }); } catch { return false; }
  };
  if (await visible()) return;
  const chevron = fr.locator('#barRight');
  for (let i = 0; i < 8; i++) {
    if (!(await chevron.count())) break;
    if (!(await chevron.isVisible().catch(() => false))) break;
    await chevron.click({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(220);
    if (await visible()) return;
  }
  const door = fr.locator('[data-act="more"]').first();
  if ((await door.count()) && (await door.isVisible().catch(() => false))) {
    await door.click({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(500);
  }
}

const browser = await chromium.launch({ executablePath: exe });
let problems = 0;
let thrown = 0;
/* Surfaces that could not be opened at all. Counted rather than only printed, because the summary
   line used to say "every view fits at every width" while seven of nine had never been looked at. */
let skipped = 0;

for (const width of WIDTHS) {
  let page = await (await browser.newContext({ viewport: { width, height: 860 } })).newPage();
  /* A THROWN HANDLER LOOKS EXACTLY LIKE A WORKING PAGE in a screenshot. The parallel session lost
     the entire keyboard-shortcut layer for a day to one exception nobody's probes listened for, so
     anything that drives this app watches for them. */
  page.on('pageerror', (e) => {
    thrown++;
    console.log(`  FAIL  ${String(width).padStart(4)}px  pageerror: ${e.message.slice(0, 110)}`);
  });
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    thrown++;
    console.log(`  FAIL  ${String(width).padStart(4)}px  console: ${m.text().slice(0, 110)}`);
  });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });

  let fr = null;
  for (let i = 0; i < 30 && !fr; i++) {
    fr = page.frames().find((f) => f.url().includes('chart.html'));
    if (!fr) await page.waitForTimeout(700);
  }
  if (!fr) { console.log(`  --   ${width}px: no chart frame at ${URL}`); await page.close(); continue; }
  /* WAIT FOR THE BOOT SKELETON TO LEAVE. It covers the whole stage, so every click before it goes
     is aimed at a sheet - which is the real reason this reported three windows as unopenable at
     900px while the buttons underneath were plainly visible and plainly clickable. A fixed sleep
     was a guess; this is the actual condition. */
  await settled(fr, page, width);

  const report = (label, r) => {
    const n = r.gridMismatch.length + r.overflow.length + r.zeroTrack.length + (r.barScroll?.length || 0);
    problems += n;
    console.log(`  ${n ? 'FAIL' : ' ok '}  ${String(width).padStart(4)}px  ${label.padEnd(8)}  ${n ? JSON.stringify(r) : 'fits, every cell in its own track'}`);
  };

  report('chart', await fr.evaluate(AUDIT));

  /* Read the menu once to learn what exists, then open them one at a time. The tile grid became a
     menu of rows; both selectors are accepted so this keeps working across a redesign. */
  let views = [];
  try {
    await fr.locator('.tab-add').first().click({ timeout: 6000 });
    await page.waitForTimeout(900);
    views = await fr.locator(VIEW_ROW).evaluateAll((ns) => ns
      .map((n) => (n.querySelector('.newtab-mtitle, .newtab-title')?.textContent || n.textContent || '')
        .trim())
      .filter(Boolean));
    await fr.locator('body').press('Escape').catch(() => {});
  } catch (e) {
    console.log(`  --   ${width}px  could not read the new-tab menu (${e.message.slice(0, 40)})`);
  }
  if (!views.length) console.log(`  --   ${width}px  new-tab menu offered nothing to audit`);
  else console.log(`       ${width}px  views: ${views.join(', ')}`);

  /* THE FRAME HANDLE GOES STALE, and that is why this used to audit two views and skip seven.
   *
   * Opening a view REPLACES the panel's document, so the Frame captured before the loop stops
   * answering the moment the first view lands: every click after it timed out, each one printed
   * as "could not open", and the run still finished with "every view fits at every width" - a
   * pass claimed on a third of the checks. A gate that quietly stops looking is worse than one
   * that fails, because it reads as coverage. Re-resolved per view, and the skips are counted. */
  const panel = () => page.frames().find((f) => f.url().includes('chart.html')) || page.mainFrame();
  for (const [i, view] of views.entries()) {
    try {
      /* CLEAR THE STAGE FIRST. Some views ask for an instrument, so opening one leaves a picker
         WINDOW up and the new-tab page parked on its second step - and the next iteration then
         looked for a menu row on a page that was showing a symbol list. That is why this stopped
         after the second view at 900 and 460 while reporting a clean run: the loop was clicking
         into a dialog nobody had closed. */
      await panel().evaluate(() => {
        for (const w of document.querySelectorAll('.win')) w.querySelector('.win-close')?.click();
      }).catch(() => {});
      await page.waitForTimeout(250);
      await panel().locator('.tab-add').first().click({ timeout: 6000 });
      await page.waitForTimeout(900);
      /* BY POSITION, because that is how the list was read. A hasText filter looked more robust
         and was less: the menu also renders a tile for some entries, `.first()` then picked
         whichever of the two the DOM happened to put first, and from the third view onward every
         click landed on something that was not there. The names came out of this same list in
         this same order, so the index is the one address that cannot disagree with them. */
      await panel().locator(VIEW_ROW).nth(i).click({ timeout: 6000 });
      await page.waitForTimeout(6500);
      report(view, await panel().evaluate(AUDIT));
    } catch (e) {
      skipped++;
      console.log(`  --   ${width}px  ${view}: could not open (${e.message.slice(0, 40)})`);
    }
  }
  /* Windows are raised from the chart, so this runs after the view loop has left a new-tab page
     open; reload first so the chart's own chrome is back. */
  /* A CLEAN CONTEXT for the windows.
   *
   * The view loop leaves a VIEW tab open and tabs persist, so reloading landed straight back on
   * the map or the feed - pages that deliberately have no chart toolbar - and every control read
   * as missing when it was simply on the wrong page. Clicking a tab to get back was a guess about
   * which tab; a fresh context has no history to guess about. */
  await page.close();
  page = await (await browser.newContext({ viewport: { width, height: 860 } })).newPage();
  page.on('pageerror', (e) => {
    thrown++;
    console.log(`  FAIL  ${String(width).padStart(4)}px  pageerror: ${e.message.slice(0, 110)}`);
  });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  fr = null;
  for (let i = 0; i < 30 && !fr; i++) {
    fr = page.frames().find((f) => f.url().includes('chart.html'));
    if (!fr) await page.waitForTimeout(700);
  }
  await settled(fr, page, width);
  for (const [name, sel] of WINDOWS) {
    try {
      /* Whatever the last attempt opened, close it. reach() may have opened the phone's "..."
         door for a control that turned out to be folded, and that menu then sits over the next
         button - so the second window reported as blocked when it was merely covered by the
         tool's own last move. */
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(400);
      await reach(page, fr, sel);
      await fr.locator(sel).first().click({ timeout: 6000 });
      await page.waitForTimeout(2600);
      const open = await fr.evaluate(() => document.querySelectorAll('.win').length);
      if (!open) { console.log(`  --   ${width}px  ${name}: did not open`); continue; }
      report(name, await fr.evaluate(AUDIT));
      await fr.evaluate(() => {
        for (const w of document.querySelectorAll('.win')) {
          const x = w.querySelector('.win-btn:last-child, .win-close, [class*="close"]');
          if (x) x.click(); else w.remove();
        }
      });
      await page.waitForTimeout(700);
    } catch (e) {
      /* Say WHICH: a control the layout deliberately folds away at this width is not a failure,
         and calling it one teaches everyone to ignore this column. */
      const hidden = await fr.evaluate((q) => {
        const el = document.querySelector(q);
        if (!el) return 'absent';
        const r = el.getBoundingClientRect();
        return (r.width < 2 || r.height < 2) ? 'folded' : 'blocked';
      }, sel).catch(() => 'unknown');
      if (hidden === 'folded') {
        console.log(`  n/a  ${String(width).padStart(4)}px  ${name.padEnd(8)}  folded into this width's menu, not a defect`);
      } else {
        problems++;
        console.log(`  FAIL  ${String(width).padStart(4)}px  ${name.padEnd(8)}  unreachable (${hidden}): ${e.message.slice(0, 40)}`);
      }
    }
  }
  await page.close();
}

await browser.close();
if (skipped) console.log(`\n${skipped} surface(s) could not be opened - NOT audited, so nothing here is a claim about them`);
console.log(problems ? `\n${problems} layout problem(s)`
  : skipped ? `\nno layout problem in what was reached; ${skipped} surface(s) unreached`
    : '\nevery view fits at every width');
console.log(thrown ? `${thrown} thrown error(s) - a screenshot would have shown none of them` : 'no page errors thrown');
process.exitCode = (problems || thrown || skipped) ? 1 : 0;
