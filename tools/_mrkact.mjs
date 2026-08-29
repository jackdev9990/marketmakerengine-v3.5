/* Do the buttons in the Auto-Markers window actually do anything? */
import { boot } from './_mrkdrive.mjs';

const { browser, page, errors } = await boot({ set: { 'markers.show': true }, wait: 11000 });
const read = () => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('orderflow.settings.v7'));
  return {
    show: s.markers.show,
    day: s.mrkDay.enable, month: s.mrkMonth.enable,
    dayPoc: s.mrkDay.poc, dayHigh: s.mrkDay.high, dayVwap: s.mrkDay.vwap,
  };
});

await page.evaluate(() => { location.hash = '#settings/mrk'; window.dispatchEvent(new HashChangeEvent('hashchange')); });
await page.waitForTimeout(1500);
console.log('before   ', JSON.stringify(await read()));

const clickBtn = (text) => page.evaluate((t) => {
  const b = [...document.querySelectorAll('.set-btn')].find((x) => x.textContent.includes(t));
  if (!b) return false;
  b.click();
  return true;
}, text);

for (const [label, name] of [['Swing', 'swing'], ['Value areas only', 'value'], ['Day trading', 'intraday'], ['Clear every level', 'none']]) {
  const ok = await clickBtn(label);
  await page.waitForTimeout(500);
  console.log(`${ok ? 'clicked' : 'MISSING'} ${name.padEnd(9)}`, JSON.stringify(await read()));
}

/* Manage Sessions lives on the last page and opens a window this module does not own. */
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.set-navitem')].find((x) => x.textContent.trim() === 'Session, source');
  if (b) b.click();
});
await page.waitForTimeout(400);
const before = await page.evaluate(() => document.querySelectorAll('.win').length);
await clickBtn('Manage Sessions');
await page.waitForTimeout(900);
const after = await page.evaluate(() => ({
  wins: document.querySelectorAll('.win').length,
  titles: [...document.querySelectorAll('.win-title')].map((t) => t.textContent),
}));
console.log(`Manage Sessions: windows ${before} -> ${after.wins}  ${after.titles.join(' | ')}`);
await page.screenshot({ path: '_mrk/pass/sessions.png' });
await browser.close();
console.log(errors.length ? `ERRORS: ${errors.slice(0, 4).join(' | ')}` : 'no console errors');
