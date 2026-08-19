/* Application chrome: menu bar, left rail, indicator toggles, status bar.
 *
 * Every control here is generated from the settings tree, so the same invariant that governs the
 * dialogs governs the chrome: nothing can appear without a value behind it. Left-click toggles,
 * right-click opens that item's own settings - which is how a desk tool behaves and is the
 * fastest path from "I can see it" to "I can change it".
 */

/** Indicator toggles in the toolbar, in the reference tool's order. */
export const INDICATORS = [
  { id: 'fpbs', label: 'FPBS', path: 'fpbs.show', group: 'fpbs' },
  { id: 'tape', label: 'TSize', path: 'tape.show', group: 'tape' },
  { id: 'dbars', label: 'DBars', path: 'dbars.show', group: 'dbars' },
  { id: 'oi', label: 'Oi', path: 'oi.show', group: 'oi' },
  { id: 'nl', label: 'NL', path: 'nlns.show', group: 'nlns' },
  { id: 'ns', label: 'NS', path: 'nlns.showPricePushingSide', group: 'nlns' },
  { id: 'vwap', label: 'VWap', path: 'vwap.show', group: 'vwap' },
  { id: 'im', label: 'IM', path: 'va.showImbalanceBoxes', group: 'va' },
];

/** Left rail: the plugin column. */
export const RAIL = [
  /* CPL and CPR are their own indicators with their own settings groups. These buttons used to
   * point at the volume profile's `flipSide` and `show`, which are valid paths to entirely the
   * wrong thing - so CPL flipped the volume profile instead of showing the left composite. A
   * path that resolves but targets the wrong feature is invisible to the settings audit, which
   * only asks whether a field is read. */
  { id: 'cpl', label: 'CPL', path: 'cpl.show', group: 'cpl', title: 'Composite profile left' },
  { id: 'cpr', label: 'CPR', path: 'cprSettings.show', group: 'cprSettings', title: 'Composite profile right' },
  { id: 'vp', label: 'VP', path: 'profile.show', group: 'profile', title: 'Volume profile (right edge)' },
  { id: 'mrk', label: 'Mrk', path: 'markers.show', group: 'markers', title: 'Auto-markers' },
  { id: 'big', label: 'Big', path: 'tape.show', group: 'tape', title: 'Big trades / TSize' },
  { id: 'rkt', label: 'Rkt', path: 'rekt.show', group: 'rekt', title: 'Rekt (liquidations)' },
  { id: 'ofa', label: 'OFA', path: 'ofa.showAbsorption', group: 'ofa', title: 'Order flow analyzer' },
  { id: 'va', label: 'VA', path: 'va.showVa', group: 'va', title: 'Value area' },
  { id: 'poc', label: 'POC', path: 'va.showPoc', group: 'va', title: 'Point of control' },
  { id: 'npoc', label: 'nPOC', path: 'va.showNakedPoc', group: 'va', title: 'Naked POC' },
  { id: 'sib', label: 'SIB', path: 'va.showStackedImbalances', group: 'va', title: 'Stacked imbalances' },
  { id: 'tpo', label: 'TPO', path: 'tpo.show', group: 'tpo', title: 'Time price opportunity' },
  { id: 'liq', label: 'Liq', path: 'liq.show', group: 'liq', title: 'Liquidity heatmap (Hyperliquid)' },
  { id: 'grid', label: 'Grid', path: 'grid.showXGrid', group: 'grid', title: 'Grid' },
];

