/* Icon build: render the logo SVG at 256px with transparent ground, then wrap the PNG into a
 * valid .ico container (ICONDIR + one ICONDIRENTRY with a PNG payload - the format modern
 * Windows reads natively). Output: app.ico next to this script. */
import { chromium } from 'playwright-core';
import { readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
const exe = join(root, dir, readdirSync(join(root, dir)).find((s) => s.startsWith('chrome-')), 'chrome.exe');

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect x="8" y="8" width="240" height="240" rx="52" fill="#101620"/>
  <rect x="8" y="8" width="240" height="240" rx="52" fill="none" stroke="rgba(255,255,255,.09)" stroke-width="3"/>
  <rect x="52" y="104" width="34" height="94" rx="5" fill="#26a69a"/>
  <rect x="66" y="58" width="6" height="140" fill="#26a69a"/>
  <rect x="112" y="66" width="34" height="112" rx="5" fill="#ef5350"/>
  <rect x="126" y="40" width="6" height="158" fill="#ef5350"/>
  <rect x="172" y="122" width="34" height="76" rx="5" fill="#26a69a"/>
  <rect x="186" y="88" width="6" height="128" fill="#26a69a"/>
  <rect x="40" y="176" width="176" height="5" rx="2.5" fill="#d0a05a"/>
</svg>`;

const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: 280, height: 280 }, deviceScaleFactor: 1 });
await page.setContent(`<body style="margin:0;background:transparent">${SVG}</body>`);
const el = await page.$('svg');
const png = await el.screenshot({ omitBackground: true });
await browser.close();

// PNG -> ICO: 6-byte header, 16-byte directory entry (0 = 256px), then the raw PNG bytes.
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(1, 4);
const entry = Buffer.alloc(16);
entry[0] = 0; entry[1] = 0; entry[2] = 0; entry[3] = 0;      // 256 wide/tall, no palette
entry.writeUInt16LE(1, 4); entry.writeUInt16LE(32, 6);       // planes, bpp
entry.writeUInt32LE(png.length, 8); entry.writeUInt32LE(22, 12);
writeFileSync(join(here, 'app.ico'), Buffer.concat([header, entry, png]));
console.log('app.ico written,', png.length, 'byte png');
