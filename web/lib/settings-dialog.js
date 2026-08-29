/* The settings window.
 *
 * Two-level navigation, matching the reference tool: a tab strip across the top for the major
 * surfaces (chart, the two composite profiles, big trades, markers, TPO), a nav tree down the left
 * for pages within the active tab, a breadcrumb so you always know where you are, and a footer.
 *
 * It lives in a draggable, resizable in-app window, so the chart stays visible and live while you
 * change things - the only way to judge a colour or a threshold is to watch it take effect.
 *
 * Controls are GENERATED from the settings tree. A row in the layout that names a field which does
 * not exist renders as a visible gap rather than silently vanishing, so the layout and the tree
 * cannot drift apart unnoticed.
 */

import { saveSettings, resetSettings, defaults } from './settings.js';
import { makePick } from './menu.js';
import { askConfirm } from './ask.js';
import { TABS, PAGES, GROUP_TO_PAGE } from './settings-layout.js';
import { markerActionValues, markerColorFollowers } from './settings-exo.js';
import { colorField } from './color-field.js';
import { posField } from './pos-field.js';
import { DASH_PATTERNS } from './draw.js';
import { openWindow, closeWindow } from './window.js';
import { withAppearanceDefaults } from './appearance.js';
import { lucide } from './icons.js';
import { attachTip } from './chrome.js';
import { norm, tokenise, haystacks, score } from './search-match.js';
import { PHONE } from './device.js';

const WIN_ID = 'settings';

/* Every control gets a stable id so its label can point at it.
 *
 * The labels were built as <label> siblings of their control, with no `for` and no wrapping - so
 * clicking the word "Show POC" did nothing, in a tree of eight hundred rows where the checkbox is
 * a 16px target and the label beside it is two hundred pixels wide. A label that does not activate
 * its input is the single most common form defect there is. */
let fieldSeq = 0;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

let state = { tab: 'chart', page: 'dataSource' };

/* HELP THAT IS THERE WHEN IT IS ASKED FOR, AND NOT BEFORE.
 *
 * Every field in this tree carries a sentence or two explaining it, and every one of them used to
 * be printed under its own row. Fifteen controls on a page therefore meant sixty lines of prose
 * standing between the reader and the fifteen things they came to set - so the page could not be
 * scanned, and the owner's verdict on it was simply "the settings are confusing".
 *
 * The reference is unanimous and was captured rather than remembered: TradingView's chart settings
 * are label-and-control rows with grey section heads and NOTHING else, and the one control on the
 * page that needs explaining wears a small circled question mark that answers on hover. Exocharts'
 * own DOM panel holds a hundred and seventy settings in the same shape. A dense settings tree is
 * read by scanning, and prose does not scan.
 *
 * So the sentence moves behind a mark on the row it belongs to. Hover it and the app's own tooltip
 * says it; press it and the sentence stays open under the row, which is the answer for a phone,
 * where there is no hover, and for anyone comparing two of them. Nothing is lost and nothing is
 * printed before it is wanted.
 */
function addHelp(row, label, name, text) {
  if (!text) return;
  const why = el('button', 'fld-why', '?');
  why.type = 'button';
  why.setAttribute('aria-label', `What "${name}" does`);
  why.setAttribute('aria-expanded', 'false');
  /* The app's own tooltip rather than a `title`: the browser's takes a second to appear, cannot
     wrap a paragraph, and is styled by the operating system. */
  attachTip(why, name, '', text);
  let block = null;
  why.addEventListener('click', (e) => {
    /* A button is interactive content, so the label around it does not activate its checkbox -
       but the settings page also arms whole rows on a phone, and that one does need telling. */
    e.preventDefault();
    e.stopPropagation();
    if (!block) {
      block = el('div', 'fld-help', text);
      row.appendChild(block);
    }
    const on = block.classList.toggle('on');
    why.classList.toggle('on', on);
    why.setAttribute('aria-expanded', on ? 'true' : 'false');
  });
  label.appendChild(why);
}

/** Build one control for a `group.key` path. Returns null when the path is unknown. */
/** A preview writes the live tree and repaints - and never saves. */
const previewOf = (S, ctx) => (g, k, v) => {
  if (S[g] && S[g].fields[k] && ctx && typeof ctx.apply === 'function') {
    S[g].fields[k].value = v;
    ctx.apply();
  }
};

/**
 * A row's label, plus the two or three words that say what it is.
 *
 * `dOpen` is not a label, it is an abbreviation of one, and a panel of nine of them is a panel
 * nobody can fill in. The gloss rides on the same line in dim type - `dOpen  period open` - which
 * costs no height, keeps the code as the thing the eye lands on, and leaves the full sentence to
 * the hover.
 */
function labelFor(spec, text) {
  const label = el('label', 'fld-label', text);
  if (spec && typeof spec === 'object' && spec.gloss) {
    label.appendChild(el('span', 'fld-gloss', spec.gloss));
  }
  return label;
}

/* Dim is not enough on its own: a greyed checkbox that still takes the click is a control that
 * lies twice. Native inputs get `disabled`; the composites - a colour field, the app's own picker -
 * are spans full of buttons, so those are turned off with `inert`, which is the one attribute that
 * removes an entire subtree from clicks, focus and the tab order in one word. */
function disableRow(built) {
  for (const b of built) {
    if ('disabled' in b.input) b.input.disabled = true;
    b.input.setAttribute('inert', '');
  }
}

