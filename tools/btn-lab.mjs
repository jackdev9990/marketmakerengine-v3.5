/* THE BUTTON LAB.
 *
 * Every pressable dialect this application owns, rendered side by side against the real
 * stylesheets, in every appearance, at rest and hovered. A toolbar that reads as hand-rolled is
 * never one bad button - it is fifteen buttons that each answered the same question differently,
 * and the only way to SEE that is to put them all in one column.
 *
 *   node tools/btn-lab.mjs OUTDIR [appearance ...]
 *
 * Hover is forced through CDP rather than by moving a mouse, so every row is in the same state in
 * the same frame. The page is served by intercepting a URL on the app's own origin, so the real
 * stylesheets load through the real cascade and nothing here is a copy that can drift.
 */
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no playwright chromium found');
}

const OUT = process.argv[2] ?? 'btn-lab';
const LIST = (process.argv.slice(3).length ? process.argv.slice(3) : ['tv', 'own', 'familiar'])
  .filter((a) => !a.startsWith('--'));
/* `--rev=<sha>` serves web/*.css out of a git revision while the running server serves today's
   markup, so a before/after pair differs only by the stylesheet under test. */
const REV = (process.argv.find((a) => a.startsWith('--rev=')) ?? '').slice(6);
const ORIGIN = process.env.LC_ORIGIN ?? 'http://localhost:8080';
mkdirSync(OUT, { recursive: true });

/* Each row is a name and one specimen. The classes are the app's own - nothing here is invented,
   so what the lab shows is what the product ships. */
const ROWS = [
  ['ctl (verb)', '<button class="ctl"><span class="lbl">Indicators</span></button>'],
  ['ctl.icon', '<button class="ctl icon">&#9679;</button>'],
  ['ctl.strong', '<button class="ctl strong">BTCUSD</button>'],
  ['ctl.dim', '<button class="ctl dim">bybit</button>'],
  ['ctl.tiny', '<button class="ctl tiny">&minus;</button>'],
  ['sym-group', '<span class="sym-group"><button class="ctl strong">BTCUSD</button><button class="ctl dim">bybit</button></span>'],
  ['tf-group', '<span class="tf-group"><span class="tf-quick"><button class="ctl tfq">1m</button><button class="ctl tfq on">15m</button><button class="ctl tfq">1h</button></span><button class="ctl tf-caret">&#9662;</button></span>'],
  ['stepper', '<span class="stepper"><span class="cap">Tick</span><button class="ctl tiny">&minus;</button><input class="val" type="number" value="100"><button class="ctl tiny">+</button></span>'],
  ['tfq', '<span class="tf-quick"><button class="ctl tfq">1m</button><button class="ctl tfq on">15m</button></span>'],
  ['toggles button', '<span class="toggles"><button>VWAP</button><button class="on">CVD</button></span>'],
  ['btn', '<button class="btn">Cancel</button>'],
  ['btn.ghost', '<button class="btn ghost">Skip</button>'],
  ['btn.primary', '<button class="btn primary">OK</button>'],
  ['btn.danger', '<button class="btn danger">Delete</button>'],
  ['chip', '<button class="chip">Auto</button> <button class="chip on">Fixed</button>'],
  ['rail button', '<span class="rail" style="width:auto;display:inline-flex"><button class="tool">&#9998;</button><button class="tool on">&#9998;</button></span>'],
  ['navbtn', '<span class="tabstrip-nav"><button class="navbtn">&#8592;</button><button class="navbtn on">&#8594;</button></span>'],
  ['tab', '<span class="tabs" style="border:0;padding:0"><button class="tab"><span class="tab-tf">5m</span><span class="tab-label">ETHUSDT</span></button><button class="tab on"><span class="tab-tf">15m</span><span class="tab-label">BTCUSD</span></button></span>'],
  ['sb-btn', '<button class="sb-btn">Add</button>'],
  ['button.sb', '<button class="sb"><b>Session</b></button>'],
  ['th-preset', '<button class="th-preset">Dark</button> <button class="th-preset on">TradingView</button>'],
  ['newtab-view', '<button class="newtab-view"><span class="newtab-name">Order book</span></button> <button class="newtab-view off"><span class="newtab-name">TPO</span></button>'],
  ['win-btn', '<span class="win-head" style="padding:0;border:0"><button class="win-btn">&minus;</button><button class="win-btn win-close">&times;</button></span>'],
  ['set-btn', '<button class="btn ghost set-btn">Reset all to defaults</button>'],
  ['dw-btn', '<button class="dw-btn">Line</button> <button class="dw-btn on">Ray</button>'],
  ['ip-pill', '<span class="ip-pills"><button class="ip-pill">Price</button><button class="ip-pill on">Volume</button></span>'],
  ['nw-chip', '<button class="nw-chip">All</button> <button class="nw-chip on">Macro</button>'],
  ['nw-segbtn', '<span class="nw-seg"><button class="nw-segbtn">Wire</button><button class="nw-segbtn on">Squawk</button></span>'],
  ['nw-srcbtn', '<button class="nw-srcbtn">Reuters</button> <button class="nw-srcbtn on">AP</button>'],
  ['cp-chip', '<button class="cp-chip" style="width:22px;background:#2962ff"></button>'],
  ['cp-btn', '<button class="cp-btn">Apply</button>'],
  ['rb-btn', '<button class="rb-btn">&#9654;</button>'],
  ['pp-btn', '<button class="pp-btn">Apply</button>'],
  ['pp-ibtn', '<button class="pp-ibtn">&#9998;</button>'],
  ['pp-addbtn', '<button class="pp-addbtn">+</button>'],
  ['pp-spinbtn', '<button class="pp-spinbtn">+</button>'],
  ['ot-btn', '<span class="ot-head"><button class="ot-btn">&#9673;</button> <button class="ot-btn on">&#9673;</button></span>'],
  ['fl-fbtn', '<button class="ctl fl-fbtn"><span class="fl-fbtn-label">Venue</span></button>'],
  ['fl-chip', '<button class="fl-chip">1m</button> <button class="fl-chip on">5m</button>'],
  ['up-pill', '<button class="up-pill">Update ready</button>'],
  ['-- disabled', '<button class="btn" disabled>Cancel</button> <button class="btn primary" disabled>OK</button> <button class="chip" disabled>Auto</button> <button class="ctl" disabled>Indicators</button> <button class="pp-btn" disabled>Apply</button>'],
  ['-- focused', '<button class="btn" id="focusme">Cancel</button> <button class="chip">Auto</button> <button class="ip-pill">Price</button>'],
];

