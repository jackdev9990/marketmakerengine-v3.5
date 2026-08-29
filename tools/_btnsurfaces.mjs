/* Shoot every surface that carries buttons, in one appearance, and report anything still wearing
 * a raised face. Usage: node tools/_btnsurfaces.mjs OUTDIR [appearance] */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
function findChromium(){const root=join(process.env.LOCALAPPDATA??'','ms-playwright');
const dirs=readdirSync(root).filter(d=>/^chromium-\d+$/.test(d)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]));
for(const d of dirs)for(const sub of readdirSync(join(root,d))){if(!sub.startsWith('chrome-'))continue;const e=join(root,d,sub,'chrome.exe');if(existsSync(e))return e;}throw new Error('no chromium');}
const OUT = process.argv[2]; const APP = process.argv[3] ?? 'tv';
mkdirSync(OUT, { recursive: true });
const PROBE = `(() => { const out=[],seen=new Set();
 for (const el of document.querySelectorAll('*')) { const cs=getComputedStyle(el);
  const bg=cs.backgroundImage||'', sh=cs.boxShadow||'';
  const grad=/gradient/.test(bg), inset=/inset/.test(sh), drop=sh&&sh!=='none'&&!/^inset/.test(sh);
  if(!grad&&!inset&&!drop) continue;
  const r=el.getBoundingClientRect(); if(r.width<4||r.height<4) continue;
  const k=el.tagName+'.'+el.className; if(seen.has(k)) continue; seen.add(k);
  out.push(el.tagName.toLowerCase()+'.'+String(el.className).slice(0,60)+'  shadow='+sh.slice(0,100)+(grad?('  grad='+bg.slice(0,70)):'')); }
 return out; })()`;
const b = await chromium.launch({ executablePath: findChromium() });
const ctx = await b.newContext({ viewport: { width: 1500, height: 940 }, deviceScaleFactor: 2 });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push(String(e)));
await p.goto(process.env.LC_ORIGIN ?? 'http://localhost:8080', { waitUntil: 'domcontentloaded' });
await p.evaluate(([k, a]) => {
  localStorage.setItem(k, JSON.stringify({ tabs: [{ name: 'BTCUSD', venue: 'bybit', symbol: 'BTCUSD', market: 'inverse', timeframe: '15m', tick: 100, date: null }], active: 0 }));
  const NAME = { tv: 'TradingView', familiar: 'Familiar', own: 'Own identity', win32: 'Win32', tvlight: 'TradingView Light' };
  localStorage.setItem('orderflow.appearance.v1', NAME[a] ?? 'TradingView');
  localStorage.setItem('orderflow.appearance.attr', a === 'win32' || a === 'own' ? 'own' : a === 'tvlight' ? 'tv' : a);
  if (a === 'tvlight') localStorage.setItem('orderflow.chromeLight', '1'); else localStorage.removeItem('orderflow.chromeLight');
}, ['orderflow.tabs.v2', APP]);
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForTimeout(8000);
const fr = () => p.frames().find(x => x.url().includes('chart.html'));
const f = p.frameLocator('iframe[src*="chart.html"]');
const found = {};
const shoot = async (name, loc) => { try { await loc.screenshot({ path: join(OUT, `${name}.png`) }); } catch (e) { console.log('shot fail', name, String(e).slice(0, 80)); } };
const sweep = async (name) => {
  found[name] = [...(await p.evaluate(PROBE)), ...(fr() ? await fr().evaluate(PROBE) : [])];
};
await shoot('01-bar', f.locator('.bar').first());
await shoot('02-tabs', p.locator('.tabs').first());
await sweep('chart');
/* settings window */
await f.locator('#settingsBtn').click(); await p.waitForTimeout(2500);
await shoot('03-settings', f.locator('.win').first()); await sweep('settings');
await p.keyboard.press('Escape'); await p.waitForTimeout(600);
/* appearance / theme presets live under the sun button */
await f.locator('#themeBtn').click(); await p.waitForTimeout(1800);
await shoot('04-theme', f.locator('.win, .menu, .ctx').first()); await sweep('theme');
await p.keyboard.press('Escape'); await p.waitForTimeout(600);
/* the symbol picker */
await f.locator('.sym-group .ctl.strong').first().click().catch(() => {});
await p.waitForTimeout(1800);
await shoot('05-picker', f.locator('.win, .cp-root, .pickwrap').first()); await sweep('picker');
await p.keyboard.press('Escape'); await p.waitForTimeout(600);
/* the new-tab tiles */
await p.locator('.tab-add').first().click().catch(() => {});
await p.waitForTimeout(2500);
await p.screenshot({ path: join(OUT, '06-newtab.png') }); await sweep('newtab');
writeFileSync(join(OUT, 'raised.txt'), Object.entries(found).map(([k, v]) => `## ${k}\n${v.join('\n') || '(none)'}`).join('\n\n'));
console.log(errs.length ? 'PAGEERROR ' + errs[0] : 'clean');
await b.close();
