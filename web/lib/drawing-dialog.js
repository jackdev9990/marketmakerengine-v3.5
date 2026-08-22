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
import * as Tools from './tools.js';

/* How many decimals a price deserves here comes from the symbol's finest tick - the chart
   learns it from every bars response and tells us. The stored anchor keeps full precision;
   only the FIELD rounds, exactly like the axis pill on the line itself. */
let priceDecimals = 2;
export function setPriceDecimals(n) {
  /* Floor at 1: every pill in the tools layer prints toFixed(1) today, and the field must
     say what the pill says. Symbols finer than 0.1 raise it. */
  priceDecimals = Number.isFinite(n) ? Math.max(1, Math.min(8, n)) : 2;
}

const SWATCHES = [
  '#e6e6e8', '#8e8e95', '#35c46f', '#e85449', '#c99a3c', '#5b8299', '#a97fd0', '#5fc4c0',
];

const LINE_FAMILY = new Set(['hline', 'hray', 'trend', 'arrow']);
const DASHED_FAMILY = new Set(['hline', 'hray', 'trend', 'arrow']);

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

export function openDrawingDialog(id, onChange = () => {}) {
  const props = Tools.propsOf(id);
  if (!props) return;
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

  const tabs = [
    { key: 'style', label: 'Style' },
    ...(LINE_FAMILY.has(props.type) || props.type === 'text' ? [{ key: 'text', label: 'Text' }] : []),
    { key: 'coords', label: 'Coordinates' },
  ];
  let active = 'style';

  const paintStyle = () => {
    page.innerHTML = '';
    const cur = Tools.propsOf(id);

    const swatches = el('span', 'dd-swatches');
    for (const c of SWATCHES) {
      const b = el('button', 'dd-swatch' + ((cur.color || SWATCHES[0]) === c ? ' on' : ''));
      b.type = 'button';
      b.style.background = c;
      b.addEventListener('click', () => {
        apply({ color: c });
        paintStyle();
      });
      swatches.appendChild(b);
    }
    page.appendChild(row('Colour', swatches));
    page.appendChild(row('Width', stepper(cur.width, 1, 6, (v) => apply({ width: v }))));
    if (DASHED_FAMILY.has(props.type)) {
      page.appendChild(row('Line style', seg([
        { value: 'solid', label: 'Solid' },
        { value: 'dashed', label: 'Dashed' },
        { value: 'dotted', label: 'Dotted' },
      ], cur.dash, (v) => apply({ dash: v === 'solid' ? null : v }))));
    }
    if (props.type === 'hline' || props.type === 'hray') {
      page.appendChild(row('Price label', seg([
        { value: true, label: 'Show' },
        { value: false, label: 'Hide' },
      ], cur.priceLabel, (v) => apply({ priceLabel: v ? null : false }))));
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

  const paints = { style: paintStyle, text: paintText, coords: paintCoords };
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
  paintStyle();

  const foot = el('div', 'dd-foot');
  const cancel = el('button', 'btn ghost', 'Cancel');
  const ok = el('button', 'btn primary', 'Ok');
  cancel.addEventListener('click', () => {
    Tools.patch(id, {
      color: snapshot.color, width: snapshot.width,
      dash: snapshot.dash === 'solid' ? null : snapshot.dash,
      priceLabel: snapshot.priceLabel ? null : false,
      label: snapshot.label || null,
      labelPos: snapshot.labelPos === 'above' ? null : snapshot.labelPos,
      labelAlign: snapshot.labelAlign === 'center' ? null : snapshot.labelAlign,
      labelSize: snapshot.labelSize === 11 ? null : snapshot.labelSize,
      labelBold: snapshot.labelBold ? null : false,
      labelItalic: snapshot.labelItalic ? true : null,
      points: snapshot.points,
    });
    onChange();
    closeWindow(winId);
  });
  ok.addEventListener('click', () => closeWindow(winId));
  foot.append(cancel, ok);

  openWindow({ id: winId, title, body, foot, w: 380, h: 380 });
}