const SHEETS = ['style', 'controls', 'windows', 'panel', 'panels', 'picker', 'news', 'period', 'objects',
  'replay', 'liqmap', 'hub', 'theme-tv', 'theme-familiar'];

const PAGE = `<!doctype html><html><head><meta charset="utf-8">
${SHEETS.map((s) => `<link rel="stylesheet" href="/${s}.css">`).join('')}
<style>
  body { padding: 18px 22px; background: var(--bg); }
  h1 { font: 600 13px var(--ui); color: var(--ink); margin: 0 0 14px; letter-spacing: .01em; }
  table { border-collapse: collapse; }
  td { padding: 7px 16px 7px 0; vertical-align: middle; }
  td.n { color: var(--ink-faint); font: 400 11px var(--mono); width: 140px; }
  .cell { display: inline-flex; align-items: center; gap: 5px; background: var(--panel); padding: 6px 9px; border-radius: 6px; }
</style></head><body>
<h1 id="t"></h1><table id="g"></table>
<script>
  const ROWS = __ROWS__;
  const g = document.getElementById('g');
  document.getElementById('t').textContent = 'Button lab - ' + (document.documentElement.dataset.appearance || 'base');
  for (const [name, html] of ROWS) {
    const tr = document.createElement('tr');
    const a = document.createElement('td'); a.className = 'n'; a.textContent = name;
    const b = document.createElement('td');
    const wrap = document.createElement('span'); wrap.className = 'cell'; wrap.innerHTML = html;
    b.append(wrap); tr.append(a, b); g.append(tr);
  }
</script></body></html>`;

