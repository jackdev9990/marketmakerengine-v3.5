import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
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
const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
await page.goto('http://localhost:8080/chart.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#boot', { state: 'detached', timeout: 60000 }).catch(() => {});
await page.waitForTimeout(3500);
console.log(JSON.stringify(await page.evaluate(() => {
  const probe = (font, feat) => {
    const c = document.createElement('canvas').getContext('2d');
    c.font = font;
    if (feat) c.fontVariantCaps = 'normal';
    return ['1111111111', '0000000000', '8888888888'].map((s) => Math.round(c.measureText(s).width * 100) / 100);
  };
  const dom = (css) => {
    const n = document.createElement('span');
    n.style.cssText = `position:absolute;visibility:hidden;white-space:pre;${css}`;
    document.body.appendChild(n);
    const w = ['1111111111', '0000000000', '8888888888'].map((s) => { n.textContent = s; return Math.round(n.getBoundingClientRect().width * 100) / 100; });
    n.remove();
    return w;
  };
  const cs = getComputedStyle(document.body);
  return {
    bodyFeatures: cs.fontFeatureSettings,
    bodyVariant: cs.fontVariantNumeric,
    domBody: dom(`font: ${cs.fontSize} ${cs.fontFamily}; font-feature-settings: ${cs.fontFeatureSettings};`),
    domPlain: dom("font: 12px 'Plex Sans';"),
    domTnum: dom("font: 12px 'Plex Sans'; font-variant-numeric: tabular-nums;"),
    canvasUi: probe('12px "Plex Sans"'),
    canvasTab: probe('12px "Plex Sans Tabular"'),
    canvasMono: probe('12px "Plex Mono"'),
  };
}), null, 1));
await browser.close();
