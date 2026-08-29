/* The indicator picker: search, categories, add or remove.
 *
 * Modelled on the pattern TradingView uses rather than the reference tool's, because the owner
 * prefers it and it is genuinely better for this: a searchable list beats hunting a toolbar of
 * abbreviations once there are more than a dozen indicators, and this chart already has more.
 *
 * Nothing here is lifted from their library - it is a list of OUR indicators, backed by OUR
 * settings tree. Each row toggles the indicator's own `show` field and offers the gear that opens
 * that indicator's settings window, so this is a second door onto the same house.
 */

import { saveSettings } from './settings.js';
import { openWindow, closeWindow } from './window.js';
import { lucide } from './icons.js';
import { tokenise, rankOne } from './search-match.js';
import { softFocus } from './device.js';

const WIN = 'indicators';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/**
 * The catalogue. `path` is the settings field that turns it on; `dialog` is the id its settings
 * window is registered under, when it has one.
 */
export const CATALOGUE = [
  { group: 'Order flow', name: 'Footprint clusters', path: 'chart.showMainChart', dialog: 'chart',
    blurb: 'Bid and ask volume at every price level, inside each candle.' },
  { group: 'Order flow', name: 'Footprint bar statistics', path: 'fpbs.show', dialog: 'fpbs',
    blurb: 'A colour-graded strip of per-bar statistics under the chart.' },
  { group: 'Order flow', name: 'Delta bars / CVD', path: 'dbars.show', dialog: 'dbars',
    blurb: 'Cumulative volume delta as a line, or per-bar delta as a histogram.' },
  { group: 'Order flow', name: 'Big trades (limit)', path: 'btLimit.show', dialog: 'btLimit',
    blurb: 'Single large fills against resting orders - someone was waiting there.' },
  { group: 'Order flow', name: 'Big trades (market)', path: 'btMarket.show', dialog: 'btMarket',
    blurb: 'Consecutive fills merged into the aggressive order that caused them.' },
  { group: 'Order flow', name: 'Big trades (live)', path: 'btLive.show', dialog: 'btLive',
    blurb: 'The streaming tape as a flow beside the forming bar.' },
  { group: 'Order flow', name: 'Time and sales', path: 'tape.show', dialog: 'tape',
    blurb: 'Individual prints, as a list.' },
  { group: 'Order flow', name: 'Trade count', path: 'tc.show', dialog: 'tc',
    blurb: 'Number of trades per candle, in its own pane.' },
  { group: 'Order flow', name: 'Candle statistics', path: 'cs.show', dialog: 'cs',
    blurb: 'Total volume and delta printed above each candle.' },
  { group: 'Order flow', name: 'DOM & Tape', path: 'domWin.show', dialog: 'domWin',
    blurb: 'The depth ladder and the tape as their own panel on the right, docked or floating. Live only.' },
  { group: 'Order flow', name: 'Order book on chart', path: 'dbook.show', dialog: 'dbook',
    blurb: 'Depth bars hanging off the price axis - bar length is the size resting there, so far walls stay visible zoomed out. Live only.' },

  { group: 'Profiles', name: 'Volume profile (right)', path: 'profile.show', dialog: 'profile',
    blurb: 'Traded volume by price over the visible range.' },
  { group: 'Profiles', name: 'CPL - composite profile left', path: 'cpl.show', dialog: 'cpl',
    blurb: 'A finished period parked on the left to trade against.' },
  { group: 'Profiles', name: 'CPR - composite profile right', path: 'cprSettings.show', dialog: 'cprSettings',
    blurb: 'The period profile, or the live order book, in its own column.' },
  { group: 'Profiles', name: 'TPO / market profile', path: 'tpo.show', dialog: 'tpo',
    blurb: 'Time at price. Letters, value area, tails, poor highs, initial balance.' },

  { group: 'Positioning', name: 'Open interest', path: 'oi.show', dialog: 'oi',
    blurb: 'Total contracts outstanding. Rising with price is new longs.' },
  { group: 'Positioning', name: 'NL - net longs', path: 'nl.show', dialog: 'nl',
    blurb: 'Long-side open interest: up is longs opening, down is longs closing out.' },
  { group: 'Positioning', name: 'NS - net shorts', path: 'ns.show', dialog: 'ns',
    blurb: 'Short-side open interest: up is shorts opening, down is shorts covering.' },
  { group: 'Positioning', name: 'Rekt - liquidations', path: 'rekt.show', dialog: 'rekt',
    blurb: 'Forced closes, sized by notional. Live only.' },

  { group: 'Levels', name: 'Anchored VWAP', path: 'vwap.show', dialog: 'avwap',
    blurb: 'Volume-weighted average price from an anchor, with deviation bands.' },
  { group: 'Levels', name: 'Auto-markers', path: 'markers.show', dialog: 'markers',
    blurb: 'The horizontal lines you would draw every morning - yesterday’s high and low, '
      + 'today’s open, the week and month behind them - kept up to date for you.' },
  { group: 'Levels', name: 'Value area', path: 'va.showVa', dialog: 'va',
    blurb: 'The rows around the POC covering most of the bar.' },
  { group: 'Levels', name: 'Naked POC', path: 'va.showNakedPoc', dialog: 'va',
    blurb: 'Points of control price has not returned to.' },
  { group: 'Levels', name: 'Stacked imbalances', path: 'va.showStackedImbalances', dialog: 'va',
    blurb: 'Consecutive diagonal imbalances at the same side.' },

  /* The classic set - the lines a TradingView hand reaches for first. */
  { group: 'Classic', name: 'Volume', path: 'vol.show', dialog: 'vol',
    blurb: 'Per-bar traded volume under the chart, coloured by candle direction.' },
  { group: 'Classic', name: 'Moving averages', path: 'ma.show', dialog: 'ma',
    blurb: 'Up to three EMA / SMA / WMA lines on the price pane.' },
  { group: 'Classic', name: 'RSI', path: 'rsi.show', dialog: 'rsi',
    blurb: 'Relative strength, Wilder smoothing, 30/70 levels in its own pane.' },
  { group: 'Classic', name: 'MACD', path: 'macd.show', dialog: 'macd',
    blurb: 'Two-EMA momentum with signal line and histogram in its own pane.' },
  { group: 'Classic', name: 'Bollinger Bands', path: 'bb.show', dialog: 'bb',
    blurb: 'SMA basis with standard-deviation bands on the price pane.' },
  { group: 'Classic', name: 'Stochastic', path: 'stoch.show', dialog: 'stoch',
    blurb: '%K / %D over the range of recent bars, in its own pane.' },
];

