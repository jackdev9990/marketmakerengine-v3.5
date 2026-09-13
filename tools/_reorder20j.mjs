/* 20j: tab reorder by long press + the syncLiqMode heat restore.
 * mobile-chrome.js gets the drag; app.js gets the onReorder handler. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
let ok = 0;

/* ---------------------------------------------------------------- mobile-chrome.js */
{
  const P = dir + '../web/lib/mobile-chrome.js';
  let t = readFileSync(P, 'utf8');
  const once = (s) => { const n = t.split(s).length - 1; if (n !== 1) throw new Error(`mc marker x${n}: ${s.slice(0, 60)}`); };

  const CLICK = "    b.addEventListener('click', () => { if (i !== state.active) handlers.onSelect(i); });";
  once(CLICK);
  t = t.replace(CLICK, `    wireTabReorder(b, i, scroller, state, handlers);
    b.addEventListener('click', () => {
      /* A drop fires a click too - the drag ate the gesture, the switch must not have it. */
      if (reorder.sup) return;
      if (i !== state.active) handlers.onSelect(i);
    });`);

  const ANCHOR = "/* A chart tab's label.";
  once(ANCHOR);
  const HELPER = `/* 20j, REORDER BY LONG PRESS. The owner asked for drag and drop "but only the square tabs at
 * the top" - and the strip is exactly that. Hold a tab still for 280ms and it lifts; slide it
 * past a neighbour and the neighbour slots aside; let go and the order is saved through
 * handlers.onReorder. A tap never arms the drag (it arms on a still hold, so taps and the
 * strip's own scroll keep every gesture they had), the active tab's cross is a close button
 * and not a handle, and the drop swallows the click a lifted finger would fire through the
 * button behind it. */
const reorder = { sup: false };

function wireTabReorder(b, i, scroller, state, handlers) {
  if (state.tabs.length < 2 || typeof handlers.onReorder !== 'function') return;
  let sx = 0, sy = 0, pid = -1, timer = 0, live = false, rects = null, to = i;

  const measure = () => {
    rects = [...scroller.children].map((n) => ({ n, x: n.offsetLeft, w: n.offsetWidth }));
  };
  /* Where original index k sits once the dragged tab is imagined at slot \`to\`: everything
     between its home and its target steps over by one slot. */
  const slotOf = (k) => (k > i && k <= to ? k - 1 : k < i && k >= to ? k + 1 : k);

  const lift = (e) => {
    live = true;
    pid = e.pointerId;
    try { b.setPointerCapture(pid); } catch { /* the drag works uncaptured too */ }
    measure();
    to = i;
    scroller.style.overflow = 'hidden';   /* the strip's own scroll stands down while a tab is up */
    b.classList.add('mtab-drag');
    pulse(18);
  };
  const drop = () => {
    if (!live) return;
    live = false;
    clearTimeout(timer);
    scroller.style.overflow = '';
    for (const r of rects || []) r.n.style.transform = '';
    b.classList.remove('mtab-drag');
    if (to !== i) {
      reorder.sup = true;
      setTimeout(() => { reorder.sup = false; }, 150);
      handlers.onReorder(i, to);
    }
  };

  b.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.mtab-x')) return;   /* the cross closes the tab; it is not a handle */
    pid = e.pointerId; sx = e.clientX; sy = e.clientY;
    clearTimeout(timer);
    timer = setTimeout(() => lift(e), 280);
  });
  b.addEventListener('pointermove', (e) => {
    if (!live) {
      if (e.pointerId === pid && (Math.abs(e.clientX - sx) > 9 || Math.abs(e.clientY - sy) > 9)) clearTimeout(timer);
      return;
    }
    if (e.pointerId !== pid) return;
    const dx = e.clientX - sx;
    b.style.transform = \`translateX(\${dx}px) scale(1.07)\`;
    /* The lifted tab's centre against every slot but its own: a crossing hands the slot over
       and the neighbours re-slot around it. The slot rectangles are the strip at rest - the
       neighbours' own slides are only costume, the slots are the arithmetic. */
    const me = rects[i];
    const centre = me.x + me.w / 2 + dx;
    let changed = false;
    for (let s = 0; s < rects.length; s++) {
      if (s === to) continue;
      const r = rects[s];
      if (centre >= r.x && centre < r.x + r.w) { to = s; changed = true; break; }
    }
    if (changed) {
      for (let k = 0; k < rects.length; k++) {
        if (k === i) continue;
        const r = rects[slotOf(k)];
        rects[k].n.style.transform = \`translateX(\${r.x - rects[k].x}px)\`;
      }
    }
  });
  b.addEventListener('pointerup', drop);
  b.addEventListener('pointercancel', drop);
}

/* A chart tab's label.`;
  t = t.replace(ANCHOR, HELPER);
  writeFileSync(P, t);
  ok++;
}

/* ------------------------------------------------------------------------ app.js */
{
  const P = dir + '../web/app.js';
  let t = readFileSync(P, 'utf8');
  const once = (s) => { const n = t.split(s).length - 1; if (n !== 1) throw new Error(`app marker x${n}: ${s.slice(0, 60)}`); };

  const RENAME = `    onRename(i, name) {
      TABS.tabs[i].name = name;
      saveTabs(TABS, PANEL);
      paintTabs();
    },`;
  once(RENAME);
  t = t.replace(RENAME, RENAME + `
    /* 20j, the drop half of the long-press reorder: splice the order and keep the active index
       pointing at the same TAB - moving it with the tab when the dragged one was active, and
       shifting it one slot when the dragged tab jumped over it. No state reload: which tab is
       RUNNING has not changed, only where it sits in the strip. */
    onReorder(from, to) {
      if (from === to || from < 0 || to < 0 || from >= TABS.tabs.length || to >= TABS.tabs.length) return;
      const [moved] = TABS.tabs.splice(from, 1);
      TABS.tabs.splice(to, 0, moved);
      if (TABS.active === from) TABS.active = to;
      else {
        if (from < TABS.active) TABS.active -= 1;
        if (to <= TABS.active) TABS.active += 1;
      }
      saveTabs(TABS, PANEL);
      paintTabs();
    },`);
  writeFileSync(P, t);
  ok++;
}

console.log('reorder patches applied to', ok, 'files');
