/* Right-click context menu and settings dialogs.
 *
 * The menu structure is Exocharts' documented one (their "Context menu" article), reproduced group
 * for group and entry for entry so the muscle memory transfers. Every toggle is bound to a real
 * field in the settings tree - there are no decorative entries.
 *
 * Dialogs are GENERATED from the settings tree, so a setting cannot appear without a value behind
 * it, and cannot be added without showing up here.
 */

import { saveSettings, TIMEFRAMES } from './settings.js';
import { openWindow, closeWindow } from './window.js';
import { lucideHTML, lucide as lucideEl } from './icons.js';
import { PHONE, softFocus } from './device.js';

let openEl = null;
/* THE SAME MENU, AS A SHEET, ON A PHONE.
 *
 * A context menu is a rectangle placed at a point, which is a mouse's grammar: the pointer is
 * already where the menu should appear and the rows only have to be big enough to hit with a
 * one-pixel arrow. On a phone neither half holds. The rows come out at 30 points, the rectangle
 * is placed at wherever the control happens to be - which for a control the phone toolbar does
 * not draw is the top-left corner, over the toolbar - and there is nothing to dismiss it with
 * except a tap somewhere that is not on it.
 *
 * So on a phone the same entries are drawn as a bottom sheet, with the same rows, the same ticks
 * and the same actions. Not a second menu: `sheet` is a class, the rest of this function is
 * unchanged, and every caller keeps its contract. */
let menuBack = null;

/* A menu must not be closed by the very click that opened it.
 *
 * The opener's handler runs while the event is still bubbling, so by the time that same click
 * reaches the document listener below, openEl is set and the target - the button - is not inside
 * the menu. Every menu therefore opened and closed in one event, and the only reason this was not
 * obvious everywhere is that the right-click menus are opened by contextmenu rather than click.
 * Tapping a rail button did nothing at all, forever.
 *
 * Armed on the next macrotask, which is after the current event has finished bubbling. The colour
 * picker already did this for its own outside-click listener; this is the same rule, applied where
 * every menu in the application can benefit from it. */
let armed = false;
let armTimer = 0;
function arm() {
  armed = false;
  clearTimeout(armTimer);
  armTimer = setTimeout(() => { armed = true; }, 0);
}

export function closeMenus() {
  if (menuBack) { menuBack.remove(); menuBack = null; }
  if (openEl) {
    openEl.remove();
    openEl = null;
    armed = false;
    clearTimeout(armTimer);
  }
  // submenus are appended to the body rather than nested inside their parent
  document.querySelectorAll('.ctxsub').forEach((n) => n.remove());
}

/* Registered only where there is a document to register on. A gate that imports a panel in node -
   the settings tree, the cluster renderer, the control audit - reaches this module transitively,
   and a module-scope listener turns that into `document is not defined` in a check about
   something else entirely. See the same guard in window.js. */
const onDocument = (type, fn) => {
  if (typeof document !== 'undefined') document.addEventListener(type, fn);
};

onDocument('click', (e) => {
  if (!openEl || !armed) return;
  if (openEl.contains(e.target)) return;
  if (e.target.closest && e.target.closest('.ctxsub')) return; // a click IN a submenu is not outside
  closeMenus();
});
/* Escape closes the context menu. Windows handle their own Escape, topmost first, so the two do
 * not fight over the same key. */
onDocument('keydown', (e) => {
  if (e.key === 'Escape' && openEl) closeMenus();
});

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* ------------------------------------------------------------ context menu */

/* The reference tool's right-click menu is SHORT - about a dozen root entries - with the long
 * lists folded into submenus. A flat menu of forty toggles is faster to write and slower to use:
 * you read every line to find one. Three groups do the folding: Show (chart furniture),
 * Indicators (what is plotted) and Data (what is on disk).
 *
 * Entries that perform an action rather than set a state are drawn in amber, as the reference
 * draws them, because nothing checks back to confirm they happened.
 */

