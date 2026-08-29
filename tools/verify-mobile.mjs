/* THE PHONE BUILD'S CONTRACT, as assertions.
 *
 *   npm run serve
 *   npm run verify:mobile
 *
 * audit:mobile is the SURVEY - it walks every surface, screenshots each one and prints what it
 * measured, which is what you read while fixing something. This is the GATE: a short list of
 * things that were each individually broken at some point, each of which is invisible to every
 * other check in this repo, and every one of which turns the phone build back into a desktop
 * application seen through a keyhole.
 *
 * It is deliberately not "no tap target under 40 anywhere". That number belongs in the survey,
 * where the exceptions can be read and argued with. What is here is structural: does the phone
 * get the phone, can it reach the four controls a chart is driven by, and does it still do both
 * when the phone is turned on its side.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const URL = process.argv[2] || 'http://localhost:8080/chart.html';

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

let failed = 0;
const ok = (name) => console.log(`  ok  ${name}`);
const bad = (name, detail) => { failed++; console.log(`  FAIL ${name}${detail ? ` - ${detail}` : ''}`); };
const is = (cond, name, detail) => (cond ? ok(name) : bad(name, detail));

/* Runs in the page. One function so it can be handed to evaluate() whole. */
function survey() {
  const box = (sel) => {
    const n = document.querySelector(sel);
    if (!n) return null;
    const r = n.getBoundingClientRect();
    const st = getComputedStyle(n);
    if (st.display === 'none' || st.visibility === 'hidden') return null;
    return { w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.y), x: Math.round(r.x) };
  };
  return {
    mobile: document.documentElement.hasAttribute('data-mobile'),
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    /* The layout viewport against the glass. They agree on a page that fits, and only on one
       that fits - see the note in audit-mobile.mjs for why scrollWidth cannot see this. */
    scaled: window.visualViewport ? Math.round(window.innerWidth - window.visualViewport.width) : 0,
    barOverflow: (document.querySelector('header.bar')?.scrollWidth || 0) - window.innerWidth,
    vw: window.innerWidth,
    vh: window.innerHeight,
    tabs: box('#mtabs'),
    activeTab: box('.mtab.on'),
    add: box('.mtabs-add'),
    menu: box('.mtabs-more'),
    sym: box('#symBtn'),
    period: box('#tfBtn'),
    tickDown: box('#tickDown'),
    tickVal: box('#tickVal'),
    tickUp: box('#tickUp'),
    theme: box('#themeBtn'),
    bar: box('header.bar'),
    more: box('#moreBtn'),
    barMore: box('.mobilebar [data-act="more"]'),
    barStyle: box('.mobilebar [data-act="style"]'),
    /* The desktop strip must NOT be drawn: two tab strips at once is two answers to "which of
       these am I looking at". */
    deskTabs: box('.tabstrip'),
    /* The tick value is a door on a phone, not a field - a keypad here resizes the whole chart. */
    tickReadonly: !!document.querySelector('#tickVal')?.readOnly,
    stage: box('.stage'),
    thumb: box('.mobilebar'),
  };
}

const browser = await chromium.launch({ executablePath: findChromium() });