/** Menu bar contents. Actions are dispatched by name to the host. */
export const MENUS = {
  /* Adapted from the reference's own menu bar, minus everything that only makes sense for a
   * desktop binary. It has Open Data Folder, Open Rithmic Folder, Log out and Quit; a browser tab
   * has none of those, and a menu entry that cannot work is worse than a missing one. */
  file: [
    { label: 'Re-center all windows', action: 'recenterWindows', accel: 'Ctrl P' },
    { sep: true },
    { label: 'Reload chart', action: 'reload' },
    { label: 'Reset chart scale', action: 'resetScale' },
    { sep: true },
    { label: 'Reset all settings', action: 'resetSettings', danger: true },
  ],
  settings: [
    { label: 'Chart Settings…', dialog: 'chart' },
    { label: 'TPO Settings…', dialog: 'tpo' },
    { label: 'Auto-Markers…', dialog: 'markers' },
    { sep: true },
    /* Named outright rather than left to a gear. Every indicator here has its own settings window,
       and an entry point nobody can find is the same as not having one. */
    { label: 'DBars / CVD Settings…', dialog: 'dbars' },
    { label: 'OI - Open Interest Settings…', dialog: 'oi' },
    { label: 'FPBS - Footprint Bar Statistics…', dialog: 'fpbs' },
    { label: 'NL / NS Settings…', dialog: 'nlns' },
    { label: 'Anchored VWAP Settings…', dialog: 'avwap' },
    { label: 'Rekt Settings…', dialog: 'rekt' },
    { label: 'CPL Settings…', dialog: 'cpl' },
    { label: 'CPR Settings…', dialog: 'cprSettings' },
    { label: 'Big Trades Settings…', dialog: 'btLimit' },
    { sep: true },
    { label: 'Session Manager…', dialog: 'data' },
    { label: 'Indicators, metrics and profiles…', action: 'indicators' },
    { label: 'Key Reference Card', action: 'shortcuts' },
    { sep: true },
    { label: 'Delete cached bars and reload', action: 'clearCache', danger: true },
  ],
  data: [
    { label: 'Select Instrument…', action: 'symbol' },
    { label: 'Jump to now', action: 'now' },
    { sep: true },
    { label: 'Data coverage…', action: 'coverage' },
    { label: 'Refresh symbol catalogue', action: 'refreshCatalogue' },
    { sep: true },
    { label: 'Re-download this day', action: 'redownloadDay' },
    { label: 'Re-download this week', action: 'redownloadWeek' },
  ],
  help: [
    { label: 'Key Reference Card', action: 'shortcuts' },
    { label: 'Data coverage', action: 'coverage' },
    { sep: true },
    { label: 'About', action: 'about' },
  ],
  workspaces: [
    { label: 'Workspaces…', action: 'workspaces' },
    { sep: true },
    { label: 'New tab', action: 'newTab' },
    { label: 'Close tab', action: 'closeTab' },
  ],
};

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

export function renderToggles(host, api) {
  host.innerHTML = '';
  for (const ind of INDICATORS) {
    const b = el('button', api.get(ind.path) ? 'on' : '', ind.label);
    b.title = `${ind.label} — click to toggle, right-click for settings`;
    b.addEventListener('click', () => api.toggle(ind.path));
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      api.openSettings(ind.group);
    });
    host.appendChild(b);
  }
}

/* Tool glyphs as inline SVG paths in a 16x16 box. Drawn rather than typed for the same reason the
 * pane gear is: the symbol fonts render these at wildly inconsistent weights and some ship them as
 * colour emoji, which puts a cartoon in a monochrome rail. */
/* Tool glyphs: 16x16, one stroke weight, one idea each.
 *
 * Drawn rather than typed because the symbol fonts render these at wildly inconsistent weights and
 * some ship them as colour emoji, which puts a cartoon in a monochrome rail.
 *
 * Kept strictly geometric - a bare diagonal for a trend line, a bare rule for a horizontal - with
 * no end-caps, dots or flourishes. Decorated icons are the thing that makes a toolbar look
 * generated: the reference's rail is plain line geometry and reads instantly at 15px, which
 * ornamented versions of the same shapes do not.
 */
const ICONS = {
  cursor: 'M4 2v12l3-3.5h4.5z',
  cross: 'M8 1.5v13M1.5 8h13',
  trend: 'M2.5 13.5L13.5 2.5',
  ray: 'M2 8h12M10.5 5l3.5 3-3.5 3',
  hline: 'M1.5 8h13',
  vline: 'M8 1.5v13',
  rect: 'M2.5 4.5h11v7h-11z',
  fib: 'M2 3.5h12M2 6.5h12M2 9.5h12M2 12.5h12',
  linreg: 'M2 12.5L14 4.5M2 9.5L14 1.5M2 15.5L14 7.5',
  vwap: 'M2 4l3.5 8.5L9 6l2.5 4.5L14 3',
  position: 'M2.5 3.5h11v4.5h-11zM2.5 8h11v4.5h-11z',
  measure: 'M2 5.5v5M14 5.5v5M2 8h12',
  brush: 'M3.5 13c1.8-.6 1.2-2.6 2.8-4.1C8 7.3 10 5.4 12 3.5',
  text: 'M3.5 3.5h9M8 3.5v9M5.5 12.5h5',
};

function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name] || ICONS.cursor);
  path.setAttribute('fill', name === 'cursor' ? 'currentColor' : 'none');
  path.setAttribute('stroke', name === 'cursor' ? 'none' : 'currentColor');
  path.setAttribute('stroke-width', '1.2');
  path.setAttribute('stroke-linecap', 'round');
  svg.appendChild(path);
  return svg;
}

