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
import { tokenise, rankOne } from './search-match.js';
import { RAIL, INDICATORS, INDICATOR_META as META, favouriteIndicators, toggleFavouriteIndicator } from './chrome.js';

const WIN_ID = 'indicators';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* Full names and categories. The rail abbreviates; a search menu must not. */

/* Category rows carry an icon, as the reference's left nav does. Every glyph is one the set
   already ships - no category earns an invented picture. */
const CATS = [
  { name: 'All', icon: 'grid' },
  { name: 'Classic', icon: 'trend' },
  { name: 'Panes', icon: 'panes' },
  { name: 'Overlays', icon: 'layers' },
  { name: 'Profiles', icon: 'frvp' },
  { name: 'Levels', icon: 'hline' },
  { name: 'Order flow', icon: 'vwap' },
  { name: 'Chart', icon: 'candles' },
];

/* Some entries are TOOLS, not toggles. A fixed-range profile has no "on" state - it is drawn over
 * a range you choose, and you can have five of them - so picking it here arms the pointer and
 * closes the window, which is what the reference tools do with the same entry. Listed alongside
 * the toggles because nobody searching for "volume profile" cares which of the two it is. */
const TOOL_ROWS = [
  { id: 'frvp', abbrev: 'FRVP', name: 'Fixed Range Volume Profile', cat: 'Profiles', tool: 'frvp',
    note: 'Volume by price over a range you drag. Arms the pointer' },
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
      /* The sentence saying what the thing IS. It has always existed in INDICATOR_META and has
         always been dropped here, which left a list of thirty-four names and their acronyms and
         no answer to the only question anyone opens this window with. */
      note: meta.note || '',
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

    /* The reference's search is the dialog's headline: large, rounded, magnifier set into the
       field. Everything below answers it. */
    const wrap = el('div', 'im-searchwrap');
    wrap.appendChild(lucide('search', 16));
    const search = el('input', 'search im-search');
    search.placeholder = 'Search';
    search.value = query;
    wrap.appendChild(search);
    root.appendChild(wrap);

    const split = el('div', 'im-split');
    const side = el('div', 'im-side');
    const list = el('div', 'im-list');
    split.append(side, list);
    root.appendChild(split);

    const renderSide = () => {
      side.innerHTML = '';
      side.appendChild(el('div', 'im-cathead', 'CATEGORIES'));
      for (const c of CATS) {
        const b = el('button', 'im-cat' + (c.name === cat ? ' on' : ''));
        b.appendChild(lucide(c.icon, 16));
        b.appendChild(el('span', null, c.name));
        b.addEventListener('click', () => {
          cat = c.name;
          renderSide();
          renderList();
        });
        side.appendChild(b);
      }
    };

    const renderList = () => {
      list.innerHTML = '';
      /* THE SAME MATCHER THE SETTINGS SEARCH USES - see search-match.js.

         This was one includes() over the name, the abbreviation, the group and the note. The
         entry is called "Auto-Markers (day / week levels)", so typing "auto markers" - the name
         on its own settings tab, and what anybody would type - matched NOTHING: a hyphen is not
         a space. Two words in the wrong order missed too, and so did every abbreviation that is
         not already spelled out in the row.

         Ranked, not filtered, so the closest answer is the first row rather than whichever
         indicator sits highest in the catalogue. */
      const tokens = tokenise(query);
      let shown = 0;
      const rows = catalogue()
        .filter((ind) => cat === 'All' || ind.cat === cat)
        .map((ind) => ({
          ind,
          s: tokens.length
            ? rankOne({ label: ind.name, path: ind.abbrev || ind.id, page: ind.cat,
              keywords: `${ind.abbrev || ''} ${ind.group || ''} ${ind.note || ''}` }, tokens)
            : 1,
        }))
        .filter((r) => r.s > 0);
      if (tokens.length) rows.sort((a, b) => b.s - a.s || a.ind.name.length - b.ind.name.length);
      for (const { ind } of rows) {
        shown++;
        const on = ind.tool ? false : !!api.get(ind.path);
        const row = el('div', 'im-row' + (on ? ' on' : ''));

        /* The star decides whether this one gets a chip in the toolbar. Membership belongs HERE,
           beside the full name and the description, rather than in a settings page: the moment
           anyone wants a thing on the toolbar is the moment they have just found it. */
        const star = el('button', 'im-star' + (favouriteIndicators().includes(ind.id) ? ' on' : ''));
        star.type = 'button';
        star.appendChild(lucide('star', 16));
        star.title = 'Show this in the toolbar';
        star.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleFavouriteIndicator(ind.id);
          star.classList.toggle('on');
          if (api.refreshChrome) api.refreshChrome();
        });

        const imTick = el('span', 'im-tick');
        if (on) imTick.appendChild(lucide('check', 14));
        /* Name and note in one column: the name in the row's own weight, the sentence under it in
           the dim ink. Two lines rather than one, because a note appended to a name reads as part
           of the name and every row of thirty-four then has to be parsed rather than scanned. */
        const label = el('div', 'im-label');
        label.appendChild(el('span', 'im-name', ind.name));
        if (ind.note) label.appendChild(el('span', 'im-note', ind.note));
        row.append(star, imTick, label, el('span', 'im-abbrev', ind.abbrev));

        if (!ind.tool) {
          const gear = el('button', 'im-gear');
          gear.appendChild(lucide('settings', 15));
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
          /* The search empties after each add - "I typed OI, clicked it, now I want CVD" -
             so the next indicator starts from a clean box instead of a backspace ritual. */
          if (query) {
            query = '';
            search.value = '';
            search.focus();
          }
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
    openWindow({ id: WIN_ID, title: 'Indicators, metrics & order flow', body: root, w: 780, h: 620 });
    search.focus();
  };

  paint();
}