/* The chart's right-click menu.
 *
 * Ordered the way the charting tool most people arrive from orders it, because a context menu is
 * muscle memory - nobody reads one after the first week, they aim at where the entry was. So: the
 * view verb first, then what you can TAKE from the point you clicked, then what you can PUT
 * there, then the structural lists, then settings at the foot.
 *
 * The Exocharts half survives as the two submenus. Show is chart furniture and Data is where the
 * bars came from - both are genuinely lists of many small things, which is what a submenu is for,
 * and neither has an equivalent in the other tool.
 *
 * Entries carrying `dyn` are rewritten per open with the price under the pointer, because "Add
 * alert at 72,514.1" is a different offer from "Add alert here": one of them tells you what will
 * happen before you commit to it.
 */
const ROOT_MENU = [
  { label: 'Reset chart view', action: 'resetScale', accel: 'Alt R', icon: 'reset' },
  { label: 'Reload chart', action: 'reload', accel: 'Ctrl R', icon: 'reload' },
  { sep: true },
  { label: 'Copy price', action: 'copyPrice', dyn: 'copyPrice', icon: 'copy' },
  { sep: true },
  { label: 'Add alert', action: 'addAlert', dyn: 'addAlert', tone: 'act', icon: 'alert' },
  { label: 'Replay from here', action: 'replayHere', tone: 'act', icon: 'replay' },
  { sep: true },
  { label: 'Show', sub: 'show', icon: 'eye' },
  /* The big searchable window, not a submenu. A forty-line hover submenu is the thing the
   * searchable window exists to replace. */
  { label: 'Indicators…', action: 'indicatorsMenu', icon: 'indicators' },
  { label: 'Data', sub: 'data', icon: 'data' },
  { sep: true },
  { label: 'Object tree', action: 'objects', accel: '/', icon: 'tree' },
  { label: 'Remove drawings', action: 'clearDrawings', dyn: 'clearDrawings', danger: true, icon: 'remove' },
  { sep: true },
  /* The BROWSER at its front page. 'chart' is also the name of the settings GROUP that holds
     the cluster fields, so passing it jumped the dialog to Cluster - "why does chart settings
     open cluster?" Passing nothing opens the main window where it last stood, front page
     first time. */
  { label: 'Chart Settings…', dialog: '', icon: 'settings' },
];

/* THE MENU ICONS - the TC2000 grammar the owner asked for by name (2026-10-02: "make the icons
 * more like this ... TC two thousand. I don't know what they use"). What TC2000 uses is not a
 * library - it is a proprietary set of small FULL-COLOUR 16px glyphs, one per row, Windows-menu
 * style. The open sets that match the vibe are either licensed (Icons8's Windows pack) or
 * emoji-shaped (Fluent Emoji), and the design law already bans emoji-as-UI - so these are drawn
 * here: flat, exactly 16px, in a fixed palette that reads on the dark menu and on a light one.
 * Green #22c55e and red #e5484d for what does and undoes, blues #5b9bd5/#62bfed for data and
 * views, tan #c9a227/#e8b339 for values and alerts, grey #8a8f98 for furniture.
 *
 * They are DECORATIVE, deliberately: the words carry the meaning, the colour is the scan aid -
 * which is why they are not themed. A theme that repainted the bell grey would take the scan
 * aid away without replacing it. */
