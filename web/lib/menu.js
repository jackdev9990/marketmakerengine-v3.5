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

let openEl = null;

export function closeMenus() {
  if (openEl) {
    openEl.remove();
    openEl = null;
  }
}

document.addEventListener('click', (e) => {
  if (openEl && !openEl.contains(e.target)) closeMenus();
});
/* Escape closes the context menu. Windows handle their own Escape, topmost first, so the two do
 * not fight over the same key. */
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openEl) closeMenus();
});

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* ------------------------------------------------------------ context menu */

/**
 * @param {{x:number,y:number}} at
 * @param {object} api  { settings, apply, openSettings, action }
 */
export function showContextMenu(at, api) {
  closeMenus();
  const m = el('div', 'ctxmenu');
  const S = api.settings;

  const toggle = (label, path) => {
    const [g, k] = path.split('.');
    const f = S[g]?.fields[k];
    if (!f) return;
    const row = el('div', 'ctx-item ctx-toggle');
    row.innerHTML = `<span class="tick">${f.value ? '&#10003;' : ''}</span><span>${label}</span>`;
    row.addEventListener('click', () => {
      f.value = !f.value;
      saveSettings(S);
      api.apply();
      closeMenus();
    });
    m.appendChild(row);
  };

  const item = (label, fn, cls) => {
    const row = el('div', `ctx-item ${cls || ''}`);
    row.innerHTML = `<span class="tick"></span><span>${label}</span>`;
    row.addEventListener('click', () => {
      fn();
      closeMenus();
    });
    m.appendChild(row);
  };

  const sep = (title) => {
    const s = el('div', 'ctx-sep', title || '');
    m.appendChild(s);
  };

  /* --- Show --- */
  sep('Show');
  toggle('Show main chart', 'chart.showMainChart');
  toggle('Show volume profile', 'profile.show');
  toggle('Show TPO', 'tpo.show');
  toggle('Show markers', 'markers.show');
  toggle('Show tape', 'tape.show');
  toggle('Show liquidity heatmap', 'liq.show');
  toggle('Auto Price scale', 'grid.autoPriceScale');
  toggle('Lock to last', 'grid.lockToLast');
  toggle('Center Lock to last', 'grid.centerLockToLast');
  toggle('Show session marks', 'grid.showSessionMarks');
  toggle('Show X grid', 'grid.showXGrid');
  toggle('Show Y grid', 'grid.showYGrid');
  toggle('Show CrossHair', 'grid.showCrosshair');
  toggle('Snap CrossHair', 'grid.snapCrosshair');
  item('Reset Scale', () => api.action('resetScale'));

  /* --- Edit --- */
  sep('Edit');
  toggle('Short numbers', 'chart.shortNumbers');
  toggle('Zoom to cursor', 'grid.zoomToCursor');
  toggle('Scale clusters by lower band', 'chart.scaleClusterByLowerBound');
  toggle('Use Raw POC', 'va.rawPoc');
  toggle('Show Naked POC', 'va.showNakedPoc');
  toggle('Show Imbalances Boxes', 'va.showImbalanceBoxes');
  toggle('Show Stacked Imbalances', 'va.showStackedImbalances');
  toggle('Direction Candle Thick', 'chart.directionCandleThick');
  toggle('Show memory usage', 'grid.showMemoryUsage');

  /* --- settings dialogs --- */
  sep();
  item('Chart settings…', () => api.openSettings('chart'));
  item('VA / POC / Imbalance…', () => api.openSettings('va'));
  item('FPBS settings…', () => api.openSettings('fpbs'));
  item('DBars settings…', () => api.openSettings('dbars'));
  item('OI settings…', () => api.openSettings('oi'));
  item('NL / NS settings…', () => api.openSettings('nlns'));
  item('VWAP settings…', () => api.openSettings('vwap'));
  item('Profile settings…', () => api.openSettings('profile'));
  item('Tape settings…', () => api.openSettings('tape'));
  item('TPO settings…', () => api.openSettings('tpo'));
  item('Marker settings…', () => api.openSettings('markers'));
  item('Grid, cursor, scale…', () => api.openSettings('grid'));
  item('Data source…', () => api.openSettings('data'));

  /* --- Data --- */
  sep('Data');
  item('Re-download this day data', () => api.action('redownloadDay'));
  item('Re-download this week’s data', () => api.action('redownloadWeek'));

  sep();
  item('Reload chart', () => api.action('reload'));
  item('Reset all settings', () => api.action('resetSettings'), 'danger');

  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(at.x, innerWidth - r.width - 8) + 'px';
  m.style.top = Math.min(at.y, innerHeight - r.height - 8) + 'px';
  openEl = m;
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

    if (!shown) list.appendChild(el('div', 'muted pad', 'nothing matches'));
    else if (hidden) list.appendChild(el('div', 'muted pad', `${hidden} more — refine the search`));
  };

  search.addEventListener('input', () => render(search.value));
  render('');

  root.append(search, list);
  openWindow({ id: 'symbols', title: 'Select Instrument', body: root, w: 560, h: 520 });
  search.focus();
  return { close: () => closeWindow('symbols') };
}

export { TIMEFRAMES };
