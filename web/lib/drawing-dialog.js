/* The drawing's own settings window - the reference's double-click dialog, in this product's
 * dress. Style, Text and Coordinates as tabs; every control applies LIVE, Ok keeps, Cancel puts
 * back the snapshot taken at open. One window id per drawing, so two drawings' dialogs can
 * stand side by side the way the indicator windows already do.
 *
 * The owner's ask, twice in one night: "double click it and a thing shows up where I can add
 * text", then "when I double click any drawing... it opens the settings for it, same as
 * TradingView."
 */

import { openWindow, closeWindow } from './window.js';
import { makePick, showMenuAt } from './menu.js';
import { attachTip } from './chrome.js';
import { lucide } from './icons.js';
import { askText, askConfirm } from './ask.js';
import { colorField } from './color-field.js';
import { colourChip } from './color-control.js';
import * as Tools from './tools.js';
import { POSITION_DEFAULTS } from './position.js';
import { optOf as posOpt, positionContext } from './position-draw.js';
import { DASH_NAMES, SWATCHES } from './draw.js';
import { stamp, displayZone } from './timefmt.js';
import {
  VOLUME_MODES, PLACEMENTS, ROW_LAYOUTS, LINE_STYLES, TEXT_TYPES, CANDLE_TYPES,
  DEFAULTS as FRVP_DEFAULTS, optOf as frvpOpt,
} from './frvp.js';

/* How many decimals a price deserves here comes from the symbol's finest tick - the chart
   learns it from every bars response and tells us. The stored anchor keeps full precision;
   only the FIELD rounds, exactly like the axis pill on the line itself. */
let priceDecimals = 2;
export function setPriceDecimals(n) {
  /* Floor at 1: every pill in the tools layer prints toFixed(1) today, and the field must
     say what the pill says. Symbols finer than 0.1 raise it. */
  priceDecimals = Number.isFinite(n) ? Math.max(1, Math.min(8, n)) : 2;
}

/* The chart's own finest price grid, pushed in from app.js beside the decimals. The FRVP Row
   Size note names it, so a TradingView "Row Size" - counted on the venue's raw ticks - can be
   translated to the number that means the same picture here. */
let chartTick = 0;
export function setChartTick(t) {
  chartTick = Number(t) > 0 ? Number(t) : 0;
}

const LINE_FAMILY = new Set(['hline', 'hray', 'trend', 'arrow', 'ray', 'extline']);

/* The full vocabulary, shared with the VWAP settings - the stored value IS the name, and the list
   comes from the table that strokes them rather than being spelled out a third time. The two
   lowercase entries are what older drawings carry; they read back as their capitalised kin. */
const dashOptRows = () => DASH_NAMES.map((n) => ({ id: n, label: n, dashPreview: Tools.DASH_PATTERNS[n] }));
const dashShown = (v) => (!v || v === 'solid' ? 'Solid' : v === 'dashed' ? 'Dashed' : v === 'dotted' ? 'Dotted' : v);

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const row = (label, control) => {
  const r = el('div', 'dd-row');
  r.appendChild(el('span', 'dd-label', label));
  const zone = el('span', 'dd-zone');
  zone.appendChild(control);
  r.appendChild(zone);
  return r;
};

/* THE SENTENCE LIVES BEHIND A MARK, never in a paragraph under the control: a row is a label and
 * a control, and a settings page that explains itself line by line is one nobody reads. Same
 * circled `?` and same tooltip the settings window uses - see addHelp in settings-dialog.js. */
function why(r, name, text) {
  if (!text) return r;
  const label = r.querySelector('.dd-label');
  if (!label) return r;
  const b = el('button', 'fld-why', '?');
  b.type = 'button';
  b.setAttribute('aria-label', `What "${name}" does`);
  attachTip(b, name, '', text);
  label.appendChild(b);
  return r;
}

/** A segmented control: one face, zones inside, exactly the stepper's recipe. */
function seg(options, value, onPick) {
  const wrap = el('span', 'dd-seg');
  const paint = (val) => {
    wrap.innerHTML = '';
    for (const o of options) {
      const b = el('button', 'dd-segbtn' + (o.value === val ? ' on' : ''), o.label);
      b.type = 'button';
      b.addEventListener('click', () => {
        onPick(o.value);
        paint(o.value);
      });
      wrap.appendChild(b);
    }
  };
  paint(value);
  return wrap;
}

function stepper(value, lo, hi, onSet) {
  const wrap = el('span', 'dd-seg');
  const minus = el('button', 'dd-segbtn', '−');
  const val = el('span', 'dd-stepval', String(value));
  const plus = el('button', 'dd-segbtn', '+');
  minus.type = 'button';
  plus.type = 'button';
  let cur = value;
  const bump = (d) => {
    cur = Math.max(lo, Math.min(hi, cur + d));
    val.textContent = String(cur);
    onSet(cur);
  };
  minus.addEventListener('click', () => bump(-1));
  plus.addEventListener('click', () => bump(1));
  wrap.append(minus, val, plus);
  return wrap;
}

/* ------------------------------------------------------- anchored VWAP */

const AVWAP_SOURCE_OPTS = [
  { id: 'open', label: 'Open' },
  { id: 'high', label: 'High' },
  { id: 'low', label: 'Low' },
  { id: 'close', label: 'Close' },
  { id: 'hl2', label: '(H + L)/2' },
  { id: 'hlc3', label: '(H + L + C)/3' },
  { id: 'ohlc4', label: '(O + H + L + C)/4' },
  { id: 'hlcc4', label: '(H + L + C + C)/4' },
];

