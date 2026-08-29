/* WHAT MOVING AROUND ACTUALLY COSTS, in frames.
 *
 *   node tools/_moveperf.mjs                    # against PORT (default 8099)
 *   PORT=8080 node tools/_moveperf.mjs
 *
 * "It feels cheap and glitchy when I move around" is not a taste report, it is a frame report, and
 * a screenshot cannot hold it. This drives a real drag and a real wheel zoom against a real
 * instrument and records:
 *
 *   - the rAF interval through each gesture: p50, p95, worst, and how many frames missed 60Hz
 *   - long tasks, which are the hitches you actually feel rather than the ones you can average away
 *   - how often the view's own scale re-buckets mid-gesture, because every re-bucket redraws every
 *     session at a new row height and that is a visible jump rather than a slow frame
 *
 * A gesture that averages well and stutters four times still feels broken, so the count of long
 * frames matters more here than the mean.
 */
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function findChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dirs = readdirSync(root)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(join(root, d))) {
      if (!sub.startsWith('chrome-')) continue;
      const exe = join(root, d, sub, 'chrome.exe');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no chromium');
}

/* HOST wins over PORT, so the same harness can be pointed at production - which is where the
   claim finally has to hold. */
const PORT = process.env.PORT ?? '8099';
const ORIGIN = process.env.HOST ?? `http://localhost:${PORT}`;
const TICK = process.argv[2] ?? '10';
const MODE = process.argv[3] ?? 'Delta Cluster';

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 120)));

/* THE OTHER END OF THE SAME QUESTION.
 *
 * The probe further down wraps the context from outside and records what the renderer ASKED for.
 * This one patches the prototype before any page script runs, so the context's own text snapper
 * binds it and it sees what actually reaches the canvas. Asked-vs-delivered in one run: the first
 * number is the size of the problem, the second is whether the fix is really in the chain. A fix
 * assumed to be running is not a fix. */
await page.addInitScript(() => {
  /* Runs in every context the page creates, some of which have no canvas at all - a throw here
     aborts the document's own scripts and the chart never boots. */
  if (typeof CanvasRenderingContext2D === 'undefined') return;
  try {
  const proto = CanvasRenderingContext2D.prototype;
  const original = proto.fillText;
  window.__delivered = { n: 0, off: 0 };
  proto.fillText = function counted(t, x, y, mw) {
    const m = this.getTransform();
    if (m.a && m.d && !m.b && !m.c) {
      const dx = x * m.a + m.e;
      const dy = y * m.d + m.f;
      window.__delivered.n++;
      if (Math.abs(dx - Math.round(dx)) > 1e-6 || Math.abs(dy - Math.round(dy)) > 1e-6) {
        window.__delivered.off++;
      }
    }
    return mw === undefined ? original.call(this, t, x, y) : original.call(this, t, x, y, mw);
  };
  } catch { /* measuring must never be the reason a page fails to load */ }
});

const url = `${ORIGIN}/chart.html?panel=p1&tick=${TICK}`
  + `&set=chart.clusterMode:${encodeURIComponent(MODE)}&set=chart.textMode:Bid-Ask`;
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('body.chart-ready', { timeout: 60_000 });
await page.waitForTimeout(4000);

/** Start recording frames, long tasks and scale changes. */
async function arm() {
  await page.evaluate(() => {
    window.__f = [];
    window.__long = [];
    window.__rungs = [];
    /* THE WORK IN THE FRAME, not the gap between frames. Headless Chromium has no vsync, so rAF
       intervals here are whatever the CPU allows - 0ms at idle - and say nothing about feel. What
       transfers to a real 60Hz screen is how long the callback occupies the main thread: over
       ~16ms and a real browser drops the frame. */
    if (!window.__wrapped) {
      window.__wrapped = true;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => raf((t) => {
        const a = performance.now();
        try { cb(t); } finally {
          const d = performance.now() - a;
          if (window.__f) window.__f.push(d);
        }
      });
    }
    /* HOW MANY GLYPHS THE RENDERER ASKS FOR AT A FRACTIONAL DEVICE POSITION.
       
       Wrapped OUTSIDE the context's own text snapper, so it sees the coordinate the renderer
       wanted before anything corrected it. That number is the size of the problem: every one of
       these is a label the rasteriser would re-render differently on the next frame, which is what
       crawling text during a pan actually is. After the snapper it is zero by construction, so one
       run measures both sides. */
    if (!window.__textProbe) {
      const cv = document.getElementById('chart');
      const c2 = cv && cv.getContext('2d');
      if (c2) {
        window.__textProbe = { asked: 0, off: 0 };
        const inner = c2.fillText;
        c2.fillText = function probed(t, x, y, mw) {
          const m = c2.getTransform();
          window.__textProbe.asked++;
          const dx = x * m.a + m.e;
          const dy = y * m.d + m.f;
          if (Math.abs(dx - Math.round(dx)) > 1e-6 || Math.abs(dy - Math.round(dy)) > 1e-6) {
            window.__textProbe.off++;
          }
          return mw === undefined ? inner.call(c2, t, x, y) : inner.call(c2, t, x, y, mw);
        };
      }
    }
    if (window.__textProbe) { window.__textProbe.asked = 0; window.__textProbe.off = 0; }
    if (window.__delivered) { window.__delivered.n = 0; window.__delivered.off = 0; }
    const tick = () => {
      const r = typeof window.__tpoRung === 'function' ? window.__tpoRung() : 0;
      const last = window.__rungs[window.__rungs.length - 1];
      if (last === undefined || last !== r) window.__rungs.push(r);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.__long.push(Math.round(e.duration));
      }).observe({ entryTypes: ['longtask'] });
    } catch { /* not every build exposes longtask */ }
  });
}

