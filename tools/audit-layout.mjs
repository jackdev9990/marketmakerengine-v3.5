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
const VIEWS = ['Flows', 'Liq Map', 'Web'];
/* The floating windows, opened by the id of the control that raises them. They are surfaces
   people spend real time in - the settings tree especially - and nothing else looks at them. */
const WINDOWS = [
  ['settings', '#settingsBtn'],
  ['symbols', '#symBtn'],
  ['indicators', '#indicatorsBtn'],
];

/* Runs inside the page. Kept in one function so it can be handed to evaluate() as-is. */
const AUDIT = () => {
  const out = { gridMismatch: [], overflow: [], zeroTrack: [] };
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
      if (ps.overflow === 'visible' && ps.overflowX === 'visible' && ps.display !== 'block') {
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

    const over = el.scrollWidth - el.clientWidth;
    if (over > 1 && cs.overflowX === 'visible' && el.clientWidth > 0 && !/^(HTML|BODY)$/.test(el.tagName)) {
      out.overflow.push({
        cls: String(el.className || el.tagName).slice(0, 30),
        by: over,
        txt: (el.textContent || '').trim().slice(0, 20),
      });
    }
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
  return { gridMismatch: dedupe(out.gridMismatch), overflow: dedupe(out.overflow).slice(0, 6), zeroTrack: dedupe(out.zeroTrack) };
};

const browser = await chromium.launch({ executablePath: exe });
let problems = 0;

for (const width of WIDTHS) {
  const page = await (await browser.newContext({ viewport: { width, height: 860 } })).newPage();
  await page.goto(URL, { waitUntil: 'domcontentloaded' });

  let fr = null;
  for (let i = 0; i < 30 && !fr; i++) {
    fr = page.frames().find((f) => f.url().includes('chart.html'));
    if (!fr) await page.waitForTimeout(700);
  }
  if (!fr) { console.log(`  --   ${width}px: no chart frame at ${URL}`); await page.close(); continue; }
  await page.waitForTimeout(5000);

  const report = (label, r) => {
    const n = r.gridMismatch.length + r.overflow.length + r.zeroTrack.length;
    problems += n;
    console.log(`  ${n ? 'FAIL' : ' ok '}  ${String(width).padStart(4)}px  ${label.padEnd(8)}  ${n ? JSON.stringify(r) : 'fits, every cell in its own track'}`);
  };

  report('chart', await fr.evaluate(AUDIT));

  for (const view of VIEWS) {
    try {
      await fr.locator('.tab-add').first().click({ timeout: 6000 });
      await page.waitForTimeout(900);
      /* The tile grid became a menu of rows; accept either, so this tool keeps working across a
         redesign instead of quietly reporting every view as unopenable. */
      const entry = fr.locator('.newtab-mrow, button.newtab-view').filter({ hasText: view }).first();
      await entry.click({ timeout: 6000 });
      await page.waitForTimeout(6500);
      report(view, await fr.evaluate(AUDIT));
    } catch (e) {
      console.log(`  --   ${width}px  ${view}: could not open (${e.message.slice(0, 40)})`);
    }
  }
  /* Windows are raised from the chart, so this runs after the view loop has left a new-tab page
     open; reload first so the chart's own chrome is back. */
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  fr = null;
  for (let i = 0; i < 30 && !fr; i++) {
    fr = page.frames().find((f) => f.url().includes('chart.html'));
    if (!fr) await page.waitForTimeout(700);
  }
  await page.waitForTimeout(4500);
  for (const [name, sel] of WINDOWS) {
    try {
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
      console.log(`  --   ${width}px  ${name}: could not open (${e.message.slice(0, 40)})`);
    }
  }
  await page.close();
}

await browser.close();
console.log(problems ? `\n${problems} layout problem(s)` : '\nevery view fits at every width');
process.exitCode = problems ? 1 : 0;
