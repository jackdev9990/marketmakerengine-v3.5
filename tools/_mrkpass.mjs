/* Visual pass over the finished Auto-Markers: chart, every dialog page, desktop and phone. */
import { mkdirSync } from 'node:fs';
import { boot } from './_mrkdrive.mjs';

mkdirSync('_mrk/pass', { recursive: true });

const PAGES = ['Markers', 'Last price', 'Day', 'Prev. day', 'Week', 'Prev. week', 'Month', 'Prev. month', 'Session, source'];

async function pass(label, width, height) {
  const set = { 'markers.show': true };
  const { browser, page, errors } = await boot({ set, width, height, wait: 11000 });
  await page.screenshot({ path: `_mrk/pass/${label}-chart.png` });

  await page.evaluate(() => { location.hash = '#settings/mrkDay'; window.dispatchEvent(new HashChangeEvent('hashchange')); });
  await page.waitForTimeout(1500);
  for (const name of PAGES) {
    const ok = await page.evaluate((l) => {
      const b = [...document.querySelectorAll('.set-navitem')].find((x) => x.textContent.trim() === l);
      if (!b) return false;
      b.click();
      return true;
    }, name);
    if (!ok) { console.log(`${label}: missing page ${name}`); continue; }
    await page.waitForTimeout(400);
    await page.screenshot({ path: `_mrk/pass/${label}-${name.replace(/[^a-z]/gi, '')}.png` });
  }

  /* Every page must render at least one control and no "not in settings tree" gap. */
  const audit = await page.evaluate(() => {
    const out = [];
    for (const b of [...document.querySelectorAll('.set-navitem')]) {
      b.click();
      const page_ = document.querySelector('.set-page');
      out.push({
        page: b.textContent.trim(),
        rows: page_.querySelectorAll('.fld').length,
        missing: page_.querySelectorAll('.set-missing').length,
        disabled: page_.querySelectorAll('.fld-disabled').length,
      });
    }
    return out;
  });
  for (const a of audit) {
    const bad = a.missing > 0 || a.rows === 0;
    console.log(`${bad ? 'FAIL' : ' ok '} ${label} ${a.page.padEnd(14)} rows ${String(a.rows).padStart(2)}  missing ${a.missing}  dimmed ${a.disabled}`);
  }
  await browser.close();
  console.log(errors.length ? `${label} ERRORS: ${errors.slice(0, 4).join(' | ')}` : `${label}: no console errors`);
}

await pass('desktop', 1500, 950);
await pass('phone', 390, 844);
