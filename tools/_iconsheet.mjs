/* A contact sheet of the drawing family at the size the rail actually calls it, so the set can be
 * LOOKED at as a set rather than one glyph at a time.
 *   node tools/_iconsheet.mjs           (needs a server; writes _icons/sheet.png)
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DRAW_ICONS, DRAW_BOX } from '../web/lib/draw-icons.js';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) for (const sub of readdirSync(join(root, d))) {
    if (!sub.startsWith('chrome-')) continue;
    const exe = join(root, d, sub, 'chrome.exe');
    if (existsSync(exe)) return exe;
  }
  throw new Error('no chromium');
}

mkdirSync('_icons', { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1040, height: 900 }, deviceScaleFactor: 2 });
await page.setContent(`<!doctype html><meta charset="utf-8">
<style>
  body { margin:0; background:#131316; color:#8b8b93; font:11px/1.2 system-ui; padding:16px; }
  .grid { display:grid; grid-template-columns:repeat(8, 1fr); gap:14px 8px; }
  .cell { text-align:center; }
  .box { display:grid; place-items:center; height:36px; }
  svg { fill:#d4d4d8; }
  .n { margin-top:4px; font-size:9px; opacity:.7; overflow:hidden; }
</style>
<div class="grid" id="g"></div>
<script>
  const icons = ${JSON.stringify(DRAW_ICONS)};
  const box = ${JSON.stringify(DRAW_BOX)};
  const g = document.getElementById('g');
  for (const [name, parts] of Object.entries(icons)) {
    const d = document.createElement('div');
    d.className = 'cell';
    d.innerHTML = '<div class="box"><svg width="28" height="28" viewBox="' + box + '">'
      + parts.map((p) => '<path d="' + p + '"/>').join('') + '</svg></div>'
      + '<div class="n">' + name + '</div>';
    g.appendChild(d);
  }
</script>`);
await page.waitForTimeout(300);
await page.screenshot({ path: '_icons/sheet.png', fullPage: true });
await browser.close();
console.log('_icons/sheet.png');
