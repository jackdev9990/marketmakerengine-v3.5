/* Click the Auto Markers legend row and shoot its quick menu. Working tool, not shipped. */
import { boot } from './_mrkdrive.mjs';

const { browser, page, errors } = await boot({ set: { 'markers.show': true }, wait: 11000 });

/* The legend row is painted on the canvas, so it is hit by coordinate. Its own hit table puts
   "Auto Markers" under the OHLC lines at the top left; the gear sits at the row's left edge. */
const box = await page.evaluate(() => {
  const cv = document.querySelector('canvas');
  const r = cv.getBoundingClientRect();
  return { x: r.x, y: r.y };
});
// the legend rows start ~148px down in the 1500x950 layout; click the label, not the gear
/* The menu opens on pointerdown and the pointerup closes it again, so the shot is taken while
   the button is still down - which is also how a hand actually sees it. */
await page.mouse.move(100, 148);
await page.mouse.down();
await page.waitForTimeout(500);
await page.screenshot({ path: '_mrk/50-quickmenu.png' });

const menu = await page.evaluate(() => {
  const m = document.querySelector('.ctxmenu');
  if (!m) return null;
  return [...m.children].map((n) => (n.className.includes('sep') ? '---' : n.textContent.trim()));
});
console.log(menu ? menu.join('\n') : 'no menu opened');
await browser.close();
console.log(errors.length ? `ERRORS: ${errors.slice(0, 4).join(' | ')}` : 'no console errors');
