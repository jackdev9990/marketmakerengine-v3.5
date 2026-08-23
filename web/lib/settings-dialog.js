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
import { askConfirm, notice } from './ask.js';
import { TABS, PAGES, GROUP_TO_PAGE } from './settings-layout.js';
import { markerActionValues } from './settings-exo.js';
import { colorField } from './color-field.js';
import { posField } from './pos-field.js';
import { DASH_PATTERNS } from './draw.js';
import { openWindow, closeWindow } from './window.js';
import { lucide } from './icons.js';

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
    input = colorField(
      field.value,
      (v) => commit(g, k, v),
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
        for (const path of paths) {
          if (typeof path !== 'string' || where.has(path)) continue;
          where.set(path, {
            tab: tab.label,
            page: page.label,
            tabId: tab.id,
            pageId: page.id,
            label: (typeof spec === 'object' && spec.label) || null,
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

/* ------------------------------------------------------------------ matching

 * Substring matching is why "av" could not find Anchored VWAP: that phrase does not contain the
 * letters a-v next to each other. Nor does "point of control" contain "poc", or "net longs"
 * contain "nl". Every abbreviation a trader actually types is precisely the thing a substring
 * search cannot see, which made the search useful only to someone who already knew the label.
 *
 * Four ways to match, in descending confidence, plus a vocabulary:
 *
 *   1. The word itself, anywhere in the label, path, tab or page.
 *   2. The ACRONYM of the label - "av" for Anchored VWAP, "nl" for Net Longs.
 *   3. A SYNONYM, in both directions: typing "poc" finds "Point of control", and typing
 *      "point of control" finds a field whose only text is "poc".
 *   4. A SUBSEQUENCE of the label, which is what absorbs a typo: "ancored" still finds
 *      "anchored", because every letter appears in order.
 *
 * Every token has to match by at least one of those, so extra words narrow rather than widen.
 * The score decides the order, and it exists because at eight hundred and seventy-five settings
 * "forty matches" in arbitrary order is barely better than no search at all.
 */

/* The vocabulary. Left side is what gets typed, right side is what the tree calls it - and it is
 * read in BOTH directions, so neither half has to be the one you happen to know. */
const SYNONYMS = {
  poc: 'point of control',
  npoc: 'naked point of control',
  va: 'value area',
  vah: 'value area high',
  val: 'value area low',
  cvd: 'cumulative volume delta',
  vwap: 'volume weighted average price',
  avwap: 'anchored volume weighted average price',
  oi: 'open interest',
  fpbs: 'footprint bar statistics',
  tpo: 'time price opportunity market profile',
  im: 'imbalance boxes',
  sib: 'stacked imbalances',
  rekt: 'liquidations forced closes',
  liq: 'liquidity heatmap',
  dom: 'depth of market order book',
  ma: 'moving average',
  bb: 'bollinger bands',
  rsi: 'relative strength index',
  macd: 'moving average convergence divergence',
  frvp: 'fixed range volume profile',
  cpl: 'composite profile left',
  cpr: 'composite profile right',
  vp: 'volume profile',
  nl: 'net longs',
  ns: 'net shorts',
  ofa: 'order flow analyzer',
  dbars: 'delta bars',
  bg: 'background',
  tf: 'timeframe period',
  font: 'typeface text',
};

const norm = (v) => String(v).toLowerCase().replace(/colour/g, 'color');

/** Initials of every word, so "Anchored VWAP" answers to "av". */
function acronym(label) {
  return norm(label).split(/[^a-z0-9]+/).filter(Boolean).map((w) => w[0]).join('');
}

/** Is `w` present in `hay` as a WHOLE word?
 *
 * Scanned, not built into a RegExp. This test was a template literal containing a single
 * backslash-b, which in a template literal is the BACKSPACE character and not a word boundary -
 * so every synonym comparison ran against U+0008 and matched nothing, ever. The entire vocabulary
 * was dead code and the search merely looked mediocre rather than broken. Nothing here needs a
 * regex, and a scan cannot be mis-escaped.
 */
function hasWord(hay, w) {
  let i = hay.indexOf(w);
  while (i >= 0) {
    const before = i === 0 || !/[a-z0-9]/.test(hay[i - 1]);
    const j = i + w.length;
    const after = j >= hay.length || !/[a-z0-9]/.test(hay[j]);
    if (before && after) return true;
    i = hay.indexOf(w, i + 1);
  }
  return false;
}

/** Does `q` begin a word in `hay`? Scanned rather than built into a RegExp: the needle is typed
 *  by a person, so it can contain any character a regex cares about. */
function wordStart(hay, q) {
  let i = hay.indexOf(q);
  while (i >= 0) {
    if (i === 0 || !/[a-z0-9]/.test(hay[i - 1])) return true;
    i = hay.indexOf(q, i + 1);
  }
  return false;
}

/** Is `t` a near-miss for any single WORD in `hay`? This is the typo tolerance.
 *
 * Checked word by word rather than against the whole haystack, because the letters of almost any
 * short query appear in order somewhere in a long string - "ancored" is a subsequence of most
 * paragraphs. Bounding the candidate by length keeps it to what a typo actually is.
 *
 * Two kinds of near-miss, because they need different tests. A dropped or added letter leaves the
 * rest in order, which a subsequence catches - and it has to run in whichever direction is
 * shorter, since "anchored" typed against the label "Anchor" is the query being the LONGER of the
 * two. A mistyped letter does not: "imbalanse" is not a subsequence of "imbalance", so equal
 * lengths are compared position by position and allowed one disagreement.
 *
 * It searches the whole haystack rather than only the label, because the word someone half
 * remembers is often the one in the path - vwap.anchor is labelled just "Anchor".
 */
function fuzzyWord(hay, t) {
  for (const w of hay.split(/[^a-z0-9]+/)) {
    if (w.length < 3) continue;
    const d = w.length - t.length;
    if (d === 0) {
      let bad = 0;
      for (let i = 0; i < w.length; i++) if (w[i] !== t[i] && ++bad > 1) break;
      if (bad <= 1) return true;
    } else if (d > 0 && d <= 3) {
      if (subsequence(w, t)) return true;
    } else if (d < 0 && d >= -3) {
      if (subsequence(t, w)) return true;
    }
  }
  return false;
}

/** Do the letters of `q` appear in `hay` in order? */
function subsequence(hay, q) {
  let i = 0;
  for (const ch of hay) {
    if (ch === q[i]) i++;
    if (i === q.length) return true;
  }
  return false;
}

/**
 * WHAT A RESULT CAN BE FOUND BY, kept in separate piles rather than in one bag.
 *
 * Everything used to be joined into a single string - label, path, tab, page, acronym, synonyms -
 * and any hit anywhere scored the same. On a tree this shape that is not a detail: every one of
 * the five hundred fields under Auto-Markers contains the words "auto" and "markers" in its page
 * address, so searching for auto markers returned "dEQ" five times before it returned the switch
 * that turns the feature on. The word someone types is nearly always the NAME of the thing they
 * want; where it lives is a tiebreak, not a match.
 */
function haystacks(it) {
  const label = norm(it.label);
  const path = norm(it.path || '');
  const words = [];
  for (const [abbr, phrase] of Object.entries(SYNONYMS)) {
    /* Both directions. A field labelled "Point of control" gains "poc"; one labelled only "poc"
       gains the phrase. Word-bounded on the abbreviation so "va" does not fire on "value". */
    if (hasWord(label, abbr) || hasWord(path, abbr)) words.push(phrase);
    if (label.includes(phrase)) words.push(abbr);
  }
  return {
    label,
    path,
    /* The page and the tab, which is where a result LIVES rather than what it is. */
    where: `${norm(it.tab || '')} ${norm(it.page || '')}`,
    acronym: acronym(it.label),
    synonyms: words.join(' '),
    /* A place carries the words a page is asked for by - see PLACE_WORDS. */
    keywords: norm(it.keywords || ''),
  };
}

/**
 * How well this row answers ONE typed word. 0 means it does not.
 *
 * The ladder is the confidence order: the name, then the name's own abbreviation, then the words
 * a trader uses for the same thing, then the path the chart calls it by - and only then where it
 * happens to live, at a fifth of the weight, so a page address can break a tie and can never win
 * one on its own.
 */
function tokenScore(h, t) {
  if (h.label === t) return 1000;
  if (h.label.startsWith(t)) return 620;
  if (h.acronym.startsWith(t) && t.length > 1) return 520;
  if (wordStart(h.label, t)) return 430;
  if (hasWord(h.keywords, t)) return 400;
  if (h.label.includes(t)) return 260;
  if (wordStart(h.synonyms, t)) return 240;
  if (wordStart(h.path, t)) return 190;
  if (h.keywords.includes(t)) return 150;
  if (h.path.includes(t)) return 120;
  if (wordStart(h.where, t)) return 70;
  if (h.where.includes(t)) return 45;
  if (t.length >= 4 && (fuzzyWord(h.label, t) || fuzzyWord(h.path, t))) return 110;
  return 0;
}

/**
 * How well this row answers the whole query. Every token has to earn its place, so extra words
 * narrow rather than widen.
 */
function score(it, h, tokens) {
  let total = 0;
  let onlyWhere = true;
  for (const t of tokens) {
    const best = tokenScore(h, t);
    if (!best) return 0;
    if (best > 70) onlyWhere = false;
    total += best;
  }
  /* A row that matched nothing but its own address is not an answer to anything - every field on
     the page would score identically, and forty of them would bury the one that is named after
     what was typed. This holds for a page as well: nine pages sharing one section name is nine
     ways of saying the section, and the section itself is already in the list under its own
     name. */
  if (onlyWhere) return 0;
  /* Places are ordered among themselves and printed above the controls - see searchResults - so
     a bonus here would only decide which PAGE comes first, which its own score already does.
     This used to be the thing that put a page above a field, and that job moved. */
  /* A shorter label containing the same words is the more direct answer: "POC color" should
     outrank "TPO POC border color full span" for the query "poc color". */
  return total - Math.min(90, h.label.length);
}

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
        keywords: PLACE_WORDS[page.id] || '',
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
  const tokens = norm(q).split(/\s+/).filter(Boolean);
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

/** Does this field still hold what it shipped with? */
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
    body.appendChild(el('div', 'muted pad', 'nothing matches'));
    return body;
  }
  for (const it of items.slice(0, 220)) {
    const built = buildControl(it.path, S, commit, previewOf(S, ctx));
    if (!built) continue;
    const row = el('div', 'fld' + (built.field.disabled ? ' fld-disabled' : ''));
    row.dataset.path = it.path;
    const label = el('label', 'fld-label');
    if (built.input.id) label.htmlFor = built.input.id;
    label.appendChild(el('span', 'set-rlabel', it.label));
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
    if (built.field.help) row.appendChild(el('div', 'fld-help', built.field.help));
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
      row.appendChild(labelFor(spec, spec.label || built[0].field.label));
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
      if (help) row.appendChild(el('div', 'fld-help', help));
      if (spec.tip) row.title = spec.tip;
      if (off) disableRow(built);
      body.appendChild(row);
      continue;
    }

    const path = typeof spec === 'string' ? spec : spec.path;
    const built = buildControl(path, S, commit, previewOf(S, ctx));
    if (!built) {
      // Visible on purpose: a layout row naming a field that does not exist is a bug worth seeing.
      body.appendChild(el('div', 'set-missing', `${path} — not in settings tree`));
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
    const help = (typeof spec === 'object' && spec.help) || built.field.help;
    if (help) row.appendChild(el('div', 'fld-help', help));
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

  const commit = (g, k, value) => {
    S[g].fields[k].value = value;
    saveSettings(S);
    api.apply();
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
  const glyph = lucide('search', 13);
  glyph.classList.add('set-searchicon');
  const ac = el('div', 'set-ac');
  ac.hidden = true;
  wrap.append(glyph, search, ac);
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
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    acItems = q ? rank(q) : openers();
    ac.innerHTML = '';
    if (!acItems.length) {
      ac.appendChild(el('div', 'set-ac-empty', `nothing matches "${q}"`));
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
        ac.appendChild(el('div', 'set-ac-cap', kind));
      }
      ac.appendChild(acRow(it, i, tokens));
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
    ac.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 420))}px`;
    ac.style.top = `${r.bottom + 6}px`;
    ac.style.minWidth = `${Math.max(360, r.width)}px`;
  }

  search.addEventListener('input', paintAc);
  search.addEventListener('focus', paintAc);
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
      [...ac.children].forEach((r, i) => r.classList.toggle('on', i === acSel));
      ac.children[acSel]?.scrollIntoView({ block: 'nearest' });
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
    const base = defaults();
    const needle = (state.query || '').trim().toLowerCase();
    /* The PATH is searchable as well as the label, because half of what anyone knows about a
       setting is the word the chart uses for it - "npoc", "vwap2", "tpoVa" - and those appear in
       the path long before they appear in prose. "colour" and "color" are the same word and this
       tree uses both, normalised on both sides rather than by rewriting ninety labels. */
    const tokens = norm(needle).split(/\s+/).filter(Boolean);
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
  const help = el('button', 'btn ghost round', '?');
  help.title = 'What am I looking at?';
  help.addEventListener('click', () => {
    const t = page ? `${tabLabel} › ${page.label}` : tabLabel;
    notice(t,
      'Every control here writes straight into the chart - there is no Apply step, so you can '
      + 'watch a change land while the window stays open. Drag the title bar to move this window, '
      + 'drag any edge or the bottom-right grip to resize, and close it from the top-right X.');
  });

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

  foot.append(help, reset, el('span', 'spacer'), ok);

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
