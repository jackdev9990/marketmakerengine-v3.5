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
import { lucide, starGlyphs } from './icons.js';
import { tokenise, rankOne } from './search-match.js';
import { RAIL, INDICATORS, INDICATOR_META as META, favouriteIndicators, toggleFavouriteIndicator } from './chrome.js';
import { PHONE, softFocus } from './device.js';
import { pulse } from './haptics.js';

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
export const CATS = [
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
export const TOOL_ROWS = [
  { id: 'frvp', abbrev: 'FRVP', name: 'Fixed Range Volume Profile', cat: 'Profiles', tool: 'frvp',
    note: 'Volume by price over a range you drag. Arms the pointer' },
];

/** One deduplicated catalogue from the rail and the toolbar toggles.
 * Exported for tools/verify-indmenu.mjs, which holds every row to the menu's contract. */
export function catalogue() {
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
  /* The row the keyboard is on. -1 is "none": typing ranks the list, arrows walk it, Enter takes
     the walked-to row or the best match. Reset whenever the list is rebuilt, because an index
     into a list that no longer exists points at nothing. */
  let kbIdx = -1;
  let rowEls = [];
  /* The row that was JUST toggled by hand, so its tick can arrive rather than appear. Only that
     row: a repaint pops one tick, never the whole column of already-on rows. */
  let flashPath = null;

  const paint = () => {
    const root = el('div', 'im-root');

    /* The reference's search is the dialog's headline: large, rounded, magnifier set into the
       field. Everything below answers it. */
    const wrap = el('div', 'im-searchwrap');
    wrap.appendChild(lucide('search', 16));
    const search = el('input', 'search im-search');
    search.placeholder = 'Search';
    search.setAttribute('aria-label', 'Search indicators');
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
      kbIdx = -1;
      rowEls = [];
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
      /* TYPING SEARCHES EVERYTHING. The category filters the list you browse; it must not narrow
         the list you search, because nobody who types "rsi" while Profiles happens to be selected
         is asking for the RSIs among the profiles - they are asking for RSI, and getting "nothing
         matches" for a thing the menu has is the dialog calling itself empty. The reference works
         this way for the same reason. */
      const rows = catalogue()
        .filter((ind) => tokens.length || cat === 'All' || ind.cat === cat)
        .map((ind) => ({
          ind,
          s: tokens.length
            ? rankOne({ label: ind.name, path: ind.abbrev || ind.id, page: ind.cat,
              keywords: `${ind.abbrev || ''} ${ind.group || ''} ${ind.note || ''}` }, tokens)
            : 1,
        }))
        .filter((r) => r.s > 0);
      if (tokens.length) rows.sort((a, b) => b.s - a.s || a.ind.name.length - b.ind.name.length);

      /* WHAT IS ALREADY ON, FIRST, on a phone.
       *
       * Turning an indicator OFF is at least as common as turning one on, and the only way to do
       * it was to remember its name and find it again among thirty-four alphabetical rows - on a
       * desktop you can also click its legend or its pane header, and a phone has neither the
       * room nor the pointer for those. Two rows of heading buy back the whole of that.
       *
       * Phone only, and not while searching or inside a category: a search result reordered by
       * state is a search result that does not answer what was typed. */
      const isOn = (ind) => !ind.tool && !!api.get(ind.path);
      const groups = (PHONE && !tokens.length && cat === 'All' && rows.some((r) => isOn(r.ind)))
        ? [
          { head: 'On this chart', rows: rows.filter((r) => isOn(r.ind)) },
          { head: 'Everything', rows: rows.filter((r) => !isOn(r.ind)) },
        ]
        : [{ head: '', rows }];

      for (const group of groups) {
        if (group.head) list.appendChild(el('div', 'im-group', group.head.toUpperCase()));
      for (const { ind } of group.rows) {
        shown++;
        const on = ind.tool ? false : !!api.get(ind.path);
        const row = el('div', 'im-row' + (on ? ' on' : ''));

        /* The star decides whether this one gets a chip in the toolbar. Membership belongs HERE,
           beside the full name and the description, rather than in a settings page: the moment
           anyone wants a thing on the toolbar is the moment they have just found it. */
        /* NOT ON A PHONE, and this was worse than clutter. The star waits for a pointer -
           `opacity: 0` until :hover - and a touch screen has no hover, so on a phone it was an
           invisible 16-point button at the head of all thirty-four rows, live, and one thumb's
           width from the name. What it toggles is membership of the toolbar's favourites row,
           which a phone does not draw at all. So it did nothing visible and stole the tap. */
        let star = null;
        if (!PHONE) {
          const starred = favouriteIndicators().includes(ind.id);
          star = el('button', 'im-star' + (starred ? ' on' : ''));
          star.type = 'button';
          star.appendChild(starGlyphs(16));
          star.title = 'Show this in the toolbar';
          star.setAttribute('aria-pressed', String(starred));
          star.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleFavouriteIndicator(ind.id);
            star.classList.toggle('on');
            star.setAttribute('aria-pressed', String(star.classList.contains('on')));
            /* The solid glyph arrives with a short scale-in when it is CHOSEN; a repaint of a row
               that was already starred draws it settled. That is the difference between a control
               answering the hand and a page redrawing itself. */
            star.classList.toggle('pop', star.classList.contains('on'));
            if (api.refreshChrome) api.refreshChrome();
          });
        }

        const imTick = el('span', 'im-tick');
        if (on) imTick.appendChild(lucide('check', 14));
        if (on && ind.path === flashPath) imTick.classList.add('pop');
        /* Name and note in one column: the name in the row's own weight, the sentence under it in
           the dim ink. Two lines rather than one, because a note appended to a name reads as part
           of the name and every row of thirty-four then has to be parsed rather than scanned. */
        const label = el('div', 'im-label');
        label.appendChild(el('span', 'im-name', ind.name));
        if (ind.note) label.appendChild(el('span', 'im-note', ind.note));
        if (star) row.appendChild(star);
        row.append(imTick, label, el('span', 'im-abbrev', ind.abbrev));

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
        } else {
          /* THE SLOT STAYS. A tool row - one that arms the pointer rather than toggling a
             drawing - has no settings window behind it, so it grew no gear, and without the gear
             its short code slid twenty-four pixels further right than every other row's. One
             ragged entry in a column of thirty is the kind of fault nobody can name and everybody
             sees. The row keeps the space; only the button is absent. */
          row.appendChild(el('span', 'im-gearslot'));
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
          /* The finger's receipt, the same tick closing a tab gives: adding or removing an
             indicator is a state change the eye can miss on a phone, so the hand confirms it. */
          pulse();
          flashPath = api.get(ind.path) ? ind.path : null;
          /* The search empties after each add - "I typed OI, clicked it, now I want CVD" -
             so the next indicator starts from a clean box instead of a backspace ritual. */
          if (query) {
            query = '';
            search.value = '';
            search.focus();
          }
          renderList(); // repaint in place so several can be toggled without reopening
          flashPath = null;
        });
        list.appendChild(row);
        rowEls.push(row);
      }
      }
      /* The empty state repeats the question, so a typo answers itself on sight. */
      if (!shown) {
        list.appendChild(el('div', 'muted pad', tokens.length
          ? `Nothing matches "${query.trim()}"`
          : 'Nothing in this category'));
      }
    };

    search.addEventListener('input', () => {
      query = search.value;
      renderList();
    });
    const paintKb = () => {
      rowEls.forEach((r, i) => r.classList.toggle('kb', i === kbIdx));
      if (kbIdx >= 0) rowEls[kbIdx].scrollIntoView({ block: 'nearest' });
    };
    /* The hand takes over from the keyboard the moment it moves - one highlight at a time.
       mousemove, not mouseover: arrowing scrolls rows under a stationary cursor, and Chrome
       fires mouseover for that, which would kill the highlight the arrow key just placed. */
    list.addEventListener('mousemove', () => {
      if (kbIdx >= 0) { kbIdx = -1; paintKb(); }
    });
    /* The whole window works from the search box: type to rank, arrows to walk the list, Enter
       to toggle the walked-to row - or the best match when nothing has been walked to - Escape
       to leave. The reference dialogs all read this way, and it is what makes two keystrokes
       and Enter faster than the mouse. */
    search.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        if (!rowEls.length) return;
        kbIdx = e.key === 'ArrowDown'
          ? Math.min(kbIdx + 1, rowEls.length - 1)
          : Math.max(kbIdx - 1, 0);
        paintKb();
      } else if ((e.key === 'Home' || e.key === 'End') && kbIdx >= 0) {
        /* Only while already walking: with the caret in the box, Home and End belong to the
           text until the arrows have said the list is what is being driven. */
        e.preventDefault();
        e.stopPropagation();
        kbIdx = e.key === 'Home' ? 0 : rowEls.length - 1;
        paintKb();
      } else if (e.key === 'Enter') {
        e.stopPropagation();
        const target = kbIdx >= 0 ? rowEls[kbIdx] : list.querySelector('.im-row');
        if (target) target.click();
      } else if (e.key === 'Escape') {
        closeWindow(WIN_ID);
      }
    });

    renderSide();
    renderList();
    /* "Indicators, metrics & order flow" is a desktop title bar's worth of words. In a 390pt
       sheet head it renders as "Indicators, metrics & order fl..." - a title that ends mid-word,
       which is the exact texture people call generated. */
    openWindow({
      id: WIN_ID,
      title: PHONE ? 'Indicators' : 'Indicators, metrics & order flow',
      body: root,
      w: 780,
      h: 620,
    });
    /* NOT ON A PHONE. Focusing the box raises the keyboard, which takes half the screen and
       covers the list this window exists to show - so it opens showing four rows of thirty-four
       and an answer to a question nobody asked yet. On a desktop the focus costs nothing and
       saves a click, which is why it stays there. */
    softFocus(search);
  };

  paint();
}