const CICONS = {
  reset: '<svg viewBox="0 0 16 16"><path d="M13.5 8a5.5 5.5 0 1 1-1.7-3.95" fill="none" stroke="#8a97a8" stroke-width="1.8" stroke-linecap="round"/><path d="M14 1.6v3.2h-3.2z" fill="#8a97a8"/></svg>',
  reload: '<svg viewBox="0 0 16 16"><path d="M2.5 8a5.5 5.5 0 0 1 9.6-3.6" fill="none" stroke="#5b9bd5" stroke-width="1.8" stroke-linecap="round"/><path d="M13.5 8a5.5 5.5 0 0 1-9.6 3.6" fill="none" stroke="#8ab4f8" stroke-width="1.8" stroke-linecap="round"/><path d="M12.6 1.6v3.2H9.4z" fill="#5b9bd5"/><path d="M3.4 14.4v-3.2h3.2z" fill="#8ab4f8"/></svg>',
  copy: '<svg viewBox="0 0 16 16"><rect x="5.5" y="1.5" width="9" height="9" rx="1" fill="#d9a441"/><rect x="1.5" y="5.5" width="9" height="9" rx="1" fill="#8a8f98" stroke="#5c5f66" stroke-width=".8"/></svg>',
  alert: '<svg viewBox="0 0 16 16"><path d="M8 1.5c-2.5 0-4 1.9-4 4.5v2.6L2.4 11h11.2L12 8.6V6c0-2.6-1.5-4.5-4-4.5z" fill="#e8b339" stroke="#8a5a00" stroke-width=".8"/><path d="M6.4 12.6a1.6 1.6 0 0 0 3.2 0" fill="none" stroke="#8a5a00" stroke-width="1"/></svg>',
  replay: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.4" fill="none" stroke="#3a8f5c" stroke-width="1.4"/><path d="M6.4 5l5 3-5 3z" fill="#22c55e"/></svg>',
  eye: '<svg viewBox="0 0 16 16"><path d="M1.5 8s2.6-4.4 6.5-4.4S14.5 8 14.5 8 11.9 12.4 8 12.4 1.5 8 1.5 8z" fill="#62bfed" opacity=".3" stroke="#4aa6cc" stroke-width=".9"/><circle cx="8" cy="8" r="2" fill="#1f6f9c"/></svg>',
  indicators: '<svg viewBox="0 0 16 16"><path d="M1.5 1.5v13h13" fill="none" stroke="#8a8f98" stroke-width="1.2"/><path d="M3.4 10.8l3.2-3.8 2.9 2.4 4.1-5" fill="none" stroke="#22c55e" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  data: '<svg viewBox="0 0 16 16"><ellipse cx="8" cy="3.4" rx="6" ry="2" fill="#8ab4f8"/><path d="M2 3.4v9.2c0 1.1 2.7 2 6 2s6-.9 6-2V3.4" fill="#5b8def" opacity=".5"/><path d="M2 8c0 1.1 2.7 2 6 2s6-.9 6-2" fill="none" stroke="#2f5b9e" stroke-width=".9"/></svg>',
  tree: '<svg viewBox="0 0 16 16"><rect x="1.5" y="1.5" width="5" height="3.4" fill="#9aa4ad"/><rect x="9.5" y="11" width="5" height="3.4" fill="#9aa4ad"/><rect x="9.5" y="5.4" width="5" height="3.4" fill="#7f8fa6"/><path d="M4 4.9v8.2h5.5M4 7.1h5.5" fill="none" stroke="#7f8fa6" stroke-width="1.1"/></svg>',
  remove: '<svg viewBox="0 0 16 16"><path d="M3.2 3.2l9.6 9.6M12.8 3.2l-9.6 9.6" stroke="#e5484d" stroke-width="2.2" stroke-linecap="round"/></svg>',
  settings: '<svg viewBox="0 0 16 16"><path d="M2 4.2h12M2 8h12M2 11.8h12" stroke="#8a8f98" stroke-width="1.5"/><circle cx="5.2" cy="4.2" r="1.9" fill="#c9a227"/><circle cx="10.8" cy="8" r="1.9" fill="#c9a227"/><circle cx="6.8" cy="11.8" r="1.9" fill="#c9a227"/></svg>',
};