function buildControl(path, S, commit, preview) {
  const [g, k] = path.split('.');
  const field = S[g] && S[g].fields[k];
  if (!field) return null;

  let input = null;

  if (field.kind === 'bool') {
    input = el('input');
    input.type = 'checkbox';
    input.checked = !!field.value;
    input.addEventListener('change', () => commit(g, k, input.checked));
  } else if (field.kind === 'num') {
    input = el('input');
    input.type = 'number';
    input.value = field.value;
    if (field.min != null) input.min = field.min;
    if (field.max != null) input.max = field.max;
    if (field.step != null) input.step = field.step;
    input.addEventListener('change', () => {
      let v = Number(input.value);
      if (!Number.isFinite(v)) v = field.value;
      if (field.min != null) v = Math.max(field.min, v);
      if (field.max != null) v = Math.min(field.max, v);
      input.value = v;
      commit(g, k, v);
    });
  } else if (field.kind === 'pick' && !field.pos) {
    /* The app's own menu, not the operating system's - see makePick, which every dialog shares.
       A field marked `dash` hands makePick the pattern for each option, so the menu and the closed
       face DRAW the line instead of spelling out "ShortDash2". Same door either way: the value
       committed is still the pattern's name. */
    const opts = field.dash
      ? field.options.map((o) => ({ id: String(o), label: String(o), dashPreview: DASH_PATTERNS[o] || [] }))
      : field.options.map(String);
    input = makePick(opts, String(field.value), (v) => {
      field.value = v;
      commit(g, k, v);
    });
  } else if (field.kind === 'pick' && field.pos) {
    /* A position is a place, so its control is a picture of the place - see pos-field.js. It is
       still a `pick` underneath, with the same seven option strings, so storage, templates, search
       and the settings audit all treat it as the dropdown it would otherwise have been. */
    input = posField(field.value, (v) => {
      field.value = v;
      commit(g, k, v);
    }, {
      color: field.posColor && S[g] && S[g].fields[field.posColor]
        ? S[g].fields[field.posColor].value : null,
      fallback: () => {
        const f = field.posFallback;
        if (!f) return null;
        const side = S[f[0].split('.')[0]]?.fields[f[0].split('.')[1]]?.value;
        const align = S[f[1].split('.')[0]]?.fields[f[1].split('.')[1]]?.value;
        return `${side === 'Left end' ? 'Left' : 'Right'} ${
          align === 'On the line' ? 'on' : align === 'Below the line' ? 'below' : 'above'}`;
      },
    });
  } else if (field.kind === 'rows') {
    input = el('div', 'rowpick');
    for (const o of field.options) {
      const b = el('button', 'chip' + (field.value.includes(o) ? ' on' : ''), o);
      b.addEventListener('click', () => {
        const next = field.value.includes(o)
          ? field.value.filter((x) => x !== o)
          : [...field.value, o];
        commit(g, k, next);
        b.classList.toggle('on');
      });
      input.appendChild(b);
    }
  } else if (field.kind === 'text') {
    // label prefixes: POC:, TPOs:, ST, PH. Short, so the input is sized to what it holds.
    input = el('input', 'txt');
    input.type = 'text';
    input.value = field.value;
    input.size = 8;
    input.addEventListener('change', () => commit(g, k, input.value));
  } else if (field.kind === 'color') {
    /* Swatch, hex field, and a palette of the colours this chart is actually configured in.
       The native picker still exists behind More in that palette - choosing visually is a real
       need - but it is no longer the DEFAULT gesture, because a 250px operating-system panel
       landing in the middle of a settings dialog buries the thing most people came to do, which
       is type a hex code they already have. */
    /* WHAT IT WAS BEFORE THE PICKER OPENED. The preview below writes the tree as the pointer
       moves - that is how a colour can be judged against the chart - so by the time the commit
       lands the old value is gone. A period colour needs it to know which levels were following
       it, and this is the last moment it is still readable. */
    const was = field.value;
    input = colorField(
      field.value,
      (v) => commit(g, k, v, was),
      /* live preview: the tree value moves and the chart repaints, but nothing saves - commit
         alone writes to disk, so Cancel simply replays the old value through the same door */
      preview ? (v) => preview(g, k, v) : undefined,
    );
  }

  if (!input) return null;
  input.classList.add('fld-input');
  /* A stable id so the row's label can point at it. Only for the controls a label can actually
     activate - a colour field is a composite of several elements and `for` would target the
     wrapper, which does nothing. */
  if (!input.id && !field.pos && (field.kind === 'bool' || field.kind === 'num' || field.kind === 'pick')) {
    input.id = `fld-${g}-${k}-${++fieldSeq}`;
  }
  if (field.disabled) {
    input.disabled = true;
    input.title = typeof field.disabled === 'string' ? field.disabled : 'Not available yet';
  }
  return { input, field };
}


/* ------------------------------------------------------- search across every page

 * TradingView has about eighty chart settings and this has eight hundred and seventy-five,
 * because it is matching a tool that is settings-maximal. At eighty you browse; at eight hundred
 * you cannot, and no amount of grouping fixes that - the problem is not that the tree is badly
 * shaped, it is that finding one control means knowing which of sixty pages its author filed it
 * under. Search is the answer scale asks for, and it is exactly why the reference does not need
 * one and this does.
 *
 * Two views, because there are two questions people actually ask of a settings window:
 * "where is the thing that does X" - which is search - and "what have I changed" - which is
 * everything differing from its default, and which is otherwise unanswerable at this size.
 */

/**
 * Every field in the TREE, with the page it lives on where it has one.
 *
 * Indexing the layout alone missed a hundred and eighteen settings - fourteen on Net Longs,
 * fourteen on Net Shorts, eight on the big trades pane - which exist, are read by the renderer,
 * and appear on no page anywhere. They were unreachable through the settings window entirely, and
 * a search that indexed only what was already reachable would have been the one tool that could
 * have found them, quietly declining to.
 *
 * So the tree is the source and the layout is an annotation on it. A field with no page still
 * turns up in search, labelled with its group, and can be changed there - which is strictly better
 * than being invisible, and does not pretend the layout gap has been fixed.
 */
function buildIndex(S) {
  const where = new Map();       // path -> { tab, page, tabId, pageId, label, rowPath }
  for (const tab of TABS) {
    for (const page of PAGES[tab.id] || []) {
      for (const spec of page.rows || []) {
        if (!spec || spec.note || spec.head || spec.info || spec.infoSource || spec.button) continue;
        const paths = spec.row ? spec.row : [typeof spec === 'string' ? spec : spec.path];
        /* WHICH ROW THIS FIELD IS PART OF.
         *
         * A level row is five fields - the switch, two colours and two tag positions - and the
         * layout gives all five the same label, because on the page they are five columns under
         * one word. In a list of results they were five identical lines: searching the markers
         * returned "dEQ" five times, then "wEQ" five times, and the switch somebody was looking
         * for was below the fold. The row they share is what the reader means, and its first
         * field is what the page hangs the row off - so that is what a result points at. */
        const primary = paths.find((p) => typeof p === 'string');
        /* SHARED means the row's label names several fields at once - "Rekt colour, long / short"
           is two colours under one word, which is right on a page where they sit side by side and
           wrong in a flat list, where it printed the same line twice with two different swatches
           and nothing to say which was which. */
        const shared = paths.filter((p) => typeof p === 'string').length > 1;
        for (const path of paths) {
          if (typeof path !== 'string' || where.has(path)) continue;
          where.set(path, {
            tab: tab.label,
            page: page.label,
            tabId: tab.id,
            pageId: page.id,
            label: (typeof spec === 'object' && spec.label) || null,
            shared,
            rowPath: primary,
          });
        }
      }
    }
  }

  const out = [];
  for (const [g, group] of Object.entries(S)) {
    for (const [k, field] of Object.entries(group.fields || {})) {
      const path = `${g}.${k}`;
      const w = where.get(path);
      out.push({
        path,
        field,
        label: (w && w.label) || field.label || k,
        /* The field's OWN name, for the places that show one field per line. */
        ownLabel: field.label || (w && w.label) || k,
        shared: !!(w && w.shared),
        /* No main-window page does NOT mean nowhere: most of these live in the indicator's own
           window, which is a door the search can open. The group id travels so jumpTo can. */
        tab: w ? w.tab : null,
        page: w ? w.page : (group.title || g),
        tabId: w ? w.tabId : null,
        pageId: w ? w.pageId : null,
        groupId: g,
        rowPath: (w && w.rowPath) || path,
      });
    }
  }
  return out;
}