/* A tooltip that follows the rail rather than the OS title attribute: the native one takes a
 * second to appear and cannot show the shortcut on its own line, and a tool palette is exactly
 * where someone is hunting for a shortcut. */
let tipEl = null;

function showTip(anchor, title, key) {
  hideTip();
  tipEl = el('div', 'railtip');
  tipEl.innerHTML = `<span>${title}</span>` + (key ? `<b>${key}</b>` : '');
  document.body.appendChild(tipEl);
  const r = anchor.getBoundingClientRect();
  const t = tipEl.getBoundingClientRect();
  tipEl.style.left = r.right + 6 + 'px';
  tipEl.style.top = Math.min(r.top + (r.height - t.height) / 2, innerHeight - t.height - 4) + 'px';
}

function hideTip() {
  if (tipEl) {
    tipEl.remove();
    tipEl = null;
  }
}

export function renderRail(host, api) {
  host.innerHTML = '';
  hideTip();

  /* Drawing tools first, then the plugin toggles, separated by a rule - the same split the
   * reference uses. The two halves behave differently: a tool ARMS the pointer, a plugin toggles
   * something on the chart, and mixing them without a divider makes the rail unreadable. */
  for (const t of api.tools()) {
    const b = el('button', 'tool' + (api.activeTool() === t.id ? ' on' : ''));
    b.appendChild(icon(t.icon));
    b.addEventListener('click', () => api.setTool(t.id));
    b.addEventListener('mouseenter', () => showTip(b, t.title, t.key));
    b.addEventListener('mouseleave', hideTip);
    host.appendChild(b);
  }

  host.appendChild(el('div', 'rail-sep'));

  for (const item of RAIL) {
    const b = el('button', api.get(item.path) ? 'on' : '', item.label);
    b.addEventListener('click', () => api.toggle(item.path));
    b.addEventListener('mouseenter', () => showTip(b, item.title, 'right-click: settings'));
    b.addEventListener('mouseleave', hideTip);
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideTip();
      api.openSettings(item.group);
    });
    host.appendChild(b);
  }
}

/** Venue connection lamps + health readouts. */
export function renderStatus(ids, api) {
  const conn = document.getElementById('conn');
  if (conn) {
    conn.innerHTML = '';
    for (const v of api.venues()) {
      const i = el('i', v.up ? 'up' : '', v.name);
      conn.appendChild(i);
    }
  }
  const set = (id, v) => {
    const n = document.getElementById(id);
    if (n) n.innerHTML = n.textContent.split(' ')[0] + ' <b>' + v + '</b>';
  };
  set('statFps', ids.fps);
  set('statBars', ids.bars);
  set('statLat', ids.lat);
}

export function renderStatusBar(fields) {
  for (const [id, value] of Object.entries(fields)) {
    const n = document.getElementById(id);
    if (n) n.innerHTML = value;
  }
}

/** Menu bar dropdowns, built from MENUS. */
export function wireMenuBar(api) {
  let open = null;
  const close = () => {
    if (open) {
      open.menu.remove();
      open.btn.classList.remove('on');
      open = null;
    }
  };
  document.addEventListener('click', (e) => {
    if (open && !open.menu.contains(e.target) && e.target !== open.btn) close();
  });

  for (const btn of document.querySelectorAll('.mi')) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const key = btn.dataset.menu;
      if (open && open.key === key) return close();
      close();

      const m = el('div', 'ctxmenu compact');
      for (const item of MENUS[key] ?? []) {
        if (item.sep) {
          m.appendChild(el('div', 'ctx-sep'));
          continue;
        }
        const row = el('div', 'ctx-item' + (item.danger ? ' danger' : ''));
        row.innerHTML =
          `<span class="tick"></span><span class="ctx-label">${item.label}</span>` +
          (item.accel ? `<span class="ctx-accel">${item.accel}</span>` : '');
        row.addEventListener('click', () => {
          close();
          if (item.dialog) api.openSettings(item.dialog);
          else api.action(item.action);
        });
        m.appendChild(row);
      }
      document.body.appendChild(m);
      const r = btn.getBoundingClientRect();
      m.style.left = r.left + 'px';
      m.style.top = r.bottom + 2 + 'px';
      btn.classList.add('on');
      open = { key, menu: m, btn };
    });
  }
}