/* Chart furniture: every entry is a boolean about what is drawn AROUND the data. */
const SHOW_MENU = [
  /* First, because it is the one the owner reaches for - the symbol+venue ghost behind the
     price (BTCUSD Bybit) is exactly what a screenshot for the feed does not want. */
  { label: 'Watermark', path: 'chart.showWatermark' },
  { label: 'Show main chart', path: 'chart.showMainChart' },
  { label: 'Short numbers', path: 'chart.shortNumbers' },
  { sep: true },
  { label: 'Show session marks', path: 'grid.showSessionMarks' },
  { label: 'UTC+00 markers', path: 'markers.utcDayLabel' },
  { sep: true },
  { label: 'Show X grid', path: 'grid.showXGrid' },
  { label: 'Show Y grid', path: 'grid.showYGrid' },
  { label: 'Show CrossHair', path: 'grid.showCrosshair' },
  { label: 'Snap CrossHair', path: 'grid.snapCrosshair' },
  { label: 'Show mouse coordinate', path: 'grid.showMouseCoordinate' },
  { sep: true },
  { label: 'Show Timer', path: 'chart.showTimer' },
  { label: 'Show tools toolbar', path: 'chart.showToolsToolbar' },
  { label: 'Show memory usage', path: 'grid.showMemoryUsage' },
];

/* What is plotted, grouped the way the reference groups it: panes, then overlays, then the
 * composite profiles and markers, then the value-area family. */
const INDICATOR_MENU = [
  { label: 'TPO - Time Price Opportunity Profile', path: 'tpo.show' },
  { label: 'FPBS - Footprint Bar Statistics', path: 'fpbs.show' },
  { label: 'TSize - Trades By Size', path: 'tape.show' },
  { label: 'DBars - Delta Bars', path: 'dbars.show' },
  { label: 'Volume', path: 'vol.show' },
  { label: 'TC - Trade Count', path: 'tc.show' },
  { sep: true },
  { label: 'OI - Open Interest', path: 'oi.show' },
  { label: 'NL - Net Longs', path: 'nl.show' },
  { label: 'NS - Net Shorts', path: 'ns.show' },
  { sep: true },
  { label: 'VWAP - Volume-Weighted Average Price', path: 'vwap.show' },
  { label: 'IM - Stacked Imbalances', path: 'va.showStackedImbalances' },
  { label: 'CS - Candle Statistics', path: 'cs.show' },
  { sep: true },
  { label: 'CPR - Composite Profile Right', path: 'profile.show' },
  { label: 'Mrk - Auto-Markers', path: 'markers.show' },
  { label: 'Heat - Order Book Heatmap', path: 'liq.show' },
  /* Two different questions, one letter apart in the name, so both say which. The heatmap above is
     resting ORDER BOOK depth - what people are currently willing to do and can cancel. This is
     where open positions get FORCED out. */
  { label: 'Liq Map - Hyperliquid Liquidation Levels', path: 'liqmap.show' },
  { sep: true },
  { label: 'VA - Value Area', path: 'va.showVa' },
  { label: 'POC - Point Of Control', path: 'va.showPoc' },
  { label: 'NPOC - Naked POC', path: 'va.showNakedPoc' },
  { label: 'Rekt - Liquidations', path: 'rekt.show' },
];

/* Dated on the label, so it is obvious WHICH day is about to be re-fetched before clicking. */
function dataMenu(api) {
  const d = (api.chartDate && api.chartDate()) || new Date().toISOString().slice(0, 10);
  const day = new Date(d + 'T00:00:00Z');
  const week = new Date(day);
  week.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return [
    { label: 'Re-download this day data ' + d, action: 'redownloadDay' },
    { label: 'Re-download this week data ' + week.toISOString().slice(0, 10), action: 'redownloadWeek' },
    { label: 'Re-download this month data ' + d.slice(0, 8) + '01', action: 'redownloadMonth' },
    { sep: true },
    { label: 'Delete cache and reload', action: 'resetWorkspace', tone: 'danger' },
  ];
}

const SUBMENUS = { show: () => SHOW_MENU, indicators: () => INDICATOR_MENU, data: dataMenu };