/* The matcher is shared with the indicator picker - see search-match.js. Two search boxes over
   one vocabulary had two different matchers, and one could find things the other could not. */

/* THE WORDS A PAGE IS ASKED FOR BY, where they are not in its own name.
 *
 * A page is a destination, and destinations are what people type: "auto markers", "footprint",
 * "value area". The nav has always held them and the search did not, so the one thing the box was
 * least able to find was the page whose name somebody had just read off a tab. */
const PLACE_WORDS = {
  markers: 'auto markers levels horizontal lines daily weekly monthly session opening',
  mrkSettings: 'auto markers master switch presets levels lines tags',
  mrkDay: 'today developing day dopen dhigh dlow dpoc dvah dval',
  mrkPrevDay: 'yesterday previous day pdh pdl pdc pdopen pdhigh pdlow pdvah pdval',
  mrkWeek: 'this week weekly whigh wlow wpoc',
  mrkPrevWeek: 'last week previous week pwhigh pwlow',
  mrkMonth: 'this month monthly mopen mhigh mlow',
  mrkPrevMonth: 'last month previous month pmhigh pmlow',
  cluster: 'footprint cells bid ask delta ladder heat',
  candle: 'bars candles wicks body colours',
  va: 'value area vah val poc developing',
  imbalance: 'imbalance diagonal stacked boxes ratio',
  volume: 'volume profile histogram',
  axis: 'price scale axis grid labels',
  session: 'sessions trading hours split day boundary',
  dataSource: 'symbol venue exchange market data source',
  fpbs: 'footprint bar statistics strip rows',
  rekt: 'liquidations forced closes rekt',
  timer: 'countdown bar close timer',
  liquidity: 'liquidity heatmap depth',
  tpo: 'tpo market profile letters',
  big: 'big trades prints whales bubbles',
  cpl: 'composite profile left',
  cpr: 'composite profile right',
  info: 'legend ohlc header watermark',
};

/**
 * Every PAGE in this window as something the search can return.
 *
 * @returns {object[]} the same shape a field result has, marked kind 'place'
 */
/** The section headings printed on a page, as one string of words it can be found by. */
function headingsOf(page) {
  return (page.rows || [])
    .map((r) => (r && typeof r === 'object' ? r.head : null))
    .filter(Boolean)
    .join(' ');
}

function buildPlaces() {
  const out = [];
  for (const tab of TABS) {
    const pages = PAGES[tab.id] || [];
    const first = pages[0];
    out.push({
      kind: 'place',
      label: tab.label,
      tab: tab.label,
      page: first ? first.label : tab.label,
      tabId: tab.id,
      pageId: first ? first.id : null,
      keywords: `${PLACE_WORDS[tab.id] || ''} ${pages.map((p) => p.label).join(' ')}`,
    });
    for (const page of pages) {
      out.push({
        kind: 'place',
        label: page.label,
        tab: tab.label,
        page: page.label,
        tabId: tab.id,
        pageId: page.id,
        /* Its OWN words, not its section s. The section is where the page lives, and a page that
           matched nothing but the name of the section it is in is not an answer to anything -
           every page in the section would answer identically. Searching "auto markers" should
           offer the Auto-Markers section, once, and then the controls. */
        /* ...and its own SECTION HEADINGS, which are the words actually printed on it: "the size
           filter", "how a cell is shaded", "naked points of control". Somebody who has read a page
           once looks for it by what they read, and those phrases existed nowhere in the index -
           a page could be found by its tab name and by nothing it says. */
        keywords: `${PLACE_WORDS[page.id] || ''} ${headingsOf(page)}`,
      });
    }
  }
  return out;
}

/* THE RESULTS, in the order somebody reads them.
 *
 * Pages first, under their own caption, because "take me to the auto-markers" is the request the
 * box gets most and it used to be the one thing it could not answer - the nav held every page
 * name and the index held none of them. Then the settings themselves, one row per row of the
 * page rather than one per field: a level is five fields wearing the same label, and five
 * identical lines is a list that answers nothing.
 */
/* HOW MANY OF EACH the sheet holds.
 *
 * Ten of one kind is not a list, it is a wall. Every page in a section matches that section by
 * name - all nine Auto-Markers pages answer "auto markers" - so an unsplit top ten came back as
 * ten page names and not one control, which is the same failure as before with the halves
 * swapped. Four destinations is enough to name the section and its main pages; the rest of the
 * sheet belongs to the thing that was actually asked for. */
const MAX_PLACES = 4;
const MAX_FIELDS = 8;
const MAX_RESULTS = 10;

/**
 * The ranked answer to one query: destinations first, then settings.
 *
 * @param {object} S  the settings tree
 * @param {string} q  what was typed
 * @returns {object[]} index entries, each carrying kind, label and where it lives
 */