/** Sigma, as every VWAP draws it until someone says otherwise. */
const DEFAULT_BAND_MULT = [1, 2, 3];

const AVWAP_BAND_MODES = [
  { id: 'Standard Deviation', label: 'Standard Deviation' },
  { id: 'Percentage', label: 'Percentage' },
];

/* A band with no colour of its own is drawn in the LINE's colour - see the paint. The window has
   to say the same thing, or its swatch offers to "change" a green the chart never drew. */
const bandDefaultColor = (lineColor) => lineColor || Tools.defaultColorFor('avwap');

const VIS_ROWS = [
  { key: 'ticks', label: 'Ticks' },
  { key: 'sec', label: 'Seconds', lo: 1, hi: 59 },
  { key: 'min', label: 'Minutes', lo: 1, hi: 59 },
  { key: 'hr', label: 'Hours', lo: 1, hi: 24 },
  { key: 'day', label: 'Days', lo: 1, hi: 366 },
  { key: 'wk', label: 'Weeks', lo: 1, hi: 52 },
  { key: 'mo', label: 'Months', lo: 1, hi: 12 },
  { key: 'ranges', label: 'Ranges' },
];

/* Normalised visibility config for a drawing: every row present, defaults filled in. */
function visOfDrawing(id) {
  const cur = Tools.propsOf(id).vis || {};
  const out = {};
  for (const r of VIS_ROWS) {
    const c = cur[r.key] || {};
    out[r.key] = { on: c.on !== false };
    if (r.lo != null) {
      out[r.key].lo = Number.isFinite(c.lo) ? c.lo : r.lo;
      out[r.key].hi = Number.isFinite(c.hi) ? c.hi : r.hi;
    }
  }
  return out;
}

/* One Visibility page, shared by the anchored-VWAP window and the generic drawing window:
   the same rows do the same thing on every drawing. */
function paintVisibilityPage(page, id, apply) {
  page.innerHTML = '';
  for (const r of VIS_ROWS) {
    const vis = visOfDrawing(id);
    const wrap = el('span', 'dd-bandrow');
    wrap.appendChild(checkbox(vis[r.key].on, (on) => {
      const next = visOfDrawing(id);
      next[r.key].on = on;
      apply({ vis: next });
    }));
    if (r.lo != null) {
      /* The reference puts a TRACK between the two numbers, and it earns its place: the pair is a
         span, and dragging its top edge is how anyone actually sets "up to about here". The
         numbers stay typeable for the times a span has to be exact. */
      const fields = {};
      const slider = el('input', 'dd-visrange');
      slider.type = 'range';
      slider.min = String(r.lo);
      slider.max = String(r.hi);
      const write = (end, v) => {
        const next = visOfDrawing(id);
        next[r.key][end] = v;
        if (next[r.key].lo > next[r.key].hi) next[r.key][end === 'lo' ? 'hi' : 'lo'] = v;
        fields.lo.value = String(next[r.key].lo);
        fields.hi.value = String(next[r.key].hi);
        slider.value = String(next[r.key].hi);
        apply({ vis: next });
      };
      for (const end of ['lo', 'hi']) {
        const inp = el('input', 'fld-input dd-visnum');
        inp.type = 'text';
        inp.inputMode = 'numeric';
        inp.value = String(vis[r.key][end]);
        inp.addEventListener('change', () => {
          const v = Math.round(Number(inp.value));
          if (!Number.isFinite(v) || v < r.lo || v > r.hi) {
            inp.value = String(visOfDrawing(id)[r.key][end]);
            return;
          }
          write(end, v);
        });
        fields[end] = inp;
      }
      slider.value = String(vis[r.key].hi);
      slider.addEventListener('input', () => write('hi', Math.round(Number(slider.value))));
      wrap.append(fields.lo, slider, fields.hi);
    }
    page.appendChild(row(r.label, wrap));
  }
}

/* A typed number, for the settings a stepper would make you click thirty times. Out-of-range or
   unparseable snaps back to what the drawing actually has - the field never lies about the value
   in force. */
function numField(value, lo, hi, onSet) {
  const inp = el('input', 'fld-input dd-visnum');
  inp.type = 'text';
  inp.inputMode = 'numeric';
  inp.value = String(value);
  inp.addEventListener('change', () => {
    const v = Number(inp.value.replace(',', '.'));
    if (!Number.isFinite(v) || v < lo || v > hi) { inp.value = String(value); return; }
    value = v;
    onSet(v);
  });
  return inp;
}

function checkbox(on, onFlip) {
  const c = el('input');
  c.type = 'checkbox';
  c.checked = !!on;
  c.addEventListener('change', () => onFlip(c.checked));
  return c;
}

/* The full reference window for the anchored VWAP: source, the line and its sigma bands, and
   which bar kinds show it at all. Same live-apply / Ok / Cancel contract as the generic dialog. */