/* A generic menu at a point. Used for the drawing menu, which is built by the tools module rather
 * than declared here - the tools own which of their properties make sense to expose. */
/**
 * A PANEL WHERE A MENU WOULD GO, for the things that are not a list of rows.
 *
 * A calendar is a grid, not seven hundred menu entries, but everything AROUND it is identical to
 * every dropdown in this application: the same ground and hairline, the same placement flush with
 * its trigger and clamped to the window, the same dismissal on an outside click or Escape, the
 * same bottom sheet on a phone where a rectangle at a point is the wrong grammar. That is the part
 * worth having once. Written as its own opener rather than a flag on showMenuAt, because the two
 * share their chrome and nothing else - the menu's keyboard travel is rows, and a calendar's is
 * two dimensions its own content owns.
 *
 * @param {{x:number,y:number,minW?:number}} at  where the trigger is
 * @param {HTMLElement} body  the panel's contents; this module owns the box around it
 * @param {string} [cls]  an extra class for content-specific sizing
 * @returns {HTMLElement} the panel, so a caller can focus something inside it
 */
export function showPanelAt(at, body, cls) {
  closeMenus();
  const m = el('div', `ctxmenu ctxpanel${cls ? ' ' + cls : ''}`);
  m.appendChild(body);
  if (PHONE) {
    menuBack = el('div', 'ctx-back');
    m.classList.add('sheet');
    document.body.append(menuBack, m);
  } else {
    document.body.appendChild(m);
    if (at.minW) m.style.minWidth = at.minW + 'px';
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(at.x, innerWidth - r.width - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(at.y, innerHeight - r.height - 8)) + 'px';
  }
  openEl = m;
  arm();
  return m;
}