const GROUPS = [...new Set(CATALOGUE.map((c) => c.group))];

/**
 * @param {object} api { settings, apply, openSettings }
 */
export function openIndicatorPicker(api) {
  let query = '';
  let group = null;          // null = every group

  const root = el('div', 'pick-root');

  const search = el('input', 'pick-search');
  search.type = 'search';
  search.placeholder = 'Search';
  search.setAttribute('aria-label', 'Search indicators');

  const side = el('div', 'pick-side');
  const list = el('div', 'pick-list');

  const paintSide = () => {
    side.innerHTML = '';
    side.appendChild(el('div', 'pick-side-head', 'BUILT-IN'));
    const all = el('button', 'pick-cat' + (group === null ? ' on' : ''), 'All indicators');
    all.addEventListener('click', () => { group = null; paintSide(); paintList(); });
    side.appendChild(all);
    for (const g of GROUPS) {
      const b = el('button', 'pick-cat' + (group === g ? ' on' : ''), g);
      b.addEventListener('click', () => { group = g; paintSide(); paintList(); });
      side.appendChild(b);
    }
  };

  const paintList = () => {
    list.innerHTML = '';
    const S = api.settings;
    /* THE SAME MATCHER THE SETTINGS SEARCH USES - see search-match.js.

       This was name-plus-blurb dot includes(query), and the indicator is called "Auto-markers".
       A hyphen is not a space, so typing "auto markers" - which is what it is called everywhere
       else in the product, including on the tab of its own settings page - found NOTHING here.
       Nor did "poc", or "av" for the anchored VWAP, or any other abbreviation somebody would
       reach for. Two search boxes over one vocabulary, and one could not find what the other
       could.

       Ranked rather than filtered, so the best answer is the first row rather than whichever
       indicator happens to sit highest in the catalogue. */
    const tokens = tokenise(query);
    let shown = 0;

    const ranked = CATALOGUE
      .filter((item) => !group || item.group === group)
      .map((item) => ({
        item,
        /* The blurb is a sentence about the thing, so it is evidence about what it IS - the
           same weight the settings index gives a page name, and never enough on its own. */
        s: tokens.length
          ? rankOne({ label: item.name, path: item.path, page: item.group, keywords: item.blurb }, tokens)
          : 1,
      }))
      .filter((r) => r.s > 0);
    if (tokens.length) ranked.sort((a, b) => b.s - a.s || a.item.name.length - b.item.name.length);

    for (const { item } of ranked) {
      const [g, k] = item.path.split('.');
      const field = S[g]?.fields?.[k];
      if (!field) continue;
      shown++;

      const row = el('div', 'pick-row' + (field.value ? ' on' : ''));

      const main = el('button', 'pick-main');
      main.appendChild(el('span', 'pick-name', item.name));
      main.appendChild(el('span', 'pick-blurb', item.blurb));
      main.addEventListener('click', () => {
        field.value = !field.value;
        saveSettings(S);
        api.apply();
        paintList();
      });

      const state = el('span', 'pick-state', field.value ? 'on' : '');
      const gear = el('button', 'pick-gear');
      gear.appendChild(lucide('settings', 14));
      gear.title = `${item.name} settings`;
      gear.addEventListener('click', (e) => {
        e.stopPropagation();
        api.openSettings(item.dialog);
      });

      row.append(main, state, gear);
      list.appendChild(row);
    }

    if (!shown) list.appendChild(el('div', 'muted pad', 'nothing matches'));
  };

  search.addEventListener('input', () => { query = search.value; paintList(); });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeWindow(WIN);
    e.stopPropagation();          // the chart keymap must not eat typing
  });

  paintSide();
  paintList();

  const body = el('div', 'pick-body');
  body.append(side, list);
  root.append(search, body);

  openWindow({ id: WIN, title: 'Indicators, metrics and profiles', body: root, w: 780, h: 560 });
  softFocus(search);
}