const browser = await chromium.launch({ executablePath: findChromium() });
const report = [];
for (const appearance of LIST) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 1700 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  if (REV) {
    /* The dev server appends `?v=dev`, so a `*.css` glob matches nothing - match the PATH. */
    await ctx.route((url) => url.pathname.endsWith('.css'), (route) => {
      const name = new URL(route.request().url()).pathname.replace(/^\//, '');
      let body = null;
      try { body = execFileSync('git', ['show', `${REV}:web/${name}`], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { /* absent at that revision */ }
      if (process.env.LAB_DEBUG) console.log('  rev css', name, body === null ? 'ABSENT' : body.length);
      return body === null
        ? route.fulfill({ status: 404, body: '' })
        : route.fulfill({ status: 200, contentType: 'text/css; charset=utf-8', body });
    });
  }
  await page.route('**/__btnlab', (route) => route.fulfill({
    status: 200,
    contentType: 'text/html; charset=utf-8',
    body: (REV ? PAGE.replace(/href="\/([a-z-]+)\.css"/g, 'href="/$1.css?v=rev"') : PAGE)
      .replace('__ROWS__', JSON.stringify(ROWS)),
  }));
  await page.goto(`${ORIGIN}/__btnlab`, { waitUntil: 'networkidle' });
  /* After load, not before: documentElement does not exist yet when an init script runs, and a
     lab that silently shoots the base look three times is worse than no lab. */
  await page.evaluate((a) => {
    if (a) document.documentElement.dataset.appearance = a;
    else delete document.documentElement.dataset.appearance;
    document.getElementById('t').textContent = `Button lab - ${a || 'base'}`;
  }, appearance === 'base' ? '' : appearance);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, `lab-${appearance}-rest.png`), fullPage: true });

  const cdp = await ctx.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '.cell button, .cell input' });
  for (const nodeId of nodeIds) {
    await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] }).catch(() => {});
  }
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(OUT, `lab-${appearance}-hover.png`), fullPage: true });
  for (const nodeId of nodeIds) {
    await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] }).catch(() => {});
  }
  /* focus-visible needs a KEYBOARD focus - clicking a button focuses it without painting the
     ring, which is exactly why a broken focus ring survives every mouse-driven review. */
  await page.keyboard.press('Tab');
  await page.evaluate(() => { document.getElementById('focusme')?.focus({ focusVisible: true }); });
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(OUT, `lab-${appearance}-focus.png`), fullPage: true });

  /* A control the system forgot falls back to the BROWSER's own button face - a light plate in
     the middle of a dark tool. Nothing may reach the user styled by the user agent. */
  const naked = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('.cell button, .cell input')) {
      const bg = getComputedStyle(el).backgroundColor;
      const m = bg.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
      if (!m) continue;
      const [r, g, b] = [+m[1], +m[2], +m[3]];
      const a = m[4] === undefined ? 1 : +m[4];
      if (a > .02 && r > 180 && g > 180 && b > 180 && !el.getAttribute('style')) {
        out.push(`${el.className || el.tagName}  UA FACE ${bg}`);
      }
    }
    return out;
  });

  /* The census: anything still wearing a gradient body, a lit rim or a contact shadow. */
  const raised = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('.cell *')) {
      const cs = getComputedStyle(el);
      const grad = /gradient/.test(cs.backgroundImage || '');
      const sh = cs.boxShadow || '';
      /* A LIT RIM is the TOP edge only - `inset 0 1px 0` - which is how a raised face catches the
         light. An inset ring on all four sides, `inset 0 0 0 1px`, is a hairline, and it is the
         only way to draw one over an arbitrary colour: the swatch in a colour picker sits on
         whatever the user chose, so its edge has to be light on dark and dark on light at once.
         Same shape, opposite meaning, and the difference is which offsets are zero. */
      const rim = /inset/.test(sh) && /rgba?\(\s*255/.test(sh)
        && !sh.includes('0px 0px 0px 1px inset');
      /* A FLOATING surface is allowed elevation. The contact shadow this looks for is the one
         under a button sitting ON the page, pretending to be a physical object; a pill or a sheet
         that hovers over the page has genuinely left it, and a shadow is what says so - the same
         reason every menu in the product carries one. Judged by position, not by a roster. */
      const floats = cs.position === 'fixed' || cs.position === 'absolute';
      const drop = sh !== 'none' && !/inset/.test(sh) && !floats;
      if (!grad && !rim && !drop) continue;
      out.push(`${el.className || el.tagName}  ${grad ? 'GRADIENT ' : ''}${rim ? 'RIM ' : ''}${drop ? 'DROP' : ''}  ${sh.slice(0, 80)}`);
    }
    return out;
  });
  report.push(`## ${appearance}\n${raised.length ? raised.join('\n') : '(no raised faces)'}`);
  await ctx.close();
}
writeFileSync(join(OUT, 'raised-census.txt'), report.join('\n\n'));
console.log(report.join('\n\n'));
await browser.close();