/** Stop and summarise. */
async function read(label) {
  const d = await page.evaluate(() => {
    /* Already durations, one per frame callback. */
    const g = window.__f.filter((x) => x > 0.05);
    const sorted = [...g].sort((a, b) => a - b);
    const at = (q) => sorted[Math.floor(sorted.length * q)] ?? 0;
    return {
      n: g.length,
      p50: at(0.5),
      p95: at(0.95),
      max: sorted[sorted.length - 1] ?? 0,
      over16: g.filter((x) => x > 16).length,
      over50: g.filter((x) => x > 50).length,
      long: window.__long.slice(),
      rungs: window.__rungs.length ? window.__rungs.length - 1 : 0,
      text: window.__textProbe ? { ...window.__textProbe } : null,
      delivered: window.__delivered ? { ...window.__delivered } : null,
    };
  });
  const pct = d.n ? ((d.over16 / d.n) * 100).toFixed(0) : '0';
  console.log(`  ${label.padEnd(12)} frames ${String(d.n).padStart(4)}   `
    + `p50 ${d.p50.toFixed(1).padStart(5)}ms  p95 ${d.p95.toFixed(1).padStart(6)}ms  `
    + `worst ${d.max.toFixed(0).padStart(4)}ms   over 16ms: ${String(d.over16).padStart(3)} (${pct}%)  `
    + `over 50ms: ${d.over50}`);
  if (d.long.length) {
    console.log(`  ${''.padEnd(12)} long tasks: ${d.long.slice(0, 12).join(', ')}`);
  }
  if (d.text && d.text.asked) {
    const pc = ((d.text.off / d.text.asked) * 100).toFixed(0);
    const dv = d.delivered && d.delivered.n
      ? `${d.delivered.off} of ${d.delivered.n} (${((d.delivered.off / d.delivered.n) * 100).toFixed(0)}%)`
      : 'not measured';
    console.log(`  ${''.padEnd(12)} glyphs: ASKED at a fractional device pixel ${d.text.off}/`
      + `${d.text.asked} (${pc}%)   DELIVERED fractional ${dv}`);
  }
  if (d.rungs) {
    console.log(`  ${''.padEnd(12)} the row scale re-bucketed ${d.rungs} time(s) mid-gesture`);
  }
  return d;
}

const box = await page.locator('#chart').boundingBox();
const cx = box.x + box.width * 0.7;
const cy = box.y + box.height * 0.5;

console.log(`\nmoving around: tick x${TICK}, ${MODE}, port ${PORT}\n`);

/* ---- a drag, the way a hand does it: not a straight line and not evenly spaced ---- */
await arm();
await page.mouse.move(cx, cy);
await page.mouse.down();
for (let i = 0; i < 60; i++) {
  await page.mouse.move(cx - i * 6, cy + Math.sin(i / 5) * 20);
}
await page.mouse.up();
await page.waitForTimeout(250);
await read('drag');

/* ---- a wheel zoom, which is where a re-bucket shows ---- */
await arm();
await page.mouse.move(cx, cy);
for (let i = 0; i < 20; i++) {
  await page.mouse.wheel(0, -120);
  await page.waitForTimeout(30);
}
await page.waitForTimeout(400);
await read('zoom in');

await arm();
for (let i = 0; i < 20; i++) {
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(30);
}
await page.waitForTimeout(400);
await read('zoom out');

/* ---- idle: whatever this costs, it costs for no reason at all ---- */
await arm();
await page.waitForTimeout(2000);
await read('idle');

if (errors.length) {
  console.log(`\n  page errors: ${errors.length}`);
  for (const e of errors.slice(0, 5)) console.log(`    ${e}`);
}
console.log('');
await browser.close();