function openAvwapDialog(id, onChange) {
  const snapshot = Tools.propsOf(id);
  const winId = `draw:${id}`;
  const apply = (changes) => {
    Tools.patch(id, changes);
    onChange();
  };
  const bandsOf = () => {
    const props = Tools.propsOf(id);
    const cur = props.bands || {};
    const out = {};
    for (let n = 1; n <= 3; n++) {
      for (const side of ['l', 'u']) {
        const k = side + n;
        out[k] = {
          on: !!(cur[k] && cur[k].on),
          color: (cur[k] && cur[k].color) || bandDefaultColor(props.color),
        };
      }
    }
    return out;
  };

  const body = el('div', 'dd-root');
  const tabsRow = el('div', 'dd-tabs');
  const page = el('div', 'dd-page');
  body.append(tabsRow, page);

  const paintInputs = () => {
    page.innerHTML = '';
    const cur = Tools.propsOf(id);
    page.appendChild(row('Source', makePick(
      AVWAP_SOURCE_OPTS, cur.source,
      (v) => apply({ source: v === 'hlc3' ? null : v }),
    )));
    /* WHICH BAR the average starts from. Read-only on purpose: the anchor is dragged, the way
       every other anchor in this tool is, and a date field parsed back through the display zone
       would be a second way to set one thing that can disagree with the first. It is printed
       because a window about this line ought to be able to say which line it is - with three of
       them on a chart, that is the only question the window cannot otherwise answer. */
    const at = cur.points && cur.points[0] ? cur.points[0].t : null;
    page.appendChild(row('Anchor', el('span', 'dd-note',
      at ? stamp(displayZone(), at, 'tv') : '-')));
    /* How far out each band sits, in standard deviations. They were nailed to 1, 2 and 3 - the
       right defaults and the wrong only choice: someone who works a 1.5 band had no way to say
       so, on the one instrument whose bands are its whole second half. */
    page.appendChild(row('Bands', makePick(
      AVWAP_BAND_MODES, cur.bandMode || 'Standard Deviation',
      (v) => { apply({ bandMode: v === 'Standard Deviation' ? null : v }); paintInputs(); },
    )));
    const mult = cur.bandMult || DEFAULT_BAND_MULT;
    for (let n = 1; n <= 3; n++) {
      /* No unit on the row: the Bands pick directly above says whether these are sigmas or
         per cent, and repeating it three times reads as three different settings. */
      page.appendChild(row(`Band #${n} multiplier`, numField(mult[n - 1], 0.1, 10, (v) => {
        const next = (Tools.propsOf(id).bandMult || DEFAULT_BAND_MULT).slice();
        next[n - 1] = v;
        apply({ bandMult: next.join() === DEFAULT_BAND_MULT.join() ? null : next });
      })));
    }
  };

  const paintStyle = () => {
    page.innerHTML = '';
    const cur = Tools.propsOf(id);

    const swatches = el('span', 'dd-swatches');
    for (const c of SWATCHES) {
      const b = el('button', 'dd-swatch' + ((cur.color || Tools.defaultColorFor('avwap')) === c ? ' on' : ''));
      b.type = 'button';
      b.style.background = c;
      b.addEventListener('click', () => {
        apply({ color: c });
        paintStyle();
      });
      swatches.appendChild(b);
    }
    page.appendChild(row('VWAP', swatches));
    page.appendChild(row('Width', stepper(cur.width, 1, 6, (v) => apply({ width: v }))));
    page.appendChild(row('Line style', makePick(
      dashOptRows(),
      dashShown(cur.dash),
      (v) => apply({ dash: v === 'Solid' ? null : v }),
    )));
    page.appendChild(row('Caps', seg([
      { value: 'round', label: 'Round' },
      { value: 'flat', label: 'Flat' },
    ], Tools.propsOf(id).caps || 'round', (v) => apply({ caps: v === 'round' ? null : v }))));

    for (let n = 1; n <= 3; n++) {
      for (const side of ['l', 'u']) {
        const k = side + n;
        const bands = bandsOf();
        const wrap = el('span', 'dd-bandrow');
        wrap.appendChild(checkbox(bands[k].on, (on) => {
          const next = bandsOf();
          next[k].on = on;
          apply({ bands: next });
        }));
        wrap.appendChild(colorField(
          bands[k].color,
          (v) => {
            const next = bandsOf();
            next[k].color = v;
            apply({ bands: next });
          },
          (v) => {
            const next = bandsOf();
            next[k].color = v;
            Tools.patch(id, { bands: next }, { silent: true });
            onChange();
          },
        ));
        page.appendChild(row((side === 'l' ? 'Lower' : 'Upper') + ' band #' + n, wrap));
      }
    }

    const cur2 = Tools.propsOf(id);
    page.appendChild(row('Background #1', checkbox(cur2.bandFill,
      (on) => apply({ bandFill: on || null }))));
    page.appendChild(row('Price label', checkbox(cur2.priceLabel,
      (on) => apply({ priceLabel: on ? null : false }))));
  };

  const paintVis = () => paintVisibilityPage(page, id, apply);

  const tabs = [
    { key: 'inputs', label: 'Inputs', paint: paintInputs },
    { key: 'style', label: 'Style', paint: paintStyle },
    { key: 'vis', label: 'Visibility', paint: paintVis },
  ];
  let active = 'inputs';
  const paintTabs = () => {
    tabsRow.innerHTML = '';
    for (const t of tabs) {
      const b = el('button', 'dd-tab' + (t.key === active ? ' on' : ''), t.label);
      b.type = 'button';
      b.addEventListener('click', () => {
        active = t.key;
        paintTabs();
        t.paint();
      });
      tabsRow.appendChild(b);
    }
  };
  paintTabs();
  paintInputs();

  const foot = el('div', 'dd-foot');
  const cancel = el('button', 'btn ghost', 'Cancel');
  const ok = el('button', 'btn primary', 'Ok');
  cancel.addEventListener('click', () => {
    Tools.patch(id, {
      color: snapshot.color,
      width: snapshot.width,
      dash: snapshot.dash === 'solid' ? null : snapshot.dash,
      caps: snapshot.caps || null,
      source: snapshot.source === 'hlc3' ? null : snapshot.source,
      bands: snapshot.bands,
      bandMult: snapshot.bandMult,
      bandMode: snapshot.bandMode,
      bandFill: snapshot.bandFill || null,
      priceLabel: snapshot.priceLabel ? null : false,
      vis: snapshot.vis,
      points: snapshot.points,
    });
    onChange();
    closeWindow(winId);
  });
  ok.addEventListener('click', () => closeWindow(winId));
  foot.append(cancel, ok);

  openWindow({ id: winId, title: 'Anchored VWAP', body, foot, w: 400, h: 505 });
}

