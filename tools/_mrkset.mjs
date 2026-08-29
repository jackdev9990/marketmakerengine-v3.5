/* Shoot the MAIN settings window on its Auto-Markers pages. Working tool, not shipped. */
import { mkdirSync } from 'node:fs';
import { boot } from './_mrkdrive.mjs';

mkdirSync('_mrk', { recursive: true });
const { browser, page, errors } = await boot({ set: { 'markers.show': true }, width: 1500, height: 950 });

await page.mouse.move(700, 500);
await page.keyboard.press('s');
await page.waitForTimeout(1200);
await page.screenshot({ path: '_mrk/30-settings-open.png' });

const info = await page.evaluate(() => {
  const w = [...document.querySelectorAll('.win')].find((x) => x.querySelector('.set-root'));
  if (!w) return { err: 'no settings window', titles: [...document.querySelectorAll('.win-title')].map((t) => t.textContent) };
  return {
    title: w.querySelector('.win-title')?.textContent,
    tabs: [...w.querySelectorAll('.set-tabs button, .set-tab')].map((b) => b.textContent),
    navs: [...w.querySelectorAll('.set-nav button, .set-nav .nav-item, .set-nav li')].map((b) => b.textContent),
    rect: w.getBoundingClientRect().toJSON(),
  };
});
console.log(JSON.stringify(info, null, 1));

if (!info.err) {
  // click the Auto-Markers tab, then each left-nav page
  await page.evaluate(() => {
    const w = [...document.querySelectorAll('.win')].find((x) => x.querySelector('.set-root'));
    const t = [...w.querySelectorAll('.set-tabs button, .set-tab')].find((b) => /Auto-?Markers/i.test(b.textContent));
    if (t) t.click();
  });
  await page.waitForTimeout(700);
  await page.screenshot({ path: '_mrk/31-markers-tab.png' });

  const pages = await page.evaluate(() => [...document.querySelectorAll('.set-nav button, .set-nav .nav-item, .set-nav li')].map((b) => b.textContent));
  console.log('pages:', JSON.stringify(pages));
  for (const label of ['Day', 'Prev. Day', 'Settings', 'Last Price']) {
    const ok = await page.evaluate((l) => {
      const b = [...document.querySelectorAll('.set-nav button, .set-nav .nav-item, .set-nav li')].find((x) => x.textContent.trim() === l);
      if (b) { b.click(); return true; }
      return false;
    }, label);
    if (!ok) { console.log('missing page', label); continue; }
    await page.waitForTimeout(600);
    await page.screenshot({ path: `_mrk/32-${label.replace(/[^a-z]/gi, '')}.png` });
  }
}
await browser.close();
console.log(errors.length ? `ERRORS: ${errors.slice(0, 6).join(' | ')}` : 'no console errors');
