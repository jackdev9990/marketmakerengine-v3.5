/* The Indicators menu: one searchable window for everything the chart can plot.
 *
 * TradingView got this right and everyone now expects it: an Indicators button in the toolbar, a
 * window with the search box already focused, type a few letters, hit the row, done. The rail and
 * the toolbar toggles stay - they are the fast path for things already in use - but DISCOVERY
 * happens here, because a rail of three-letter abbreviations is only legible to someone who
 * already knows what the abbreviations mean.
 *
 * A category list sits on the left, as in the reference layout, but the categories FILTER the one
 * list rather than switching between separate pages: with two dozen indicators, pages would mean
 * most clicks land on an emptier view than the one before.
 *
 * Every row is generated from the same tables the rail and toggles use, so this menu cannot offer
 * something the chart does not have.
 */

import { openWindow, closeWindow } from './window.js';
import { lucide } from './icons.js';
import { RAIL, INDICATORS } from './chrome.js';

const WIN_ID = 'indicators';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* Full names and categories. The rail abbreviates; a search menu must not. */
const META = {
  fpbs: { name: 'Footprint Bar Statistics', cat: 'Panes' },
  tape: { name: 'Big Trades / Trades by Size', cat: 'Order flow' },
  dbars: { name: 'Delta Bars / CVD', cat: 'Panes' },
  oi: { name: 'Open Interest', cat: 'Panes' },
  nl: { name: 'Net Longs', cat: 'Panes' },
  ns: { name: 'Net Shorts', cat: 'Panes' },
  vwap: { name: 'VWAP - Volume-Weighted Average Price', cat: 'Overlays' },
  im: { name: 'Imbalance Boxes', cat: 'Order flow' },
  cpl: { name: 'Composite Profile Left', cat: 'Profiles' },
  cpr: { name: 'Composite Profile Right', cat: 'Profiles' },
  vp: { name: 'Volume Profile', cat: 'Profiles' },
  mrk: { name: 'Auto-Markers (day / week levels)', cat: 'Levels' },
  big: { name: 'Big Trades', cat: 'Order flow' },
  rkt: { name: 'Rekt - Liquidations', cat: 'Order flow' },
  va: { name: 'Value Area', cat: 'Levels' },
  poc: { name: 'Point of Control', cat: 'Levels' },
  npoc: { name: 'Naked POC', cat: 'Levels' },
  sib: { name: 'Stacked Imbalances', cat: 'Order flow' },
  tpo: { name: 'TPO - Time Price Opportunity', cat: 'Profiles' },
  liq: { name: 'Liquidity Heatmap (Hyperliquid)', cat: 'Order flow' },
  ofa: { name: 'OFA - Order Flow Analyzer', cat: 'Order flow' },
  grid: { name: 'Grid Lines', cat: 'Chart' },
};

const CATS = ['All', 'Panes', 'Overlays', 'Profiles', 'Levels', 'Order flow', 'Chart'];

/* Some entries are TOOLS, not toggles. A fixed-range profile has no "on" state - it is drawn over
 * a range you choose, and you can have five of them - so picking it here arms the pointer and
 * closes the window, which is what the reference tools do with the same entry. Listed alongside
 * the toggles because nobody searching for "volume profile" cares which of the two it is. */
const TOOL_ROWS = [
  { id: 'frvp', abbrev: 'FRVP', name: 'Fixed Range Volume Profile', cat: 'Profiles', tool: 'frvp' },
];

/** One deduplicated catalogue from the rail and the toolbar toggles. */
function catalogue() {
  const seen = new Set();
  const out = [];
  for (const item of [...INDICATORS, ...RAIL]) {
    if (seen.has(item.path)) continue; // Big and TSize share tape.show; one row is enough
    seen.add(item.path);
    const meta = META[item.id] || {};
    out.push({
      id: item.id,
      abbrev: item.label || item.id,
      name: meta.name || item.title || item.label,
      cat: meta.cat || 'Chart',
      path: item.path,
      group: item.group,
    });
  }
  return [...out, ...TOOL_ROWS].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * @param {object} api { get, toggle, openSettings } - the same chrome api the rail uses
 */
export function openIndicatorsMenu(api) {
  let query = '';
  let cat = 'All';

  const paint = () => {
    const root = el('div', 'im-root');

    const search = el('input', 'search im-search');
    search.placeholder = 'Search indicators…';
    search.value = query;
    root.appendChild(search);

    const split = el('div', 'im-split');
    const side = el('div', 'im-side');
    const list = el('div', 'im-list');
    split.append(side, list);
    root.appendChild(split);

    const renderSide = () => {
      side.innerHTML = '';
      side.appendChild(el('div', 'im-cathead', 'CATEGORIES'));
      for (const c of CATS) {
        const b = el('button', 'im-cat' + (c === cat ? ' on' : ''), c);
        b.addEventListener('click', () => {
          cat = c;
          renderSide();
          renderList();
        });
        side.appendChild(b);
      }
    };

    const renderList = () => {
      list.innerHTML = '';
      const needle = query.trim().toLowerCase();
      let shown = 0;
      for (const ind of catalogue()) {
        if (cat !== 'All' && ind.cat !== cat) continue;
        if (needle && !`${ind.name} ${ind.abbrev} ${ind.group}`.toLowerCase().includes(needle)) continue;
        shown++;
        const on = ind.tool ? false : !!api.get(ind.path);
        const row = el('div', 'im-row' + (on ? ' on' : ''));

        row.append(
          el('span', 'im-tick', on ? '✓' : ''),
          el('span', 'im-name', ind.name),
          el('span', 'im-abbrev', ind.abbrev),
        );

        if (!ind.tool) {
          const gear = el('button', 'im-gear');
          gear.appendChild(lucide('settings', 13));
          gear.title = 'Settings';
          gear.addEventListener('click', (e) => {
            e.stopPropagation();
            closeWindow(WIN_ID);
            api.openSettings(ind.group);
          });
          row.appendChild(gear);
        }

        row.addEventListener('click', () => {
          if (ind.tool) {
            /* Arming closes the window: the next thing to happen is a drag on the chart, and a
               dialog sitting over it would be in the way of the only action that follows. */
            closeWindow(WIN_ID);
            if (api.setTool) api.setTool(ind.tool);
            return;
          }
          api.toggle(ind.path);
          renderList(); // repaint in place so several can be toggled without reopening
        });
        list.appendChild(row);
      }
      if (!shown) list.appendChild(el('div', 'muted pad', 'nothing matches'));
    };

    search.addEventListener('input', () => {
      query = search.value;
      renderList();
    });
    // Enter toggles the first match: two keystrokes and Enter, no mouse
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = list.querySelector('.im-row');
        if (first) first.click();
      } else if (e.key === 'Escape') {
        closeWindow(WIN_ID);
      }
    });

    renderSide();
    renderList();
    openWindow({ id: WIN_ID, title: 'Indicators, metrics & order flow', body: root, w: 640, h: 520 });
    search.focus();
  };

  paint();
}