/* THE FIXED-RANGE PROFILE'S OWN WINDOW - the reference's, tab for tab and row for row.
 *
 * Inputs / Style / Coordinates / Visibility, with the reference's own names on the rows: Rows
 * Layout, Row Size, Volume, Value Area Volume, Extend Right; then the profile toggle, Values,
 * Width (% of the box), Placement, the four volume colours, VAH / VAL / POC each with a colour
 * and a line style, the developing pair, and the Histogram Box.
 *
 * Two houses meet here and the seam is deliberate. The rows above are TradingView's, because this
 * is a drawing tool and that is the dialog the owner opens by double-clicking one. The rows under
 * "Info label" and "Exocharts" are the desktop app's - the measure tool's ten-field reading, the
 * gradient triple, the POC border, raw POC - because that is the chart he actually reads.
 *
 * EVERY CONTROL HERE WRITES A KEY THE PAINTER READS, and verify:frvp fails the build if one does
 * not. This tool once shipped with eight stored options and no door to any of them, which is the
 * same thing as not having them.
 */
function openFrvpDialog(id, onChange) {
  const snapshot = Tools.propsOf(id);
  const winId = `draw:${id}`;
  const apply = (changes) => {
    Tools.patch(id, changes);
    onChange();
  };
  const body = el('div', 'dd-root');
  const tabsRow = el('div', 'dd-tabs');
  const page = el('div', 'dd-page');
  body.append(tabsRow, page);

  const keyOf = (k) => 'frvp' + k[0].toUpperCase() + k.slice(1);
  /* A setting equal to its default is DELETED rather than stored, so a drawing carries only what
     was actually chosen and a later change of default reaches every profile that never disagreed
     with it. `patch` treats null as delete. */
  const set = (k, v) => apply({ [keyOf(k)]: v === FRVP_DEFAULTS[k] ? null : v });
  const get = (k) => frvpOpt(Tools.propsOf(id), k);

  const pick = (k, options, after) => makePick(
    options.map((o) => ({ id: o, label: o })), get(k),
    (v) => { set(k, v); if (after) after(); },
  );
  const flag = (k, after) => checkbox(get(k), (on) => { set(k, on); if (after) after(); });
  const num = (k, lo, hi) => numField(get(k), lo, hi, (v) => set(k, v));
  const swatch = (k) => colorField(
    get(k),
    (v) => set(k, v),
    (v) => { Tools.patch(id, { [keyOf(k)]: v }, { silent: true }); onChange(); },
  );

  /* A row whose value side carries several controls - the reference groups them exactly so, and
     "Show VA, VA %" or "Show Info, Background" as two separate rows would be two decisions where
     the reference presents one. */
  const multi = (label, ...controls) => {
    const wrap = el('span', 'dd-bandrow');
    for (const c of controls) wrap.appendChild(c);
    return row(label, wrap);
  };
  /* A level: its switch, its colour, its width and its dash, on one line, the way the reference
     draws it. The width pick rides only the rows that have a width setting (VAH / VAL / POC) -
     the developing pair keeps its thin line, which is the point of a developing line. */
  const widthPick = (k) => makePick([1, 2, 3, 4].map((n) => ({ id: n, label: String(n) })),
    get(k), (v) => set(k, v), 'dd-dashpick');
  const levelRow = (label, onKey, colKey, styleKey, widthKey) => multi(
    label, flag(onKey), swatch(colKey),
    ...(widthKey ? [widthPick(widthKey)] : []),
    makePick(LINE_STYLES.map((o) => ({ id: o, label: o, dashPreview: Tools.DASH_PATTERNS[o] })),
      get(styleKey), (v) => set(styleKey, v), 'dd-dashpick'),
  );
  const sub = (label, ...controls) => {
    const r = multi(label, ...controls);
    r.classList.add('dd-sub');
    return r;
  };
  const head = (text) => el('div', 'dd-head', text);

  const paintInputs = () => {
    page.innerHTML = '';
    page.appendChild(row('Rows Layout', pick('rowsLayout', ROW_LAYOUTS, paintInputs)));
    /* ONE field, named the way the reference names it, meaning whatever the layout above says it
       means - two fields would imply the two numbers coexist, and they do not.
       Under AUTOMATIC it means nothing, because the row is one tick of the chart's own grid. It is
       still drawn, disabled, with the reason under it: a control that cannot work here is more
       honest visible and explained than quietly missing, which is the rule the settings window
       next door already follows for the twenty-seven of its fields in the same position. */
    const auto = get('rowsLayout') === 'Automatic';
    const sizeField = num('rowSize', 1, 2000);
    if (auto) sizeField.disabled = true;
    page.appendChild(row('Row Size', sizeField));
    if (auto) {
      const note = el('div', 'dd-note dd-sub',
        'One row per tick of the chart\'s own grid - Exocharts\' model, the finest honest answer. The shipped layout is Number of Rows (TradingView\'s own default); switch back here to read the profile one tick at a time.');
      page.appendChild(note);
    }
    if (get('rowsLayout') === 'Number Of Rows') {
      page.appendChild(el('div', 'dd-note dd-sub',
        'The range\'s high-to-low span cut into this many equal rows - TradingView\'s layout and number (24 by default).'));
    }
    if (get('rowsLayout') === 'Ticks Per Row') {
      /* The number counts the VENUE'S OWN TICKS now - TradingView's unit - so his number means
         the same row height on both charts, and the note says so where it is typed. chartTick
         is the venue tick when the venue answers it and the recorded grid when it does not
         (setChartTick pushes it in from app.js beside the decimals). */
      const q = chartTick > 0 ? chartTick : 0;
      const at500 = q > 0 ? String(+((q * 500).toFixed(6))) : '';
      page.appendChild(el('div', 'dd-note dd-sub',
        q > 0 && q < 1
          ? 'Counts the venue\'s ticks (' + q + ' on this market) - the same unit TradingView counts, so its Row Size 500 is the same ' + at500 + ' row here.'
          : q === 1
            ? 'Counts steps of this market\'s $1 data grid (the venue\'s tick size was not answered). TradingView counts raw venue ticks, which may be finer - scale its Row Size by (TV tick / 1).'
            : q > 1
              ? 'Counts steps of this chart\'s ' + q + ' price grid. TradingView counts the venue\'s raw ticks, which can be finer - scale its Row Size by (TV tick / ' + q + ').'
              : 'One row per N steps of this chart\'s price grid.'));
    }
    page.appendChild(row('Volume', pick('volume', VOLUME_MODES)));
    page.appendChild(row('Value Area Volume', num('vaPct', 5, 99)));
    page.appendChild(row('Extend Right', flag('extendRight')));
  };

  const paintStyle = () => {
    page.innerHTML = '';
    page.appendChild(multi('Volume profile', flag('showProfile', paintStyle)));
    if (get('showProfile')) {
      /* PICKING A TEXT TYPE TURNS THE NUMBERS ON. The type says WHAT a row prints and the
         checkbox beside it says WHETHER anything is printed at all, and the rows ship blank - so
         choosing Delta on a profile with Values off changed a setting and nothing on the chart,
         which is the same experience as a control that does not work. The click is a request to
         see deltas, so it is answered. Switching to Volume with them already on is not a request
         to turn them off, so nothing here ever turns them off. */
      page.appendChild(sub('Values', flag('showValues'), swatch('valuesColor'),
        makePick(TEXT_TYPES.map((o) => ({ id: o, label: o })), get('textType'),
          (v) => {
            set('textType', v);
            if (!get('showValues')) { set('showValues', true); paintStyle(); }
          }, 'dd-dashpick')));
      page.appendChild(sub('Width (% of the box)', num('widthPct', 5, 100)));
      page.appendChild(sub('Placement', seg(
        PLACEMENTS.map((v) => ({ value: v, label: v })), get('placement'), (v) => set('placement', v),
      )));
      page.appendChild(sub('Up Volume', swatch('upColor')));
      page.appendChild(sub('Down Volume', swatch('downColor')));
      page.appendChild(sub('Value Area Up', swatch('vaUpColor')));
      page.appendChild(sub('Value Area Down', swatch('vaDownColor')));
    }
    /* THE LEVELS SIT BETWEEN THE COLOURS AND THE DEVELOPING PAIR, in the reference's own order -
       VAH, VAL, POC, Developing POC, Developing VA, and the Histogram Box last of the picture
       rows (2026-10-02: one-to-one with his TradingView, "same settings too"). */
    page.appendChild(levelRow('VAH', 'showVah', 'vahColor', 'vahStyle', 'vahWidth'));
    page.appendChild(levelRow('VAL', 'showVal', 'valColor', 'valStyle', 'valWidth'));
    page.appendChild(levelRow('POC', 'showPoc', 'pocColor', 'pocStyle', 'pocWidth'));
    /* The VAH/VAL/POC words at the lines' right ends - off by default, owner, 2026-10-01: "it
       should just be lines." */
    page.appendChild(row('Level names', flag('levelNames')));
    page.appendChild(levelRow('Developing POC', 'showDevPoc', 'devPocColor', 'devPocStyle'));
    page.appendChild(levelRow('Developing VA', 'showDevVa', 'devVaColor', 'devVaStyle'));
    if (get('showProfile')) {
      page.appendChild(sub('Histogram Box', swatch('histogramBox')));
      /* Off means the histogram draws over the candles. Worth reaching for on a footprint chart,
         where the cluster boxes are opaque and a profile behind them cannot be seen at all. */
      page.appendChild(sub('Behind price', flag('behindPrice')));
    }

    page.appendChild(head('Info label'));
    page.appendChild(multi('Show Info, Background',
      flag('showInfo'), flag('infoBackground'), swatch('infoColor')));

    page.appendChild(head('Exocharts'));
    page.appendChild(multi('Dash custom, defined', flag('dashCustom'),
      makePick(LINE_STYLES.map((o) => ({ id: o, label: o, dashPreview: Tools.DASH_PATTERNS[o] })),
        get('dashDefined'), (v) => set('dashDefined', v), 'dd-dashpick')));
    page.appendChild(row('Border color', swatch('borderColor')));
    page.appendChild(multi('Show VA, VA %', flag('showVa'), num('vaPct', 5, 99)));
    page.appendChild(row('Candle type', pick('candleType', CANDLE_TYPES)));
    page.appendChild(row('Remove cluster margin', flag('removeMargin')));
    page.appendChild(multi('Max profile width', flag('maxWidthOn'), num('maxWidthPx', 20, 2000)));
    page.appendChild(multi('Gradient, rotate, tip',
      flag('gradient'), flag('rotateGradient'), flag('tipGradient')));
    page.appendChild(multi('POC border, full span', flag('pocBorder'), flag('pocFullSpan')));
    page.appendChild(row('Raw POC', flag('rawPoc')));
  };

  /* THE ANCHORS ARE BARS, NOT PRICES.  A fixed-range profile ignores the price its handles were
     dropped at on purpose, so a price field here would be a control that edits nothing - which is
     exactly what the reference avoids by numbering its anchors in bars, counted back from the
     last one. */
  const paintCoords = () => {
    page.innerHTML = '';
    if (!Tools.barClock()) {
      page.appendChild(el('div', 'dd-note', 'Bar positions appear once the chart has drawn.'));
      return;
    }
    Tools.propsOf(id).points.forEach((pt, i) => {
      const inp = el('input', 'fld-input dd-price');
      inp.type = 'text';
      inp.inputMode = 'numeric';
      inp.value = String(Tools.barIndexOfTime(pt.t));
      inp.addEventListener('change', () => {
        const n = Math.round(Number(inp.value));
        if (!Number.isFinite(n)) {
          inp.value = String(Tools.barIndexOfTime(Tools.propsOf(id).points[i].t));
          return;
        }
        const pts = Tools.propsOf(id).points;
        pts[i] = { ...pts[i], t: Tools.timeOfBarIndex(n) };
        apply({ points: pts });
      });
      page.appendChild(row(`#${i + 1} (bar)`, inp));
    });
  };

  const paints = {
    inputs: paintInputs,
    style: paintStyle,
    coords: paintCoords,
    vis: () => paintVisibilityPage(page, id, apply),
  };
  const tabs = [
    { key: 'inputs', label: 'Inputs' },
    { key: 'style', label: 'Style' },
    { key: 'coords', label: 'Coordinates' },
    { key: 'vis', label: 'Visibility' },
  ];
  let active = 'inputs';
  const paintTabs = () => {
    tabsRow.innerHTML = '';
    for (const t of tabs) {
      const b = el('button', 'dd-tab' + (t.key === active ? ' on' : ''), t.label);
      b.type = 'button';
      b.addEventListener('click', () => { active = t.key; paintTabs(); paints[active](); });
      tabsRow.appendChild(b);
    }
  };
  paintTabs();
  paintInputs();

  const foot = el('div', 'dd-foot');
  /* THE TEMPLATE MENU, where both references put it: bottom left of the drawing dialog. Save as
     names the current style, the list applies one, Set default makes every new profile come out
     that way, Remove takes one back. */
  const tplBtn = el('button', 'btn ghost dd-tpl', 'Template');
  tplBtn.type = 'button';
  /* The SET's caret, at the size the indicator window's Template button uses. It was a bare
     unicode triangle - the one glyph in this dialog left at the font's mercy, and a different
     shape from every other dropdown in the product. */
  tplBtn.appendChild(lucide('chevronDown', 12));
  tplBtn.addEventListener('click', () => {
    const type = Tools.propsOf(id).type;
    const saved = Tools.templatesFor(type);
    const dflt = Tools.defaultTemplateFor(type);
    const entries = [{ label: 'Save as…', action: 'save' }];
    if (saved.length) {
      entries.push({ sep: true }, { head: 'Apply' });
      for (const t of saved) {
        entries.push({ label: t.name + (t.isDefault ? '  (default)' : ''), action: 'use:' + t.name });
      }
      entries.push({ sep: true }, { head: 'Manage' });
      for (const t of saved) {
        if (!dflt || dflt.name !== t.name) entries.push({ label: 'Set default: ' + t.name, action: 'dflt:' + t.name });
      }
      for (const t of saved) entries.push({ label: 'Remove: ' + t.name, action: 'rm:' + t.name, tone: 'danger' });
    }
    const r = tplBtn.getBoundingClientRect();
    showMenuAt({ x: r.left, y: r.bottom + 4 }, entries, async (action) => {
      if (action === 'save') {
        const name = await askText('Save template', 'Name', '');
        if (name) Tools.saveDrawingTemplate(name.trim(), id);
        return;
      }
      const [what, name] = [action.slice(0, action.indexOf(':')), action.slice(action.indexOf(':') + 1)];
      if (what === 'use') { Tools.applyDrawingTemplate(name, id); onChange(); paints[active](); }
      else if (what === 'dflt') Tools.setDefaultTemplate(name, type);
      else if (what === 'rm' && await askConfirm('Remove template', `Delete "${name}"?`, 'Remove', true)) {
        Tools.removeDrawingTemplate(name, type);
      }
    });
  });
  const cancel = el('button', 'btn ghost', 'Cancel');
  const ok = el('button', 'btn primary', 'Ok');
  cancel.addEventListener('click', () => {
    /* Cancel's way home is every frvp key the snapshot had, plus an explicit null for every key
       it did NOT have - otherwise a setting turned on inside the dialog survives the Cancel that
       was supposed to undo it. */
    const back = { vis: snapshot.vis, points: snapshot.points };
    for (const k of Object.keys(FRVP_DEFAULTS)) {
      back[keyOf(k)] = snapshot[keyOf(k)] === undefined ? null : snapshot[keyOf(k)];
    }
    Tools.patch(id, back);
    onChange();
    closeWindow(winId);
  });
  ok.addEventListener('click', () => closeWindow(winId));
  foot.append(tplBtn, el('span', 'dd-footgap'), cancel, ok);

  openWindow({ id: winId, title: 'FRVP', body, foot, w: 410, h: 640 });
}