export function showMenuAt(at, entries, onPick) {
  closeMenus();
  const m = el('div', 'ctxmenu compact');
  /* 21z.103b: a trigger can name its own menu skin - the status bar's dropdowns go native. */
  if (at.cls) m.classList.add(at.cls);
  for (const it of entries) {
    if (it.sep) { m.appendChild(el('div', 'ctx-sep')); continue; }
    // a heading, as the reference titles its own type menu
    if (it.head) { m.appendChild(el('div', 'ctx-head', it.head)); continue; }
    const row = el('div', 'ctx-item' + (it.tone ? ' ' + it.tone : '')
      + (it.disabled ? ' ctx-off' : '') + (it.sub ? ' has-sub' : ''));
    /* dashPreview: the row IS the stroke, the reference's own dash dropdown - a drawn sample
       instead of a word. The pattern array is the dash itself; [] draws solid. */
    const body = it.dashPreview
      ? `<svg class="ctx-dash" width="86" height="10" viewBox="0 0 86 10" aria-label="${it.label}">`
        + `<line x1="2" y1="5" x2="84" y2="5" stroke="currentColor" stroke-width="1.6"`
        + (it.dashPreview.length ? ` stroke-dasharray="${it.dashPreview.join(' ')}"` : '')
        + ' stroke-linecap="round"/></svg>'
      : '<span class="ctx-label">' + it.label + '</span>';
    row.innerHTML =
      '<span class="tick">' + (it.checked ? lucideHTML('check', 11) : '') + '</span>' +
      body
      + (it.sub ? '<span class="ctx-arrow">' + lucideHTML('chevronRight', 12) + '</span>' : '');
    if (it.dashPreview) row.title = it.label;
    /* A row that cannot act says why on hover rather than pretending to work. The reference lists
     * OI-based cluster types; this build has no open-interest series at cluster granularity, so
     * the entry is shown and explained rather than silently missing. */
    if (it.disabled) {
      row.title = typeof it.disabled === 'string' ? it.disabled : 'Not available';
    } else {
      row.addEventListener('click', () => {
        closeMenus();
        onPick(it.action);
      });
    }
    m.appendChild(row);
  }
  if (PHONE) {
    /* A backdrop, because a sheet without one is a panel that happens to be on top: no obvious
       way to dismiss it and no signal that what is underneath is out of reach. The click
       listener at the top of this file already closes on an outside tap; this makes "outside"
       a place a thumb can find. */
    menuBack = el('div', 'ctx-back');
    m.classList.add('sheet');
    document.body.append(menuBack, m);
  } else {
    document.body.appendChild(m);
    if (at.minW) m.style.minWidth = at.minW + 'px'; // a dropdown sits flush with its trigger
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(at.x, innerWidth - r.width - 8) + 'px';
    /* `above` is the trigger's TOP, for a control that lives at the foot of the window - the
       replay transport is the first. Dropping downward there and letting the clamp rescue it
       lands the menu ON the bar that opened it, hiding the row you are choosing from. */
    m.style.top = at.above != null
      ? Math.max(8, at.above - r.height - 4) + 'px'
      : Math.min(at.y, innerHeight - r.height - 8) + 'px';
  }
  openEl = m;
  /* WHAT IS ALREADY CHOSEN, ON SCREEN. A cluster menu is thirteen rows and the sheet opens at the
     top of them; the one you are on can be the eleventh. */
  if (PHONE) m.querySelector('.ctx-item .tick svg')?.closest('.ctx-item')?.scrollIntoView({ block: 'center' });

  /* Arrow keys travel the rows and Enter picks - a menu opened from the keyboard must be
     drivable by it, and the native select this stands in for could do that much. The listener
     dies with the menu: closeMenus removes the element, and the handler checks it is still
     the open one before acting. */
  const rows = [...m.querySelectorAll('.ctx-item')].filter((n) => !n.classList.contains('ctx-off'));
  let kb = rows.findIndex((n) => n.querySelector('.tick')?.textContent || n.querySelector('.tick svg'));
  const paint = () => rows.forEach((n, i) => n.classList.toggle('kb', i === kb));
  if (kb >= 0) paint();
  const onKey = (e) => {
    if (openEl !== m) { document.removeEventListener('keydown', onKey, true); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      kb = kb < 0 ? 0 : (kb + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length;
      paint();
      rows[kb]?.scrollIntoView?.({ block: 'nearest' });
    } else if (e.key === 'Enter' && kb >= 0) {
      e.preventDefault();
      e.stopPropagation();
      rows[kb].click();
      document.removeEventListener('keydown', onKey, true);
    }
  };
  document.addEventListener('keydown', onKey, true);
  arm();
}

/**
 * ONE pick control for the whole product. A native <select> drops the operating system's list
 * into chrome that styles everything else itself - it was in the settings window, the alert
 * dialog, the drawing dialog and the replay bar, four platform surfaces in four of our windows.
 * The trigger is a button in the field grammar; the options open in the same menu every
 * right-click uses, flush with the trigger, keyboard-travelled like the select it replaces.
 *
 * @param {Array<string|{id:string,label:string}>} options
 * @param {string} value    the currently-chosen id
 * @param {(id:string)=>void} onPick
 * @param {string} [cls]    extra class for context-specific sizing
 */
export function makePick(options, value, onPick, cls) {
  const norm = options.map((o) => (typeof o === 'string' ? { id: o, label: o } : o));
  const b = el('button', 'fld-pick' + (cls ? ' ' + cls : ''));
  b.type = 'button';
  let cur = norm.find((o) => o.id === value);
  const facing = (o) => {
    if (o && o.dashPreview) {
      return `<svg class="ctx-dash" width="64" height="10" viewBox="0 0 64 10">`
        + `<line x1="2" y1="5" x2="62" y2="5" stroke="currentColor" stroke-width="1.6"`
        + (o.dashPreview.length ? ` stroke-dasharray="${o.dashPreview.join(' ')}"` : '')
        + ' stroke-linecap="round"/></svg>';
    }
    return null;
  };
  const val = el('span', 'fld-pick-val');
  const paintFace = () => {
    const f = facing(cur);
    if (f) { val.innerHTML = f; val.title = cur.label; }
    else val.textContent = cur ? cur.label : String(value);
  };
  paintFace();
  b.appendChild(val);
  b.appendChild(caretSvg());
  b.setAttribute('aria-haspopup', 'menu');
  b.addEventListener('click', () => {
    const r = b.getBoundingClientRect();
    showMenuAt(
      { x: r.left, y: r.bottom + 3, minW: r.width },
      norm.map((o) => ({ label: o.label, action: o.id, checked: cur && o.id === cur.id,
        dashPreview: o.dashPreview, disabled: o.off ? (o.why || true) : false })),
      (id) => {
        cur = norm.find((o) => o.id === id);
        paintFace();
        onPick(id);
      },
    );
  });
  return b;
}

/* The caret, as an element: lucideHTML + innerHTML would work in a browser, but the dialog
 * verifier's stub DOM only builds elements, and product code that cannot be exercised by the
 * verifier is product code that ships broken. */
function caretSvg() {
  const host = el('span', 'ic');
  host.appendChild(lucideEl('chevronDown', 13));
  return host;
}

/**
 * @param {{x:number,y:number}} at
 * @param {object} api  { settings, apply, openSettings, action, chartDate }
 */
export function showContextMenu(at, api) {
  closeMenus();
  const S = api.settings;
  let openSub = null;

  const field = (path) => {
    const [g, k] = path.split('.');
    return S[g] && S[g].fields[k];
  };

  const closeSub = () => {
    if (!openSub) return;
    openSub.row.classList.remove('open');
    openSub.el.remove();
    openSub = null;
  };

  const build = (entries, isSub) => {
    const m = el('div', 'ctxmenu' + (isSub ? ' ctxsub' : ''));
    for (const it of entries) {
      if (it.sep) {
        m.appendChild(el('div', 'ctx-sep'));
        continue;
      }
      const f = it.path ? field(it.path) : null;
      if (it.path && !f) continue; // a toggle with no value behind it is simply not offered

      /* An entry marked `dyn` is rewritten with what is actually under the pointer, and skipped
         entirely when there is nothing for it to act on - "Remove 0 drawings" is an offer to do
         nothing, which is worse than the entry being absent. */
      let label = it.label;
      if (it.dyn && api.dynamicLabel) {
        const d = api.dynamicLabel(it.dyn);
        if (d === null) continue;
        if (d) label = d;
      }

      const row = el('div', 'ctx-item' + (it.tone ? ' ' + it.tone : '')
        + (it.danger ? ' danger' : '') + (it.sub ? ' has-sub' : ''));
      row.innerHTML =
        '<span class="tick">' + (f && f.value ? lucideHTML('check', 11) : '') + '</span>' +
        (it.icon ? '<span class="ci">' + CICONS[it.icon] + '</span>' : '') +
        '<span class="ctx-label">' + label + '</span>' +
        (it.accel ? '<span class="ctx-accel">' + it.accel + '</span>' : '') +
        (it.sub ? '<span class="ctx-arrow">' + lucideHTML('chevronRight', 12) + '</span>' : '');

      if (it.sub) {
        /* Submenus open on hover and close when the pointer reaches a sibling, not on a timer.
         * A timed menu feels like it is arguing with the mouse. */
        row.addEventListener('mouseenter', () => {
          closeSub();
          const sm = build(SUBMENUS[it.sub](api), true);
          document.body.appendChild(sm);
          const r = row.getBoundingClientRect();
          const sr = sm.getBoundingClientRect();
          // flip to the left when the submenu would run off the right edge
          sm.style.left = (r.right + sr.width > innerWidth - 6 ? r.left - sr.width : r.right) + 'px';
          sm.style.top = Math.max(4, Math.min(r.top - 4, innerHeight - sr.height - 6)) + 'px';
          row.classList.add('open');
          openSub = { el: sm, row };
        });
        m.appendChild(row);
        continue;
      }

      if (!isSub) row.addEventListener('mouseenter', closeSub);
      row.addEventListener('click', () => {
        if (it.path) {
          f.value = !f.value;
          saveSettings(S);
          api.apply();
        } else if (it.dialog !== undefined) {
          /* '' is a real destination - the settings browser's FRONT page. A truthiness check
             here made "Chart Settings..." a row that closed the menu and did nothing. */
          api.openSettings(it.dialog);
        } else {
          api.action(it.action);
        }
        closeMenus();
      });
      m.appendChild(row);
    }
    return m;
  };

  const root = build(ROOT_MENU, false);
  document.body.appendChild(root);
  const r = root.getBoundingClientRect();
  root.style.left = Math.min(at.x, innerWidth - r.width - 8) + 'px';
  root.style.top = Math.min(at.y, innerHeight - r.height - 8) + 'px';
  openEl = root;
  arm();
}

/* ------------------------------------------------------------ settings dialog */

/* The settings window lives in its own module: it has a two-level nav of its own and no longer
 * shares anything with the context menu beyond the settings tree. */
export { openSettingsDialog } from './settings-dialog.js';

/* ------------------------------------------------------------ symbol picker */

/**
 * Symbol picker over the FULL discovered catalogue, not just what is on disk.
 * Rows already backfilled open instantly; the rest offer a one-click fetch.
 */
export function openSymbolPicker(pairs, current, handlers) {
  closeMenus();
  const root = el('div', 'sym-root');
  const search = el('input', 'search');
  search.placeholder = 'Search pair, venue or market…';

  const list = el('div', 'symlist');
  const LIMIT = 250;

  const render = (q) => {
    list.innerHTML = '';
    const needle = q.trim().toLowerCase();
    let shown = 0;
    let hidden = 0;

    for (const pair of pairs) {
      const matching = pair.venues.filter((v) => {
        if (!needle) return true;
        return `${pair.id} ${pair.base} ${v.symbol} ${v.venue} ${v.market}`.toLowerCase().includes(needle);
      });
      if (!matching.length) continue;
      // local data first, then anything with an archive to fetch
      matching.sort((a, b) => Number(b.local) - Number(a.local) || Number(b.hasArchive) - Number(a.hasArchive));

      for (const v of matching) {
        if (shown >= LIMIT) { hidden++; continue; }
        shown++;
        const on = current && v.venueId === current.venue && v.symbol === current.symbol;
        const row = el('button', 'symrow' + (on ? ' on' : ''));
        row.innerHTML =
          `<span class="s-sym">${pair.base}<span class="s-quote">/${pair.quote}</span></span>` +
          `<span class="s-venue">${v.venue} · ${v.market}</span>` +
          `<span class="s-days">${v.symbol}</span>` +
          `<span class="s-range">${
            v.local ? '<em class="ok">on disk</em>'
              : v.hasArchive ? `<em class="fetch">fetch</em>`
                : '<em class="none">live only</em>'
          }</span>`;
        row.addEventListener('click', () => {
          if (v.local) {
            closeWindow('symbols');
            handlers.onPick({ venue: v.venueId, symbol: v.symbol, market: v.market });
          } else if (v.hasArchive) {
            handlers.onFetch(v, pair, row);
          }
        });
        list.appendChild(row);
      }
    }

    if (!shown) list.appendChild(el('div', 'muted pad', 'No instrument matches that. Try a bare coin - BTC, SOL - or a venue name.'));
    else if (hidden) list.appendChild(el('div', 'muted pad', `${hidden} more - refine the search.`));
  };

  search.addEventListener('input', () => render(search.value));
  render('');

  root.append(search, list);
  openWindow({ id: 'symbols', title: 'Select Instrument', body: root, w: 560, h: 520 });
  softFocus(search);
  return { close: () => closeWindow('symbols') };
}

export { TIMEFRAMES };
