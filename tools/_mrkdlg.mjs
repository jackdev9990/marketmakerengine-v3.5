/* Open the Auto-Markers indicator window and shoot each of its pages. Working tool, not shipped. */
import { mkdirSync } from 'node:fs';
import { boot } from './_mrkdrive.mjs';

mkdirSync('_mrk', { recursive: true });
const { browser, page, errors } = await boot({ set: { 'markers.show': true }, width: 1500, height: 950 });

await page.evaluate(() => { location.hash = '#settings/mrkDay'; window.dispatchEvent(new HashChangeEvent('hashchange')); });
await page.waitForTimeout(1500);

const info = await page.evaluate(() => {
  const w = [...document.querySelectorAll('.win')].find((x) => x.querySelector('.set-page'));
  if (!w) return { err: 'no window' };
  return {
    title: w.querySelector('.win-title')?.textContent,
    nav: [...w.querySelectorAll('.set-navitem')].map((b) => b.textContent),
    rows: w.querySelectorAll('.fld').length,
  };
});
console.log(JSON.stringify(info, null, 1));

const shots = process.argv.slice(2).length ? process.argv.slice(2) : ['Markers', 'Day', 'Prev. day', 'Last price', 'Session, source'];
for (const label of shots) {
  const ok = await page.evaluate((l) => {
    const b = [...document.querySelectorAll('.set-navitem')].find((x) => x.textContent.trim() === l);
    if (!b) return false;
    b.click();
    return true;
  }, label);
  if (!ok) { console.log('missing page:', label); continue; }
  await page.waitForTimeout(500);
  await page.screenshot({ path: `_mrk/dlg-${label.replace(/[^a-z]/gi, '')}.png` });
}
await browser.close();
console.log(errors.length ? `ERRORS: ${errors.slice(0, 6).join(' | ')}` : 'no console errors');