export function openDrawingDialog(id, onChange = () => {}) {
  const props = Tools.propsOf(id);
  if (!props) return;
  if (props.type === 'avwap') return openAvwapDialog(id, onChange);
  if (props.type === 'frvp') return openFrvpDialog(id, onChange);
  const spec = Tools.TOOLS.find((t) => t.id === props.type);
  const title = spec ? spec.title.replace(/ tool$/i, '') : 'Drawing';
  const snapshot = Tools.propsOf(id); // Cancel's way home
  const winId = `draw:${id}`;

  const apply = (changes) => {
    Tools.patch(id, changes);
    onChange();
  };

  const body = el('div', 'dd-root');
  const tabsRow = el('div', 'dd-tabs');
  const page = el('div', 'dd-page');
  body.append(tabsRow, page);

  const isPosition = props.type === 'position';
  const tabs = [
    ...(isPosition ? [{ key: 'inputs', label: 'Inputs' }] : []),
    { key: 'style', label: 'Style' },
    ...(LINE_FAMILY.has(props.type) || props.type === 'text' ? [{ key: 'text', label: 'Text' }] : []),
    { key: 'coords', label: 'Coordinates' },
    { key: 'vis', label: 'Visibility' },
  ];
  let active = isPosition ? 'inputs' : 'style';

  /* THE POSITION TOOL'S OWN NUMBERS.
   *
   * Their tool asks for four - the account, the share of it at risk, the lot and the leverage -
   * and every label on the chart falls out of those. A setting equal to its default is deleted
   * rather than stored, so a drawing carries only what was actually chosen. */
  const posKey = (k) => 'pos' + k[0].toUpperCase() + k.slice(1);
  const posSet = (k, v) => apply({ [posKey(k)]: v === POSITION_DEFAULTS[k] ? null : v });
  const posGet = (k) => posOpt(Tools.propsOf(id), k);
  const paintInputs = () => {
    page.innerHTML = '';
    const live = positionContext();
    const following = Tools.propsOf(id)[posKey('accountSize')] == null && live.accountSize > 0;
    page.appendChild(why(row('Account size', numField(
      Math.round(following ? live.accountSize : posGet('accountSize')), 0, 1e12,
      (v) => posSet('accountSize', v),
    )), 'Account size', following
      ? 'Following the connected account. Type a number to size against something else.'
      : 'What the position is sized against. It follows the connected account until you type one.'));
    page.appendChild(why(
      row('Risk', numField(posGet('risk'), 0, 1e12, (v) => posSet('risk', v))),
      'Risk', 'How much of the account the stop is allowed to take. The quantity follows from it.',
    ));
    page.appendChild(row('Risk in', seg([
      { value: 'percents', label: '%' },
      { value: 'money', label: '$' },
    ], posGet('riskMode'), (v) => posSet('riskMode', v))));
    page.appendChild(why(
      row('Leverage', numField(posGet('leverage'), 0, 1000, (v) => posSet('leverage', v))),
      'Leverage', live.maxLeverage > 0
        ? `The ceiling on the size the margin can carry. 0 follows the instrument, which allows ${live.maxLeverage}x.`
        : 'The ceiling on the size the margin can carry. 0 leaves the size to the risk alone.',
    ));
    page.appendChild(why(
      row('Lot size', numField(posGet('lotSize'), 1e-9, 1e9, (v) => posSet('lotSize', v))),
      'Lot size', 'Units per contract. 1 for a book that trades the asset itself.',
    ));

    page.appendChild(el('div', 'dd-head', 'Labels'));
    const flag = (label, k) => page.appendChild(row(label, checkbox(posGet(k), (on) => posSet(k, on))));
    flag('Price', 'showPrice');
    flag('Percent', 'showPercent');
    flag('Profit and loss', 'showAmount');
    flag('Balance after', 'showPL');
    flag('Quantity', 'showQty');
    flag('Risk/reward', 'showRR');
    flag('Compact', 'compact');
  };

  const paintStyle = () => {
    page.innerHTML = '';
    const cur = Tools.propsOf(id);

    /* THE SAME COLOUR CONTROL THE FLOATING BAR OPENS, off the same channel list. This row used to
       be eight fixed swatches with no opacity and no fill at all, so the window that is supposed
       to hold everything about a drawing could say strictly less about it than the little bar
       floating over the selection - and the two disagreed about what a colour even was. */
    for (const ch of Tools.colourChannels(id)) {
      page.appendChild(row(ch.label, colourChip({
        get: ch.get,
        set: (v, live) => {
          /* silent while a slider is moving: a live preview must not write a dozen undo steps,
             and the release right behind it is the one that commits. */
          Tools.patch(id, ch.patch(v), { silent: live });
          onChange();
        },
        noneLabel: ch.noneLabel,
        snapshot: () => Tools.colourSnapshot(id),
        restore: (s) => { Tools.colourRestore(id, s, { silent: true }); onChange(); },
      })));
    }
    page.appendChild(row('Width', stepper(cur.width, 1, 6, (v) => apply({ width: v }))));
    if (Tools.DASHABLE.has(props.type)) {
      page.appendChild(row('Line style', makePick(
        dashOptRows(),
        dashShown(cur.dash),
        (v) => apply({ dash: v === 'Solid' ? null : v }),
      )));
    }
    if (props.type === 'hline' || props.type === 'hray') {
      /* The price chip ships HIDDEN - owner, 2026-10-01: "it should be only a plain horizontal
         line." Keys: true = shown, null = hidden, and the old false also reads hidden, so every
         drawing already on a chart lands on the plain line until Show is picked. */
      page.appendChild(row('Price label', seg([
        { value: true, label: 'Show' },
        { value: false, label: 'Hide' },
      ], cur.priceLabel === true, (v) => apply({ priceLabel: v ? true : null }))));
    }
  };

  const paintText = () => {
    page.innerHTML = '';
    const cur = Tools.propsOf(id);
    const ta = el('textarea', 'dd-text');
    ta.value = cur.label;
    ta.placeholder = 'Add text';
    ta.addEventListener('input', () => apply({ label: ta.value }));
    page.appendChild(ta);
    page.appendChild(row('Size', stepper(cur.labelSize, 9, 24, (v) => apply({ labelSize: v }))));
    const styleWrap = el('span', 'dd-seg');
    const bold = el('button', 'dd-segbtn' + (cur.labelBold ? ' on' : ''), 'B');
    bold.type = 'button';
    bold.style.fontWeight = '700';
    bold.addEventListener('click', () => {
      const now = Tools.propsOf(id).labelBold;
      apply({ labelBold: now ? false : null });
      bold.classList.toggle('on');
    });
    const italic = el('button', 'dd-segbtn' + (cur.labelItalic ? ' on' : ''), 'I');
    italic.type = 'button';
    italic.style.fontStyle = 'italic';
    italic.addEventListener('click', () => {
      const now = Tools.propsOf(id).labelItalic;
      apply({ labelItalic: now ? null : true });
      italic.classList.toggle('on');
    });
    styleWrap.append(bold, italic);
    page.appendChild(row('Style', styleWrap));
    if (LINE_FAMILY.has(props.type)) {
      page.appendChild(row('Position', seg([
        { value: 'above', label: 'Above' },
        { value: 'on', label: 'On line' },
        { value: 'below', label: 'Below' },
      ], cur.labelPos, (v) => apply({ labelPos: v === 'above' ? null : v }))));
      page.appendChild(row('Alignment', seg([
        { value: 'left', label: 'Left' },
        { value: 'center', label: 'Middle' },
        { value: 'right', label: 'Right' },
      ], cur.labelAlign, (v) => apply({ labelAlign: v === 'center' ? null : v }))));
    }
  };

  const paintCoords = () => {
    page.innerHTML = '';
    const cur = Tools.propsOf(id);
    cur.points.forEach((pt, i) => {
      const inp = el('input', 'fld-input dd-price');
      inp.type = 'text';
      inp.inputMode = 'decimal';
      inp.value = pt.price.toFixed(priceDecimals);
      inp.addEventListener('change', () => {
        const v = Number(inp.value.replace(',', '.'));
        if (!Number.isFinite(v)) {
          inp.value = Tools.propsOf(id).points[i].price.toFixed(priceDecimals);
          return;
        }
        const pts = Tools.propsOf(id).points;
        pts[i] = { ...pts[i], price: v };
        apply({ points: pts });
      });
      page.appendChild(row(cur.points.length > 1 ? `#${i + 1} price` : 'Price', inp));
      /* Time is editable too, the reference's way: type a UTC stamp, the anchor moves. A value
         that does not parse just snaps back - same contract as the price field above. */
      const when = new Date(pt.t);
      const tInp = el('input', 'fld-input dd-price');
      tInp.type = 'text';
      tInp.value = `${when.toISOString().slice(0, 10)} ${when.toISOString().slice(11, 16)}`;
      tInp.addEventListener('change', () => {
        const ms = Date.parse(tInp.value.trim().replace(' ', 'T') + ':00Z');
        if (!Number.isFinite(ms)) {
          const back = new Date(Tools.propsOf(id).points[i].t);
          tInp.value = `${back.toISOString().slice(0, 10)} ${back.toISOString().slice(11, 16)}`;
          return;
        }
        const pts = Tools.propsOf(id).points;
        pts[i] = { ...pts[i], t: ms };
        apply({ points: pts });
      });
      page.appendChild(row('Time (UTC)', tInp));
    });
  };

  const paints = {
    inputs: paintInputs,
    style: paintStyle,
    text: paintText,
    coords: paintCoords,
    vis: () => paintVisibilityPage(page, id, apply),
  };
  const paintTabs = () => {
    tabsRow.innerHTML = '';
    for (const t of tabs) {
      const b = el('button', 'dd-tab' + (t.key === active ? ' on' : ''), t.label);
      b.type = 'button';
      b.addEventListener('click', () => {
        active = t.key;
        paintTabs();
        paints[active]();
      });
      tabsRow.appendChild(b);
    }
  };
  paintTabs();
  paints[active]();

  const foot = el('div', 'dd-foot');
  const cancel = el('button', 'btn ghost', 'Cancel');
  const ok = el('button', 'btn primary', 'Ok');
  cancel.addEventListener('click', () => {
    /* Every colour key, off the model's own list - the colour control writes four more than the
       swatch strip it replaced, and a Cancel that knows three of them puts back a drawing that is
       only partly the one you opened. */
    Tools.colourRestore(id, snapshot, { silent: true });
    Tools.patch(id, {
      width: snapshot.width,
      dash: snapshot.dash === 'solid' ? null : snapshot.dash,
      priceLabel: snapshot.priceLabel ? null : false,
      label: snapshot.label || null,
      labelPos: snapshot.labelPos === 'above' ? null : snapshot.labelPos,
      labelAlign: snapshot.labelAlign === 'center' ? null : snapshot.labelAlign,
      labelSize: snapshot.labelSize === 11 ? null : snapshot.labelSize,
      labelBold: snapshot.labelBold ? null : false,
      labelItalic: snapshot.labelItalic ? true : null,
      vis: snapshot.vis,
      points: snapshot.points,
    });
    onChange();
    closeWindow(winId);
  });
  ok.addEventListener('click', () => closeWindow(winId));
  foot.append(cancel, ok);

  openWindow({ id: winId, title, body, foot, w: 380, h: 430 });
}