/** One phone, one orientation, one set of assertions. */
async function run(label, viewport, screen) {
  console.log(`\n${label} ${viewport.width}x${viewport.height}`);
  const ctx = await browser.newContext({
    viewport, screen, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  /* WAIT FOR THE APP TO SAY IT IS READY, not for a number of seconds. A fixed six-second wait is
     the local machine's boot time; run against production over a real network and the first door
     is pressed before its handler exists, which reports as "the hub does not open" on a build
     where it does. bootDone() adds this class once the first frame has been drawn. */
  await page.waitForSelector('body.chart-ready', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const s = await page.evaluate(survey);

  is(s.mobile, 'the boot script calls this a phone');
  is(errs.length === 0, 'nothing throws on the way in', errs.slice(0, 2).join(' | '));

  /* THE PAGE DOES NOT SCROLL SIDEWAYS. On a phone that is not a smudge at the edge - it is a
     control nobody can reach, and the reason the toolbar budget is written down in mobile.css. */
  is(s.overflow <= 1, 'the page does not scroll sideways', `${s.overflow}px over`);
  is(s.scaled <= 1, 'the browser has not scaled the page down to fit it', `layout ${s.vw} on a ${s.vw - s.scaled} screen`);
  is(s.barOverflow <= 1, 'the toolbar fits without scrolling', `${s.barOverflow}px over`);

  /* THE CONTROLS A CHART IS DRIVEN BY, each a real target, and all of them on ONE row now.
   *
   * They used to be a toolbar across the top with the verbs on a second bar at the foot: 98
   * points of a 664-point screen spent on chrome before the chart got one, and the top row had
   * started clipping the instrument as controls were added to it. The reference for a phone is
   * TradingView's own app, which the owner sent - one row at the foot, instrument and interval
   * at its left, the verbs after them, and it SCROLLS. So the same three controls are moved
   * there (same elements, same ids) and the toolbar stands down.
   *
   * The tick is a chip rather than a stepper here: the minus and plus were seventy points of a
   * 390-point row for one step each, and the ladder they stepped through is a sheet one tap
   * below - which is checked further down, and is the better control on a phone because most
   * numbers between two rungs are not legal. */
  const target = viewport.height <= 500 ? 34 : 40;
  const big = (b, n) => is(b && b.w >= target - 1 && b.h >= target - 1, n,
    b ? `${b.w}x${b.h}, want ${target}` : 'not drawn');
  big(s.sym, 'the instrument is on the bar');
  big(s.period, 'the period is on the bar and names itself');
  big(s.tickVal, 'the tick is on the bar and names itself');
  is(!s.tickDown && !s.tickUp, 'and it is one chip, not a stepper eating the row',
    `${s.tickDown ? 'minus ' : ''}${s.tickUp ? 'plus' : ''} still drawn`);
  is(!s.bar || s.bar.h === 0, 'the top toolbar has stood down entirely',
    s.bar ? `${s.bar.h}px still there` : '');
  is(!s.more, 'the toolbar does not carry a third door to the menu');
  is(s.tickReadonly, 'the tick value opens the ladder rather than a keypad');

  /* THE VIEW BAR, which is how a phone answers "chart beside the liquidation feed". */
  is(!!s.tabs && s.tabs.h > 20, 'the view bar is drawn', s.tabs ? `${s.tabs.h}px tall` : 'absent');
  big(s.activeTab, 'the open view is a target');
  big(s.add, 'a new view is one tap away');
  big(s.menu, 'the menu is on the bar that is always drawn');
  is(!s.deskTabs, 'the desktop tab strip is not drawn as well');

  /* THE ACTION BAR, and that it is not sitting on the chart's own time axis. */
  big(s.barMore, 'the hub is at the thumb');
  big(s.barStyle, 'chart style is at the thumb');
  is(!!s.stage && !!s.thumb && s.stage.y + s.stage.h >= s.thumb.y + s.thumb.h - 2,
    'the stage reserves the room the action bar stands in',
    s.stage && s.thumb ? `stage ends ${s.stage.y + s.stage.h}, bar ends ${s.thumb.y + s.thumb.h}` : '');

  /* EVERY DOOR OPENS AND EVERY DOOR CLOSES. A surface you can reach and not leave is the whole
     of "I cannot navigate", and it is the one failure a screenshot never shows. */
  for (const [name, open] of [
    ['the hub', '.mobilebar [data-act="more"]'],
    ['chart style', '.mobilebar [data-act="style"]'],
    ['the period sheet', '#tfBtn'],
    ['the row-size ladder', '#tickVal'],
    ['the view menu', '.mtabs-add'],
  ]) {
    await page.locator(open).click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(450);
    const up = await page.locator('.msheet, .ctxmenu.sheet').count();
    if (!up) { bad(`${name} opens`); continue; }
    ok(`${name} opens`);
    /* THE THEME IS STILL FINDABLE. It had a button on the phone toolbar because "they can't
       change the theme, or don't know where" was a real report; the toolbar is gone, so the
       claim has to be made about the surface that answers it now. Two taps, both of them
       obvious ones, is what the reference does with it too. */
    if (name === 'the hub') {
      is(await page.locator('.msheet-row', { hasText: /^Theme/ }).count() > 0,
        'and the theme is a row in it');
    }
    /* A TAP NEAR THE TOP OF THE SCREEN, which is what a thumb does to dismiss a sheet - not a
       click on the centre of the backdrop, which is behind the sheet and would be testing
       whether Playwright can click through an element rather than whether the sheet closes. */
    await page.mouse.click(Math.round(viewport.width / 2), 30).catch(() => {});
    await page.waitForTimeout(450);
    is(await page.locator('.msheet, .ctxmenu.sheet').count() === 0, `${name} closes on a tap outside`);
  }

  /* BACK TO THE LIVE EDGE. The viewport allows a full screen of overscroll past the last bar,
     which is right - it is the room a drawing needs beyond the close - but on a phone the chart
     then reads as blank and the way back was three taps down a menu. */

  /* THE FLOATING PALETTE MOVES. "You can also spawn a toolbar favourite tool set on the chart, so
     the user can move that around" - the reference's own palette, which is what this one is
     modelled on. It had the grip and the favourites and could not be dragged, and a palette
     pinned to the left edge of a 390-point screen covers the left edge, which is where the oldest
     bars are. The grip does both jobs: drag it and the palette follows, tap it and it asks which
     tools live in it. Both are checked, because the whole trick is that they cannot be
     confused. */
  {
    await page.locator('.mobilebar [data-act="draw"]').first().click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(500);
    const railBox = () => page.evaluate(() => {
      const n = document.querySelector('.rail');
      if (!n) return null;
      const r = n.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top) };
    });
    const from = await railBox();
    const grip = await page.locator('.fav-grip').first().boundingBox().catch(() => null);
    if (!from || !grip) bad('the drawing palette is on screen');
    else {
      ok('the drawing palette is on screen');
      await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
      await page.mouse.down();
      await page.mouse.move(grip.x + grip.width / 2 + 90, grip.y + grip.height / 2 + 60, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(400);
      const to = await railBox();
      is(!!to && (Math.abs(to.x - from.x) > 20 || Math.abs(to.y - from.y) > 20),
        'and its grip drags it', to ? `${from.x},${from.y} -> ${to.x},${to.y}` : 'gone');
      is(await page.locator('.tp-root, .ctxmenu, .msheet').count() === 0,
        'a drag does not open the tool picker');
      await page.locator('.fav-grip').first().click({ timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(500);
      is(await page.locator('.tp-root, .ctxmenu, .msheet, .win').count() > 0,
        'and a tap on the same grip still does');
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(300);
      await page.locator('.mobilebar [data-act="draw"]').first().click({ timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(300);
    }
  }

  is(await page.locator('.mb-now').isVisible() === false, 'no Now chip while the chart is following');
  await page.evaluate(async () => {
    const cv = document.getElementById('chart');
    const ev = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch',
      clientX: x, clientY: y, isPrimary: true, buttons: type === 'pointerup' ? 0 : 1,
    }));
    ev('pointerdown', 180, 300);
    for (let i = 1; i <= 10; i++) { ev('pointermove', 180 + i * 12, 300); await new Promise((r) => setTimeout(r, 20)); }
    ev('pointerup', 300, 300);
  }).catch(() => {});
  await page.waitForTimeout(1200);
  is(await page.locator('.mb-now').isVisible(), 'the Now chip appears once the chart has left it');
  await page.locator('.mb-now').click({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(1500);
  is(await page.locator('.mb-now').isVisible() === false, 'and pressing it brings the chart back');

  /* BAR REPLAY DOES NOT BLOW OUT THE LAYOUT VIEWPORT. Its transport, speed picker, scrubber and
     clock summed to 610 points on a 390-point screen, and the consequence was not a clipped
     control: the layout viewport grew to hold them and the browser scaled the whole page to 64%,
     with the thumb bar rendering four hundred points below the bottom of the screen. One row
     overflowing, and every band, glyph and cell in the application went small. */
  await page.locator('.mobilebar [data-act="more"]').click({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.locator('.msheet-row', { hasText: 'Bar replay' }).click({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(2000);
  const rp = await page.evaluate(() => ({
    on: document.body.classList.contains('replay-on'),
    over: Math.max(document.documentElement.scrollWidth - window.innerWidth,
      window.visualViewport ? window.innerWidth - window.visualViewport.width : 0),
    thumb: getComputedStyle(document.querySelector('.mobilebar')).display,
  }));
  is(rp.on, 'bar replay starts');
  is(rp.over <= 1, 'replay does not push the page wider than the screen', `${rp.over}px over`);
  is(rp.thumb === 'none', 'the transport takes the thumb bar place rather than sitting under it');
  await page.locator('.rb-stop').click({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(1200);

  /* FULL SCREEN MEANS SOMETHING. Browser fullscreen on a phone hides the address bar and nothing
     else, and on iPhone the API does not exist at all - so this control did almost nothing on
     Android and literally nothing on iOS. It is the app's own immersive mode now, and the action
     bar stays, because a mode you can enter and not leave is a trap rather than a mode. */
  await page.locator('.mobilebar [data-act="full"]').click({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(900);
  const imm = await page.evaluate(() => ({
    on: document.body.classList.contains('immersive'),
    bar: getComputedStyle(document.querySelector('header.bar')).display,
    tabs: getComputedStyle(document.querySelector('#mtabs')).display,
    thumb: getComputedStyle(document.querySelector('.mobilebar')).display,
    stage: Math.round(document.querySelector('.stage').getBoundingClientRect().height),
  }));
  is(imm.on && imm.bar === 'none' && imm.tabs === 'none', 'full screen gives the chart the chrome back',
    JSON.stringify(imm));
  is(imm.thumb !== 'none', 'and leaves the way out on screen');
  await page.locator('.mobilebar [data-act="full"]').click({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(900);
  is(await page.evaluate(() => !document.body.classList.contains('immersive')), 'and pressing it again comes back');

  /* AND FROM A VIEW. The chart's toolbar and its action bar both stand down when a feed is on
     screen - correctly, since every verb on them is about a chart that is not - which for a
     while meant the theme, the shortcuts and the feedback form could not be reached at all
     without switching back to a chart tab first. */
  await page.locator('.mtabs-add').click({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.locator('.msheet-row', { hasText: 'News' }).first().click({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const onView = await page.evaluate(() => document.body.classList.contains('view-page'));
  is(onView, 'a view opens from the view bar');
  await page.locator('.mtabs-more').click({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(500);
  is(await page.locator('.msheet').count() > 0, 'the menu is reachable while a view is open');

  await ctx.close();
}

/* Portrait and landscape, from the same device: the screen's shorter side is what mobile-boot
   reads, and a context whose `screen` rotates with the viewport would not test the thing that
   was broken. */
await run('portrait', { width: 390, height: 844 }, { width: 390, height: 844 });
await run('landscape', { width: 844, height: 390 }, { width: 390, height: 844 });

await browser.close();
console.log(failed ? `\n${failed} phone check(s) failing` : '\nthe phone gets the phone, both ways up');
process.exit(failed ? 1 : 0);
