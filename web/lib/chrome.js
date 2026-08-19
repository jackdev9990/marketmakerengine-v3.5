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
  { id: 'cpl', label: 'CPL', path: 'profile.flipSide', group: 'profile', title: 'Composite profile left' },
  { id: 'cpr', label: 'CPR', path: 'profile.show', group: 'profile', title: 'Composite profile right' },
  { id: 'mrk', label: 'Mrk', path: 'markers.show', group: 'markers', title: 'Auto-markers' },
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
  file: [
    { label: 'Reload chart', action: 'reload' },
    { label: 'Reset chart scale', action: 'resetScale' },
    { sep: true },
    { label: 'Reset all settings', action: 'resetSettings', danger: true },
  ],
  settings: [
    { label: 'Chart settings…', dialog: 'chart' },
    { label: 'VA / POC / Imbalance…', dialog: 'va' },
    { label: 'FPBS…', dialog: 'fpbs' },
    { label: 'DBars…', dialog: 'dbars' },
    { label: 'OI…', dialog: 'oi' },
    { label: 'NL / NS…', dialog: 'nlns' },
    { label: 'VWAP…', dialog: 'vwap' },
    { label: 'Volume profile…', dialog: 'profile' },
    { label: 'TPO…', dialog: 'tpo' },
    { label: 'Auto-Markers…', dialog: 'markers' },
    { label: 'Tape…', dialog: 'tape' },
    { label: 'Liquidity heatmap…', dialog: 'liq' },
    { label: 'Grid, cursor, scale…', dialog: 'grid' },
    { label: 'Data source…', dialog: 'data' },
  ],
  data: [
    { label: 'Symbol…', action: 'symbol' },
    { label: 'Jump to now', action: 'now' },
    { sep: true },
    { label: 'Re-download this day', action: 'redownloadDay' },
    { label: 'Re-download this week', action: 'redownloadWeek' },
    { sep: true },
    { label: 'Refresh symbol catalogue', action: 'refreshCatalogue' },
  ],
  help: [
    { label: 'Keyboard shortcuts', action: 'shortcuts' },
    { label: 'Data coverage', action: 'coverage' },
  ],
  workspaces: [
    { label: 'New tab', action: 'newTab' },
    { label: 'Close tab', action: 'closeTab' },
    { sep: true },
    { label: 'Reset workspace', action: 'resetWorkspace', danger: true },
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

export function renderRail(host, api) {
  host.innerHTML = '';
  for (const item of RAIL) {
    const b = el('button', api.get(item.path) ? 'on' : '', item.label);
    b.title = `${item.title} — click to toggle, right-click for settings`;
    b.addEventListener('click', () => api.toggle(item.path));
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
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
        row.innerHTML = `<span class="tick"></span><span>${item.label}</span>`;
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