export function searchResults(S, q) {
  const tokens = tokenise(q);
  if (!tokens.length) return [];
  const places = [];
  for (const it of buildPlaces()) {
    const sc = score(it, haystacks(it), tokens);
    if (sc > 0) places.push({ it, s: sc });
  }
  /* One entry per ROW. The best-scoring field in a row speaks for it, and the row's own first
     field is what the result points at, because that is what the page hangs the row off. */
  const rows = new Map();
  for (const it of buildIndex(S)) {
    const sc = score(it, haystacks(it), tokens);
    if (sc <= 0) continue;
    const key = it.tabId ? `${it.tabId}|${it.pageId}|${it.rowPath}` : it.path;
    const held = rows.get(key);
    if (!held || sc > held.s) rows.set(key, { it: held ? { ...it, path: held.it.path } : it, s: sc });
  }
  const byScore = (x, y) => y.s - x.s || x.it.label.length - y.it.label.length;
  /* ONE ROW PER DESTINATION. A section and the page it opens on are the same click - offering
     "Auto-Markers" and "Markers" as two answers to one query spends a line saying nothing and
     asks the reader to work out the difference, which is that there is none. */
  const seen = new Set();
  const top = [];
  for (const r of places.sort(byScore)) {
    const key = `${r.it.tabId}|${r.it.pageId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    top.push(r);
    if (top.length >= MAX_PLACES) break;
  }
  const fields = [...rows.values()].sort(byScore).slice(0, MAX_FIELDS);
  /* Places first, and the cap is on the pair: a query that matches four pages leaves six lines
     for the controls, and one that matches no page gives all ten to them. */
  return [...top, ...fields].slice(0, MAX_RESULTS).map((r) => r.it);
};

/** Does this field still hold what it shipped with - for THIS appearance? See the Changed view. */
function isDefault(path, field, base) {
  const [g, k] = path.split('.');
  const d = base[g] && base[g].fields[k];
  if (!d) return true;
  return JSON.stringify(d.value) === JSON.stringify(field.value);
}

/** The flat results list that replaces the nav and page when searching or filtering. */
function renderFlat(items, S, commit, onJump, ctx) {
  const body = el('div', 'set-page set-results');
  if (!items.length) {
    /* Two different empty pages reach here, and they are not the same news. "Nothing matches" is
       an answer about the search; with the Changed filter on and no query, the honest answer is
       that every one of eight hundred settings is still at its default - which is worth being
       told plainly rather than dressed as a failed search. */
    const q = (state.query || '').trim();
    body.appendChild(el('div', 'muted pad', q
      ? `Nothing in the settings tree matches "${q}".`
      : 'Every setting is still at its default.'));
    return body;
  }
  for (const it of items.slice(0, 220)) {
    const built = buildControl(it.path, S, commit, previewOf(S, ctx));
    if (!built) continue;
    const row = el('div', 'fld' + (built.field.disabled ? ' fld-disabled' : ''));
    row.dataset.path = it.path;
    const label = el('label', 'fld-label');
    if (built.input.id) label.htmlFor = built.input.id;
    /* One field per line here, so a row label that names two of them cannot be the name. */
    label.appendChild(el('span', 'set-rlabel', it.shared ? it.ownLabel : it.label));
    /* WHERE it lives, and clickable. A result with no address teaches nothing: found once, and
       still unfindable the next time without searching again. */
    if (it.tabId) {
      const where = el('button', 'set-where', `${it.tab} › ${it.page}`);
      where.type = 'button';
      where.title = 'Go to this page';
      where.addEventListener('click', () => onJump(it.tabId, it.pageId));
      label.appendChild(where);
    } else {
      /* No page in THIS window owns it - but its indicator's own window almost certainly does,
         and that is a button worth offering rather than a shrug. */
      const where = el('button', 'set-where', it.page);
      where.type = 'button';
      where.title = 'Open this setting where it lives';
      where.addEventListener('click', () => onJump(null, null, it));
      label.appendChild(where);
    }
    row.appendChild(label);
    row.appendChild(built.input);
    addHelp(row, label, it.shared ? it.ownLabel : it.label, built.field.help);
    body.appendChild(row);
  }
  if (items.length > 220) {
    body.appendChild(el('div', 'muted pad', `${items.length - 220} more - narrow the search`));
  }
  return body;
}

export function renderPage(page, S, commit, ctx, onAction) {
  const body = el('div', 'set-page');

  /* A row can declare that it only means something while another switch is on - `gate:
   * 'mrkDay.enable'`. Ticking pdHigh under a period whose master switch is off, then hunting the
   * chart for a line that was never going to be drawn, is the kind of bug a settings panel
   * INVENTS: every control worked, and the panel still lied. A gated row is dimmed and inert, so
   * the dependency is visible before the click rather than inferred after it. */
  const gateOff = (spec) => {
    const path = spec && spec.gate;
    if (!path) return false;
    const [g, k] = path.split('.');
    const f = S[g] && S[g].fields[k];
    if (!f) return false;
    /* `gateWhenOn` inverts it, for the row that only means something while its switch is OFF -
       "round to this many rows" is dead while "sit exactly where they were measured" is on. */
    return spec.gateWhenOn ? !!f.value : !f.value;
  };

  for (const spec of page.rows) {
    const off = gateOff(spec);

    // explanatory copy, as the reference has beneath several controls
    if (spec && spec.note) {
      body.appendChild(el('div', 'set-note' + (off ? ' set-off' : ''), spec.note));
      continue;
    }
    if (spec && spec.head) {
      /* A COLUMN KEY. Two identical swatches in a row say nothing about which is the line and
         which is the label, and the reference answers that with a pair of glyphs so small they
         are decoration. One dim word over each column, printed once at the top of the list.

         Built as a `.fld` carrying a `.fld-multi`, not as a styled heading: the row's horizontal
         padding is set per THEME - the TradingView appearance insets it by 14px and the others do
         not - so a heading with its own padding lines up in one appearance and is a column out in
         the next. Sharing the row's own box means there is nothing left to keep in sync. */
      if (spec.columns) {
        const head = el('div', 'fld set-colhead' + (off ? ' set-off' : ''));
        head.appendChild(el('div', 'set-head', spec.head));
        const key = el('div', 'fld-multi');
        for (const c of spec.columns) key.appendChild(el('span', 'set-col', c));
        head.appendChild(key);
        body.appendChild(head);
        continue;
      }
      body.appendChild(el('div', 'set-head' + (off ? ' set-off' : ''), spec.head));
      continue;
    }

    // read-only block: session ranges and the like, which the reference prints as fixed text
    if (spec && spec.info) {
      body.appendChild(el('pre', 'set-info', spec.info));
      continue;
    }

    // the live data-source header the reference shows above a source page
    if (spec && spec.infoSource) {
      const d = (ctx && ctx.dataSource) || {};
      const box = el('div', 'set-source');
      box.innerHTML =
        `<b>${d.symbol || '-'}</b> <span>${d.venue || ''}</span>` +
        `<pre class="set-info">Tick: ${d.tick ?? '-'} , 1 Contract = ${d.contract ?? 1}</pre>`;
      body.appendChild(box);
      continue;
    }

    if (spec && spec.button) {
      /* A BUTTON THAT LOOKS LIKE ONE, in a row with the buttons beside it.

         These were ghost buttons - no border, no ground, a line of dim text with a hover - laid
         out one per line by nothing more than being inline elements that happened to wrap. Five
         presets rendered as five phrases adrift on the page, and the only way to find out they
         were clickable was to point at one. A group of actions is a group: one strip, one gap,
         real edges. */
      let strip = body.lastElementChild;
      if (!strip || !strip.classList.contains('set-btnrow')) {
        strip = el('div', 'set-btnrow');
        body.appendChild(strip);
      }
      const b = el('button', 'btn set-btn', spec.button);
      b.addEventListener('click', () => onAction(spec.action));
      strip.appendChild(b);
      continue;
    }

    // several controls on one line - colour pairs and triples
    if (spec && spec.row) {
      const built = spec.row.map((p) => buildControl(p, S, commit, previewOf(S, ctx))).filter(Boolean);
      if (!built.length) continue;
      /* Four or more controls on one line is a DENSE row - a level's switch, its two colours and
         its two tag positions. It fits beside a label on a desktop and does not on a phone, where
         the label column collapses to fifty pixels and the words wrap to four lines behind the
         checkbox. The class is what lets the narrow layout stack it instead of squeezing it. */
      const row = el('div', 'fld' + (built.length >= 4 ? ' fld-dense' : '') + (off ? ' fld-disabled' : ''));
      const multiLabel = labelFor(spec, spec.label || built[0].field.label);
      /* A MULTI ROW WHOSE FIRST CONTROL IS THE SWITCH is still a labelled switch - "Override
         Cluster Text color" names the checkbox, and the colour well beside it is what the switch
         turns on. Single rows have pointed their label at their control since forms existed;
         these never did, so on the one row shape where the box is smallest the two hundred
         points of words next to it did nothing at all. */
      if (built[0].input.type === 'checkbox' && built[0].input.id) {
        multiLabel.htmlFor = built[0].input.id;
      }
      row.appendChild(multiLabel);
      const cell = el('div', 'fld-multi');
      for (const b of built) {
        /* Each control in a multi row names itself on hover. In `dOpen [x][swatch][swatch]` the
           field labels are already "dOpen line colour" and "dOpen label colour" - they were simply
           never shown, because the row prints one label for three controls. */
        if (!b.input.title && b.field.label) b.input.title = b.field.label;
        cell.appendChild(b.input);
      }
      row.appendChild(cell);
      /* The sentence that says what the row IS. On a nine-row panel of four-letter level codes it
         is the difference between a form and a lesson. */
      const help = spec.help || (built.length === 1 ? built[0].field.help : null);
      addHelp(row, multiLabel, spec.label || built[0].field.label, help);
      if (spec.tip) row.title = spec.tip;
      if (off) disableRow(built);
      body.appendChild(row);
      continue;
    }

    const path = typeof spec === 'string' ? spec : spec.path;
    const built = buildControl(path, S, commit, previewOf(S, ctx));
    if (!built) {
      // Visible on purpose: a layout row naming a field that does not exist is a bug worth seeing.
      body.appendChild(el('div', 'set-missing', `${path} - not in settings tree`));
      continue;
    }
    const row = el('div', 'fld' + (built.field.disabled || off ? ' fld-disabled' : ''));
    row.dataset.path = path;
    const rowLabel = labelFor(spec, (typeof spec === 'object' && spec.label) || built.field.label);
    /* Clicking the word activates the control, as a form label has since forms existed. In a tree
       of eight hundred rows where the checkbox is a 16px target and the label beside it is two
       hundred pixels wide, this is not a nicety. */
    if (built.input.id) rowLabel.htmlFor = built.input.id;
    row.appendChild(rowLabel);
    row.appendChild(built.input);
    /* AND ON A PHONE THE WHOLE ROW DOES IT.
     *
     * The label is a real target on a desktop because it is two hundred pixels of text beside a
     * 16-point box. On a phone the box is 28 and the label is one or two words, which leaves most
     * of a 52-point row inert - you press beside the words and nothing happens, which reads as a
     * setting that would not take. The row is the target now, which is what every phone settings
     * list does. Not for text or number fields: a tap there has to reach the caret. */
    if (PHONE && built.input.type === 'checkbox' && !built.field.disabled && !off) {
      row.addEventListener('click', (e) => {
        if (e.target === built.input || e.target.closest('label, input, button, select')) return;
        built.input.click();
      });
    }
    const help = (typeof spec === 'object' && spec.help) || built.field.help;
    addHelp(row, rowLabel, (typeof spec === 'object' && spec.label) || built.field.label, help);
    if (typeof spec === 'object' && spec.tip) row.title = spec.tip;
    if (off) disableRow([built]);
    body.appendChild(row);
  }

  if (!body.children.length) body.appendChild(el('div', 'muted pad', 'nothing on this page yet'));
  return body;
}

/**
 * @param {string} [groupKey] legacy group id, e.g. 'va' - lands on the page that owns it
 * @param {object} api        { settings, apply, replaceSettings }
 */
export function openSettingsDialog(groupKey, api) {
  if (groupKey && GROUP_TO_PAGE[groupKey]) {
    const [tab, page] = GROUP_TO_PAGE[groupKey];
    state = { tab, page };
  }
  paint(api);
}

function paint(api, opts = {}) {
  const S = api.settings;

  const pages = PAGES[state.tab] || [];
  if (!pages.some((p) => p.id === state.page)) state.page = pages[0] ? pages[0].id : null;
  const page = pages.find((p) => p.id === state.page);

  const commit = (g, k, value, was) => {
    /* A period's colour is a default for its levels - see markerColorFollowers. `was` is what it
       held before the picker opened, because the live preview has already overwritten it. */
    const follow = k === 'color' ? markerColorFollowers(S, g, value, was) : null;
    S[g].fields[k].value = value;
    if (follow) {
      for (const [path, v] of Object.entries(follow)) {
        const [fg, fk] = path.split('.');
        if (S[fg] && S[fg].fields[fk]) S[fg].fields[fk].value = v;
      }
    }
    saveSettings(S);
    api.apply();
    if (follow) paint(api);
  };

  /* Buttons a panel can carry: the reference has a "Manage Sessions" button and per-group
     "Reset to defaults" links, and both do something here. */
  const onAction = (action) => {
    if (action === 'manageSessions') {
      state = { tab: 'chart', page: 'session' };
      paint(api);
      return;
    }
    /* The Auto-Markers buttons - the presets, and where the lines start. Both dialogs render the
       same page list - see markerPages - so both answer through the same function, or a button
       works through one door and is a dead control through the other. */
    {
      const values = markerActionValues(action);
      if (values) {
        for (const [path, value] of Object.entries(values)) {
          const [g, k] = path.split('.');
          if (S[g] && S[g].fields[k]) S[g].fields[k].value = value;
        }
        saveSettings(S);
        api.apply();
        paint(api);
        return;
      }
    }
    if (action && action.startsWith('resetGroup:')) {
      const id = action.slice('resetGroup:'.length);
      const fresh = defaults()[id];
      if (!fresh) return;
      for (const [k, f] of Object.entries(fresh.fields)) if (S[id].fields[k]) S[id].fields[k].value = f.value;
      saveSettings(S);
      api.apply();
      paint(api);
    }
  };

  const searching = !!((state.query || '').trim()) || !!state.changedOnly;

  const root = el('div', 'set-root');
  /* The dropdown lands on the row it jumped to, which means it has to find that row in the tree
     this paint is about to build - so the root goes back on the api rather than being looked up
     from the document, where two open settings windows would both answer. */
  api.root = root;

  /* --- top tab strip --- */
  const tabs = el('div', 'set-tabs');
  for (const t of TABS) {
    const b = el('button', 'set-tab' + (t.id === state.tab && !searching ? ' on' : ''), t.label);
    b.addEventListener('click', () => {
      state.query = '';
      state.changedOnly = false;
      state.tab = t.id;
      state.page = (PAGES[t.id] && PAGES[t.id][0] && PAGES[t.id][0].id) || null;
      paint(api);
    });
    tabs.appendChild(b);
  }

  tabs.appendChild(el('span', 'spacer'));

  /* Filter by what has been CHANGED. The other question a settings window is asked, and the one
     that is unanswerable at this size without help: eight hundred controls, and no way to see
     which dozen are not the shipped default. */
  const onlyChanged = el('button', 'set-tab set-filter' + (state.changedOnly ? ' on' : ''), 'Changed');
  onlyChanged.title = 'Show only settings that differ from their default';
  onlyChanged.addEventListener('click', () => {
    state.changedOnly = !state.changedOnly;
    if (state.changedOnly) state.query = '';
    paint(api);
  });
  tabs.appendChild(onlyChanged);

  /* The search is a SUGGESTION LIST, not a filter over the page behind it.
   *
   * It used to repaint the whole dialog on every keystroke into a flat results page - eight
   * hundred rows of live controls rebuilt per character, which is both slow and the wrong shape:
   * what anyone typing into a settings search wants is to GO somewhere, and a page of results is
   * a second thing to read before they can. A dropdown answers directly, and because it is the
   * only thing that re-renders it can do so on every keystroke without the window flickering.
   *
   * Enter with a row highlighted jumps to it. Enter with nothing highlighted still commits to the
   * full results page, which is the right fallback for "show me everything about colour". */
  const wrap = el('div', 'set-searchwrap');
  const search = el('input', 'set-search');
  search.type = 'search';
  /* "all settings" was a boast about the size of the tree, which is the reader s problem
     rather than a feature. */
  search.placeholder = 'Search settings';
  search.value = state.query || '';
  /* The glyph is what makes a text box read as a search box before it is read at all - and
     this one is the door to sixty pages, so it should be the most obviously usable thing in
     the strip rather than the smallest control in the window. */
  const glyph = lucide('search', 14);
  glyph.classList.add('set-searchicon');
  /* THE CLEAR, drawn rather than inherited. `type=search` earns the field Escape-to-clear and the
     engine's own clear glyph, and that glyph is the browser's - a bold cross, noticeably heavier
     than the magnifier at the other end of the same field. It is hidden product-wide now
     (controls.css), so the field draws the one the rest of the chrome uses, and only once there
     is something to clear: a permanent cross in an empty box is a control that does nothing. */
  const clear = el('button', 'set-searchclear');
  clear.type = 'button';
  clear.title = 'Clear';
  clear.tabIndex = -1;
  clear.appendChild(lucide('x', 14));
  clear.hidden = !search.value;
  const syncClear = () => { clear.hidden = !search.value; };
  /* mousedown, not click: the field blurs on click and the blur handler closes the sheet, so by
     the time a click landed the box had already given up focus. */
  clear.addEventListener('mousedown', (e) => {
    e.preventDefault();
    search.value = '';
    syncClear();
    search.focus();
    paintAc();
  });
  const ac = el('div', 'set-ac');
  ac.hidden = true;
  wrap.append(glyph, search, clear, ac);
  tabs.appendChild(wrap);

  let acItems = [];
  let acSel = -1;

  const closeAc = () => { ac.hidden = true; acItems = []; acSel = -1; };

  /* Land ON the setting, not merely on its page. A page can hold forty controls and "it is
     somewhere below" is most of the problem the search exists to solve. Returns whether the row
     was actually there, because that is what decides if another door has to be tried. */
  const landOn = (root, path) => {
    const row = root && root.querySelector(`[data-path="${CSS.escape(path)}"]`);
    if (!row) return false;
    row.scrollIntoView({ block: 'center' });
    row.classList.add('fld-found');
    setTimeout(() => row.classList.remove('fld-found'), 1400);
    return true;
  };

  const jumpTo = (it) => {
    closeAc();
    state.query = '';
    state.changedOnly = false;

    /* A PAGE is the whole answer to itself: there is no row to land on and nothing to flash. */
    if (it.kind === 'place') {
      state.tab = it.tabId;
      if (it.pageId) state.page = it.pageId;
      paint(api);
      return;
    }

    /* THE SETTING'S OWN WINDOW, when this one does not hold it.
     *
     * Two thirds of the tree is not laid out on a main-window page - the indicators keep their
     * fields in their own dialogs - and search results for those used to do NOTHING when picked:
     * no tab to switch to, so the click set no state, repainted the same page, and found no row.
     * Typing "vwap", getting eight VWAP rows and having every one of them refuse to open is
     * worse than not indexing them at all.
     *
     * api.openSettings is the door the rail and the pane gears already use: it opens the
     * indicator's own window when one exists and falls back to this tree when it does not. The
     * row is then searched for document-wide, because it is in a different window by design. */
    const elsewhere = () => {
      if (api.openSettings && it.groupId) api.openSettings(it.groupId);
      requestAnimationFrame(() => {
        if (!landOn(document, it.path)) {
          /* Nothing anywhere owns it: fall back to the flat results page, which renders a live
             control for every match - the setting is still changeable, just not re-homed. */
          state.query = it.label;
          paint(api);
          requestAnimationFrame(() => landOn(api.root, it.path));
        }
      });
    };

    if (it.tabId) {
      state.tab = it.tabId;
      state.page = it.pageId;
      paint(api);
      requestAnimationFrame(() => { if (!landOn(api.root, it.path)) elsewhere(); });
      return;
    }
    /* A group with a deep link but no row of its own: open that page first, then look. */
    const deep = GROUP_TO_PAGE[it.groupId];
    if (deep) {
      state.tab = deep[0];
      state.page = deep[1];
      paint(api);
      requestAnimationFrame(() => { if (!landOn(api.root, it.path)) elsewhere(); });
      return;
    }
    elsewhere();
  };

  const rank = (q) => searchResults(S, q);

  /** One row of the dropdown, with the run that matched marked. */
  const acRow = (it, i, tokens) => {
    const row = el('button', 'set-ac-row' + (it.kind === 'place' ? ' place' : '') + (i === acSel ? ' on' : ''));
    row.type = 'button';
    const name = el('span', 'set-ac-label');
    /* The matched run is marked so the eye can confirm WHY a row is here - which matters most for
       the rows found by acronym or synonym, where the letters typed appear nowhere in the label. */
    const label = it.label;
    const at = tokens.length ? norm(label).indexOf(tokens[0]) : -1;
    if (at >= 0) {
      name.append(label.slice(0, at));
      name.appendChild(el('b', null, label.slice(at, at + tokens[0].length)));
      name.append(label.slice(at + tokens[0].length));
    } else {
      name.textContent = label;
    }
    row.appendChild(name);
    const where = it.kind === 'place'
      ? (it.label === it.tab ? 'Section' : it.tab)
      : (it.tabId ? `${it.tab} › ${it.page}` : it.page);
    row.appendChild(el('span', 'set-ac-where', where));
    row.addEventListener('mouseenter', () => {
      acSel = i;
      for (const r of ac.querySelectorAll('.set-ac-row')) r.classList.remove('on');
      row.classList.add('on');
    });
    row.addEventListener('mousedown', (e) => { e.preventDefault(); jumpTo(it); });
    return row;
  };

  /* WHAT THE EMPTY BOX OFFERS.
   *
   * Focusing a search field and being shown nothing is a dead end at exactly the moment somebody
   * has admitted they do not know where to look. The six sections are the answer to "what is in
   * here", they are one click from any of the sixty pages, and they cost nothing to show. */
  const openers = () => TABS.map((t) => {
    const pages = PAGES[t.id] || [];
    return {
      kind: 'place',
      label: t.label,
      tab: t.label,
      page: pages[0] ? pages[0].label : t.label,
      tabId: t.id,
      pageId: pages[0] ? pages[0].id : null,
    };
  });

  const paintAc = () => {
    const q = search.value.trim();
    const tokens = tokenise(q);
    acItems = q ? rank(q) : openers();
    ac.innerHTML = '';
    /* The results scroll; the sheet does not. The hint below is a sibling of this list rather
       than its last row, because a footer inside the scrolling part gets cut in half by the
       sheet's own max-height - which is exactly what it used to do. */
    const list = el('div', 'set-ac-list');
    ac.appendChild(list);
    if (!acItems.length) {
      list.appendChild(el('div', 'set-ac-empty', `Nothing matches "${q}".`));
      place();
      ac.hidden = false;
      return;
    }
    acSel = q ? 0 : -1;
    let caption = null;
    acItems.forEach((it, i) => {
      /* A caption per kind, printed once. Two lists in one sheet without them is a list whose
         order looks arbitrary. */
      const kind = it.kind === 'place' ? (q ? 'Pages' : 'Jump to') : 'Settings';
      if (kind !== caption) {
        caption = kind;
        list.appendChild(el('div', 'set-ac-cap', kind));
      }
      list.appendChild(acRow(it, i, tokens));
    });
    ac.appendChild(el('div', 'set-ac-hint', 'Up and down to move, Enter to open'));
    place();
    ac.hidden = false;
  };

  /* Positioned in VIEWPORT coordinates, not inside the tab strip.
   *
   * The strip is a horizontal scroll container, and a scroll container clips its children on both
   * axes - an absolutely positioned dropdown inside it is cut off at the strip's own height, which
   * is twenty-nine pixels. Fixed escapes that, and nothing above it carries a transform, which is
   * the one thing that would break the escape. */
  function place() {
    const r = search.getBoundingClientRect();
    const W = Math.max(360, r.width);

    /* IT HANGS FROM THE FIELD'S RIGHT EDGE, not its left.
     *
     * The sheet is wider than the box that opens it - 360 against 232 - and it used to be pinned
     * left, so every result list stuck a hundred and twenty pixels of itself out past the right
     * side of the settings window and over the chart behind it. A dropdown that overhangs the
     * window it belongs to reads as a thing that has come loose. Right-aligned, the overhang is
     * on the inside, where there is a window to overhang.
     *
     * Then clamped to the WINDOW rather than to the viewport: the settings window is draggable
     * and resizable, and near the screen edge a viewport clamp still leaves the sheet half on the
     * chart. The window's own box is the honest bound; the viewport is the fallback when the
     * sheet is opened from something that is not in a window. */
    const host = api.root && api.root.closest('.win');
    const hb = host ? host.getBoundingClientRect() : null;
    const lo = Math.max(8, hb ? hb.left + 4 : 8);
    const hi = Math.min(innerWidth - 8, hb ? hb.right - 4 : innerWidth - 8);

    let left = r.right - W;
    if (left + W > hi) left = hi - W;
    if (left < lo) left = lo;
    ac.style.left = `${left}px`;
    ac.style.top = `${r.bottom + 6}px`;
    ac.style.width = `${Math.min(W, Math.max(220, hi - lo))}px`;
    /* And it never runs off the bottom either: whatever room is left below the field, less a
       margin, capped at the sheet's own height. */
    ac.style.maxHeight = `${Math.max(160, Math.min(340, innerHeight - r.bottom - 20))}px`;

    /* THE LIST ENDS ON A WHOLE ROW.
     *
     * A scrolling list whose box is an arbitrary height cuts its last visible row through the
     * middle of the letters - a sliced row reads as a rendering fault rather than as "there is
     * more below", which is the one thing it is trying to say. Rounding the list's own height
     * down to a whole number of rows costs at most one row's worth of space and is the difference
     * between a list that scrolls and a list that looks broken. */
    const list = ac.querySelector('.set-ac-list');
    const row = list && list.querySelector('.set-ac-row');
    if (!list || !row) return;
    list.style.maxHeight = '';
    const rowH = row.getBoundingClientRect().height;
    const room = list.getBoundingClientRect().height;
    if (rowH > 0 && list.scrollHeight > room + 1) {
      list.style.maxHeight = `${Math.max(rowH, Math.floor(room / rowH) * rowH)}px`;
    }
  }

  search.addEventListener('input', () => { syncClear(); paintAc(); });
  /* FOCUS DOES NOT REOPEN A SHEET THAT WAS JUST COMMITTED.
   *
   * Enter with nothing highlighted commits to the full results page, and that repaint puts the
   * cursor back in the field - which fired this listener, which opened the suggestion sheet again
   * over the page it had just built. Two empty states on screen at once, saying the same thing in
   * two different sentences, and the sheet sitting over the answer it produced. Typing reopens it,
   * because typing is a new question; landing back in the box is not. */
  search.addEventListener('focus', () => {
    const q = search.value.trim();
    if (q && q === (state.query || '').trim()) return;
    paintAc();
  });
  search.addEventListener('blur', () => setTimeout(closeAc, 120));
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !ac.hidden) { e.stopPropagation(); return closeAc(); }
    if (ac.hidden || !acItems.length) {
      if (e.key === 'Enter') {
        state.query = search.value;
        state.changedOnly = false;
        paint(api, { keepFocus: true });
      }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      acSel = (acSel + (e.key === 'ArrowDown' ? 1 : acItems.length - 1)) % acItems.length;
      /* THE ROWS, not the sheet's children. The sheet also holds a caption over each kind of
         result and a hint along the bottom, so child N has never been result N: the arrow keys
         lit one row while Enter opened a different one, and it drifted further the more captions
         the list had. Addressing the rows themselves is the only indexing that cannot say two
         different things at once. */
      const rows = ac.querySelectorAll('.set-ac-row');
      rows.forEach((r, i) => r.classList.toggle('on', i === acSel));
      rows[acSel]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (acItems[acSel]) jumpTo(acItems[acSel]);
    }
  });

  /* --- left nav tree --- */
  const nav = el('div', 'set-nav');
  for (const p of pages) {
    const b = el('button', 'set-navitem' + (p.id === state.page ? ' on' : '') + (p.star ? ' star' : ''));
    b.innerHTML = `<span class="set-star"></span><span>${p.label}</span>`;
    /* THE DOT HAS TO SAY WHAT IT MEANS. Three pages wear one and nothing anywhere explained it,
       which makes it decoration - a mark a reader cannot learn. These are the pages that change
       what data is LOADED rather than how it is drawn, which is worth knowing before you touch
       one: the answer changes and the chart re-fetches. */
    if (p.star) attachTip(b, p.label, '', 'Changes what data is loaded, not only how it is drawn');
    b.addEventListener('click', () => {
      state.page = p.id;
      paint(api);
    });
    nav.appendChild(b);
  }

  /* --- right pane, with breadcrumb --- */
  const pane = el('div', 'set-pane');
  const tabLabel = (TABS.find((t) => t.id === state.tab) || {}).label || '';
  const crumb = el('div', 'set-crumb');
  crumb.innerHTML = `<span>${tabLabel}</span><i>›</i><b>${page ? page.label : ''}</b>`;
  pane.appendChild(crumb);
  pane.appendChild(page ? renderPage(page, S, commit, api, onAction) : el('div', 'muted pad', 'no pages'));

  const split = el('div', 'set-split');
  if (searching) {
    const index = buildIndex(S);
    /* Baked with the active appearance, or the Changed view opens on ten chart colours nobody
       picked: a theme writes its palette into the tree, so on any install that is not sitting on
       the base tree those colours differ from defaults() by construction. */
    const base = withAppearanceDefaults(defaults());
    const needle = (state.query || '').trim().toLowerCase();
    /* The PATH is searchable as well as the label, because half of what anyone knows about a
       setting is the word the chart uses for it - "npoc", "vwap2", "tpoVa" - and those appear in
       the path long before they appear in prose. "colour" and "color" are the same word and this
       tree uses both, normalised on both sides rather than by rewriting ninety labels. */
    const tokens = tokenise(needle);
    const items = index
      .filter((it) => !(state.changedOnly && isDefault(it.path, it.field, base)))
      .map((it) => {
        if (!tokens.length) return { it, s: 1 };
        return { it, s: score(it, haystacks(it), tokens) };
      })
      .filter((r) => r.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((r) => r.it);
    const head = el('div', 'set-crumb');
    head.innerHTML = state.changedOnly
      ? `<b>Changed</b><i>›</i><span>${items.length} setting${items.length === 1 ? '' : 's'} differ from their default</span>`
      : `<b>Search</b><i>›</i><span>${items.length} match${items.length === 1 ? '' : 'es'}</span>`;
    const flat = el('div', 'set-pane');
    flat.append(head, renderFlat(items, S, commit, (tabId, pageId, item) => {
      /* A result whose home is another window hands the whole item over, because opening that
         window is jumpTo's job and duplicating the routing here is how the two doors drift. */
      if (!tabId && item) return jumpTo(item);
      state.query = '';
      state.changedOnly = false;
      state.tab = tabId;
      state.page = pageId;
      paint(api);
    }, api));
    split.append(flat);
  } else {
    split.append(nav, pane);
  }
  root.append(tabs, split);

  /* --- footer --- */
  const foot = el('div', 'set-foot');
  /* THE FOOTER LOST ITS QUESTION MARK, and the reason is that the rows now have one.
   *
   * It opened a note saying there is no Apply step and that the window can be dragged and
   * resized - true, standard, and learnt in one second by dragging the thing. With a mark on
   * every row that needs explaining, a second `?` in the corner meaning something else entirely
   * is the kind of small collision that makes a window feel unconsidered. The reference dialogs
   * carry Template, Cancel and Ok, and nothing else. */
  const reset = el('button', 'btn ghost', 'Reset all to defaults');
  reset.addEventListener('click', () => {
    askConfirm('Reset all settings', 'Reset every setting back to its default?', 'Reset', true)
      .then((yes) => {
        if (!yes) return;
        api.replaceSettings(resetSettings());
        api.apply();
        paint(api);
      });
  });

  const ok = el('button', 'btn primary', 'OK');
  ok.addEventListener('click', () => closeWindow(WIN_ID));

  foot.append(reset, el('span', 'spacer'), ok);

  openWindow({
    id: WIN_ID,
    title: 'Settings',
    body: root,
    foot,
    w: 860,
    h: 600,
  });

  /* Put the caret back in the search box.
   *
   * Every keystroke repaints the whole dialog, which replaces the input the keystroke came from -
   * so without this the field loses focus after one character and search is unusable. Restoring
   * the selection as well as the focus matters: focus alone would drop the caret at position zero
   * and the next character would land at the front of the word. */
  if (opts.keepFocus) {
    const box = root.querySelector('.set-search');
    if (box) {
      const at = (state.query || '').length;
      box.focus();
      try { box.setSelectionRange(at, at); } catch { /* type=search may refuse; focus is enough */ }
    }
  }
}
