/* BARE IS FOR VIEWS, AND ONLY FOR VIEWS.
 *
 * A view cell - the liquidation map, the news feed, the flow feed - is a chart frame with the
 * toolbar, the rail and the tab strip stripped off, because those belong to a chart that owns its
 * tab rather than one embedded in a view. Hand that cell an instrument and it stops being a view,
 * so the chrome has to come back; leave it a view and the chrome must stay away.
 *
 * BOTH HALVES HAVE BEEN WRONG, a day apart, and each looks like the app is broken:
 *
 *   - A cell handed an instrument stayed bare for ever. The owner opened BTCUSD into what had
 *     been the liquidation map and got a chart with nothing at the top and nothing down the left,
 *     still wearing the map's mode, and no control on screen to change either - because the
 *     controls are exactly what bare removes.
 *   - The fix for that then un-bared the views themselves, because both cases arrive with
 *     `view=…&bare=1` on the URL and the first attempt read the in-memory tab, which falls back
 *     to a default BTCUSD record when a panel has never saved one. Every fresh map, feed and news
 *     cell came up with a chart toolbar over it.
 *
 * So both directions are checked, against the deployed site, on panel ids nothing else uses.
 *
 *   node tools/verify-bare.mjs [origin]
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ORIGIN = process.argv[2] ?? 'https://liquiditycharts.xyz';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
    for (const sub of readdirSync(join(root, d))) {
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  return null;
}

let failed = 0;
const check = (name, cond, detail) => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'}  ${name}${detail ? `  - ${detail}` : ''}`);
  if (!cond) failed++;
};

const browser = await chromium.launch({ executablePath: findChromium() ?? undefined });

/** Load one cell and report whether it ended up bare. `seed` writes this panel's tab record. */
async function cellState(url, panel, seed) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.goto(`${ORIGIN}/chart.html`, { waitUntil: 'domcontentloaded' });
  if (seed) {
    await page.evaluate(({ p, tabs }) => {
      localStorage.setItem(p === 'p1' ? 'orderflow.tabs.v2' : `orderflow.tabs.v2.${p}`,
        JSON.stringify({ tabs, active: 0 }));
    }, { p: panel, tabs: seed });
  }
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(6500);
  const out = await page.evaluate(() => ({
    bare: document.body.classList.contains('bare-chart'),
    chrome: !!document.getElementById('symBtn')?.offsetParent,
  }));
  await page.close();
  return out;
}

console.log('a view cell keeps its chrome off');
for (const view of ['liqmap', 'news', 'flows']) {
  const panel = `vbare-${view}`;
  const s = await cellState(`${ORIGIN}/chart.html?bare=1&panel=${panel}&view=${view}`, panel, null);
  check(`${view} boots bare`, s.bare && !s.chrome, JSON.stringify(s));
}

console.log('\na cell holding a chart gets its chrome back');
{
  const panel = 'vbare-handed';
  /* What a handed-over cell looks like on disk: the layout still says `view`, the tab does not. */
  const s = await cellState(
    `${ORIGIN}/chart.html?bare=1&panel=${panel}&view=liqmap`,
    panel,
    [{ venue: 'bybit', symbol: 'BTCUSD', market: 'inverse perp', timeframe: '15m', tick: 10, name: '' }],
  );
  check('a saved chart tab un-bares the cell', !s.bare && s.chrome, JSON.stringify(s));
}

await browser.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nbare is for views, and only for views');
process.exit(failed ? 1 : 0);
