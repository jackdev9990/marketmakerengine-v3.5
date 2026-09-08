/* The FPBS window, the reference's own form: a left nav that IS the strip - "FPBS Settings",
 * "Global Override", then one entry per ROW SLOT in strip order, dragged to reorder and dimmed
 * when switched off - and a page on the right for whatever is selected. Every row is its own
 * record: type, source, colours, grading, text, cluster filter. Insert / Clone / Delete at the
 * foot, the way it was asked for: "they're like slots... you can build your own."
 */

import { openWindow, closeWindow } from './window.js';
import { makePick } from './menu.js';
import { colorField } from './color-field.js';
import { lucide } from './icons.js';
import { armHapticClose } from './haptics.js';
import { openListSheet } from './mobile-chrome.js';
import { saveSettings, FPBS_ROW_TYPES, FPBS_SOURCES, FPBS_CVD_TYPES, fpbsRowDefaults } from './settings.js';

const WIN_ID = 'ind:fpbs';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const state = { page: 'settings', drag: null };

function rowLabel(r) {
  if (r.type === 'Delta' && r.source === 'Max. delta') return 'Max. delta';
  if (r.type === 'Delta' && r.source === 'Min. delta') return 'Min. delta';
  if (r.type === 'CVD') return `Candle CVD ${r.cvdType === 'Full data' ? 'Full' : r.cvdType || 'Full'}`;
  if (r.type === 'Volume') return 'Candle volume';
  if (r.type === 'Delta') return 'Candle delta';
  return r.type;
}

/* ---------------------------------------------------------------- fields */

/* The house field row - the same classes the settings browser renders, so this window is
   the same object at a glance. */
function fieldRow(label, control, note) {
  const r = el('div', 'fld');
  r.appendChild(el('label', 'fld-label', label));
  const cell = el('div', 'fld-multi');
  cell.appendChild(control);
  r.appendChild(cell);
  if (note) r.appendChild(el('div', 'fld-help', note));
  return r;
}

function check(on, onFlip) {
  const c = el('input', 'fld-input');
  c.type = 'checkbox';
  c.checked = !!on;
  c.addEventListener('change', () => onFlip(c.checked));
  return c;
}

function num(value, lo, hi, step, onSet) {
  const n = el('input', 'fld-input');
  n.type = 'number';
  n.value = String(value);
  n.min = lo;
  n.max = hi;
  n.step = step;
  n.addEventListener('change', () => {
    let v = Number(n.value);
    if (!Number.isFinite(v)) v = value;
    v = Math.max(lo, Math.min(hi, v));
    n.value = String(v);
    onSet(v);
  });
  return n;
}

function rule() { return el('div', 'fp-rule'); }

/* ------------------------------------------------------------------ pages */

function settingsPage(S, commit, rerender) {
  const f = S.fpbs.fields;
  const page = el('div', 'set-page');
  const set = (k) => (v) => commit(k, v);
  page.appendChild(fieldRow('Row Height', num(f.rowHeight.value, 8, 50, 1, set('rowHeight'))));
  page.appendChild(fieldRow('Min width to show text', num(f.minTextWidth.value, 1, 40, 1, set('minTextWidth'))));
  page.appendChild(fieldRow('Text align', makePick(['Left', 'Center', 'Right'], f.textAlign.value, set('textAlign'))));
  page.appendChild(rule());
  page.appendChild(fieldRow('Hide zeros', check(f.hideZeros.value, set('hideZeros'))));
  page.appendChild(fieldRow('Legend on the left', check(f.legendLeft.value, set('legendLeft'))));
  const pair = el('span', 'fld-pair');
  pair.append(check(f.showLabel.value, set('showLabel')), check(f.showLabelBg.value, set('showLabelBg')));
  page.appendChild(fieldRow('Show Indicator Label, Bg.', pair));
  page.appendChild(fieldRow('Show FPBS', check(f.show.value, set('show'))));
  const foot = el('div', 'fp-links');
  foot.appendChild(el('span', 'spacer'));
  const ins = el('button', 'fp-link');
  ins.appendChild(lucide('plus', 12));
  ins.appendChild(el('span', null, 'Insert row'));
  ins.addEventListener('click', () => {
    const spec = [...f.rowSpec.value, fpbsRowDefaults('Volume')];
    commit('rowSpec', spec);
    state.page = `row:${spec.length - 1}`;
    rerender();
  });
  foot.appendChild(ins);
  page.appendChild(foot);
  return page;
}

function overridePage(S, commit) {
  const f = S.fpbs.fields;
  const page = el('div', 'set-page');
  const set = (k) => (v) => commit(k, v);
  const sizePair = el('span', 'fld-pair');
  sizePair.append(check(f.overrideTextSize.value, set('overrideTextSize')),
    num(f.overrideTextSizePx.value, 7, 18, 1, set('overrideTextSizePx')));
  page.appendChild(fieldRow('Override text size (all rows)', sizePair));
  page.appendChild(fieldRow('Override Show Text (all rows)', check(f.overrideShowText.value, set('overrideShowText'))));
  page.appendChild(fieldRow(`Override Color grade steps (all rows) [${f.colorGradeSteps.value}]`,
    check(f.overrideSteps.value, set('overrideSteps'))));
  /* The reference's shading engine controls need its CVD-shade algorithm, which this build does
     not have. Named and dimmed rather than pretending. */
  for (const [label, why] of [
    ['Shading engine - Volatility Decay Step [0.7]', 'needs the cluster-shade engine'],
    ['Shading engine - Insignificant Noise % [0.15]', 'needs the cluster-shade engine'],
    ['Shading engine - Noise Filter Cap [0.5]', 'needs the cluster-shade engine'],
  ]) {
    const c = check(false, () => {});
    c.disabled = true;
    const r = fieldRow(label, c);
    r.classList.add('fld-disabled');
    r.appendChild(el('span', 'fld-why', why));
    page.appendChild(r);
  }
  return page;
}

function rowPage(S, idx, commit, rerender) {
  const f = S.fpbs.fields;
  const spec = f.rowSpec.value;
  const row = spec[idx];
  if (!row) return el('div', 'set-page');
  const page = el('div', 'set-page');
  const patch = (changes, repaint) => {
    const next = spec.map((r, i) => (i === idx ? { ...r, ...changes } : r));
    commit('rowSpec', next);
    if (repaint) rerender();
  };

  page.appendChild(fieldRow('Enable row', check(row.on, (v) => patch({ on: v }, true))));
  page.appendChild(fieldRow('Row type', makePick(FPBS_ROW_TYPES, row.type, (t) => {
    const src = (FPBS_SOURCES[t] || [{ id: '' }])[0].id;
    patch({ type: t, source: src }, true);
  })));

  const sources = FPBS_SOURCES[row.type] || [];
  const srcLabel = row.type === 'Volume' ? 'Volume source' : row.type === 'Delta' ? 'Delta source'
    : row.type === 'CVD' ? 'CVD source' : `${row.type} source`;
  page.appendChild(fieldRow(srcLabel, makePick(
    sources.map((o) => ({ id: o.id, label: o.id, off: !!o.off, why: o.off })),
    row.source, (v) => patch({ source: v }, true),
  ), 'Custom Split CVD allows to drag CVD start anywhere on FPBS.'));
  if (row.type === 'CVD') {
    page.appendChild(fieldRow('CVD type', makePick(FPBS_CVD_TYPES, row.cvdType || 'Full data', (v) => patch({ cvdType: v }, true))));
  }

  if (row.type === 'POC') {
    page.appendChild(fieldRow('POC bg. grow Up /Down', check(row.pocGrow, (v) => patch({ pocGrow: v }))));
    page.appendChild(fieldRow('Sequence max steps', num(row.pocSteps ?? 8, 1, 50, 1, (v) => patch({ pocSteps: v }))));
    page.appendChild(fieldRow('Shade clusters', check(row.shadeClusters, (v) => patch({ shadeClusters: v }))));
    page.appendChild(rule());
    page.appendChild(fieldRow('Show text', check(row.showText !== false, (v) => patch({ showText: v }))));
    const otc = el('span', 'fld-pair');
    otc.append(check(row.overrideTextColor, (v) => patch({ overrideTextColor: v })),
      colorField(row.textColor || '#ffffff', (v) => patch({ textColor: v })));
    page.appendChild(fieldRow('Override text color', otc));
    page.appendChild(fieldRow('Shade text as cluster', check(row.shadeText, (v) => patch({ shadeText: v }))));
  } else {
    const signed = row.type === 'Delta' || row.type === 'CVD';
    const cols = el('span', 'fld-pair');
    cols.appendChild(colorField(row.bgUp, (v) => patch({ bgUp: v })));
    if (signed) cols.appendChild(colorField(row.bgDown, (v) => patch({ bgDown: v })));
    page.appendChild(fieldRow(signed ? `${row.type} background color +/-` : `${row.type} background color`, cols));
    page.appendChild(fieldRow('Color grade steps', num(row.steps ?? 20, 2, 100, 1, (v) => patch({ steps: v }))));
    page.appendChild(fieldRow('Shade clusters', check(row.shadeClusters, (v) => patch({ shadeClusters: v }))));
    page.appendChild(fieldRow('Color grade stop %', num(row.stopPct ?? 90, 10, 100, 1, (v) => patch({ stopPct: v }))));
    page.appendChild(rule());
    page.appendChild(fieldRow('Show text', check(row.showText !== false, (v) => patch({ showText: v }))));
    const otc = el('span', 'fld-pair');
    otc.append(check(row.overrideTextColor, (v) => patch({ overrideTextColor: v })),
      colorField(row.textColor || '#ffffff', (v) => patch({ textColor: v })));
    page.appendChild(fieldRow('Override text color', otc));
    page.appendChild(fieldRow('Short numbers', check(row.shortNumbers !== false, (v) => patch({ shortNumbers: v }))));
    page.appendChild(fieldRow('Inverse cluster color', check(row.inverse, (v) => patch({ inverse: v }))));
    page.appendChild(fieldRow('Shade text as cluster', check(row.shadeText, (v) => patch({ shadeText: v }))));
    if (signed) page.appendChild(fieldRow('Show text as %', check(row.pct, (v) => patch({ pct: v }))));
    page.appendChild(rule());
    page.appendChild(fieldRow('Enable Cluster Filter', check(row.filterOn, (v) => patch({ filterOn: v }))));
    page.appendChild(fieldRow('Filter Threshold (0 USD)', num(row.filterUsd ?? 0, 0, 1e12, 1, (v) => patch({ filterUsd: v }))));
    page.appendChild(fieldRow(signed ? 'Filter Background: Delta +/-' : 'Filter Background:', check(row.filterBg, (v) => patch({ filterBg: v }))));
    page.appendChild(fieldRow(signed ? 'Filter Border: Delta +/-' : 'Filter Border:', check(row.filterBorder, (v) => patch({ filterBorder: v }))));
    page.appendChild(fieldRow('Filter Border width', num(row.filterBorderW ?? 1, 1, 6, 1, (v) => patch({ filterBorderW: v }))));
    page.appendChild(fieldRow(signed ? 'Filter Text Color: Delta +/-' : 'Filter Text Color:', check(row.filterText, (v) => patch({ filterText: v }))));
    page.appendChild(fieldRow('Hide Clusters if Filter no pass', check(row.filterHideCells, (v) => patch({ filterHideCells: v }))));
    page.appendChild(fieldRow('Hide Text if Filter no pass', check(row.filterHideText, (v) => patch({ filterHideText: v }))));
  }

  const foot = el('div', 'fp-links');
  const del = el('button', 'fp-link danger');
  del.appendChild(lucide('trash', 12));
  del.appendChild(el('span', null, 'Delete row'));
  del.addEventListener('click', () => {
    const next = spec.filter((_, i) => i !== idx);
    commit('rowSpec', next);
    state.page = next.length ? `row:${Math.max(0, idx - 1)}` : 'settings';
    rerender();
  });
  const ins = el('button', 'fp-link');
  ins.appendChild(lucide('plus', 12));
  ins.appendChild(el('span', null, 'Insert row'));
  ins.addEventListener('click', () => {
    const next = [...spec.slice(0, idx + 1), fpbsRowDefaults('Volume'), ...spec.slice(idx + 1)];
    commit('rowSpec', next);
    state.page = `row:${idx + 1}`;
    rerender();
  });
  const clone = el('button', 'fp-link');
  clone.appendChild(lucide('plus', 12));
  clone.appendChild(el('span', null, 'Clone row'));
  clone.addEventListener('click', () => {
    const next = [...spec.slice(0, idx + 1), { ...row }, ...spec.slice(idx + 1)];
    commit('rowSpec', next);
    state.page = `row:${idx + 1}`;
    rerender();
  });
  foot.append(del, el('span', 'spacer'), ins, clone);
  page.appendChild(foot);
  return page;
}

/* ------------------------------------------------------------------- nav */

function buildNav(S, commit, rerender) {
  const nav = el('nav', 'set-nav fp-nav');
  const item = (key, label, cls = '') => {
    const b = el('button', 'set-navitem' + (state.page === key ? ' on' : '') + (cls ? ' ' + cls : ''), label);
    b.addEventListener('click', () => { state.page = key; rerender(); });
    return b;
  };
  nav.appendChild(item('settings', 'FPBS Settings'));
  nav.appendChild(item('override', 'Global Override'));
  const spec = S.fpbs.fields.rowSpec.value;
  spec.forEach((row, i) => {
    const b = item(`row:${i}`, rowLabel(row), 'fp-row' + (row.on ? '' : ' off'));
    b.draggable = true;
    b.dataset.idx = String(i);
    const grip = el('span', 'fp-grip');
    grip.appendChild(lucide('gripVertical', 10));
    b.prepend(grip);
    /* Drag to reorder: the strip's order IS this list's order. Native drag, the same as the
       tabs - it is the one pointer gesture that reads as "move this". */
    b.addEventListener('dragstart', (e) => {
      state.drag = i;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(i));
      b.classList.add('dragging');
    });
    b.addEventListener('dragend', () => { state.drag = null; b.classList.remove('dragging'); });
    b.addEventListener('dragover', (e) => {
      if (state.drag == null || state.drag === i) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      b.classList.add('drop-before');
    });
    b.addEventListener('dragleave', () => b.classList.remove('drop-before'));
    b.addEventListener('drop', (e) => {
      e.preventDefault();
      b.classList.remove('drop-before');
      const from = state.drag;
      state.drag = null;
      if (from == null || from === i) return;
      const next = [...spec];
      const [moved] = next.splice(from, 1);
      next.splice(i, 0, moved);
      commit('rowSpec', next);
      state.page = `row:${i}`;
      rerender();
    });
    nav.appendChild(b);
  });
  return nav;
}

/* ---------------------------------------------------------------- window */

export function openFpbsDialog(api) {
  /* THE PHONE GETS THE SHEET, not this two-pane desk. The desktop form is a mouse interface -
     a nav column beside a page of small labelled fields - and on a 390pt screen it read as a
     cramped table he could not navigate. The phone build keeps every control and re-houses them
     in the app's own sheet grammar: 48pt rows, toggles, steppers, and picks that open the same
     list sheet the period wheel uses. */
  if (document.documentElement.hasAttribute('data-mobile')) return phoneDialog(api);
  const S = api.settings;
  const commit = (k, value) => {
    S.fpbs.fields[k].value = value;
    saveSettings(S);
    api.apply();
  };
  const root = el('div', 'set-root ind-root');
  const split = el('div', 'set-split ind-split');
  const pane = el('div', 'set-pane');
  const rerender = () => {
    const spec = S.fpbs.fields.rowSpec.value;
    if (state.page.startsWith('row:') && !spec[Number(state.page.slice(4))]) state.page = 'settings';
    split.innerHTML = '';
    split.appendChild(buildNav(S, commit, rerender));
    pane.innerHTML = '';
    pane.appendChild(
      state.page === 'settings' ? settingsPage(S, commit, rerender)
        : state.page === 'override' ? overridePage(S, commit)
          : rowPage(S, Number(state.page.slice(4)), commit, rerender));
    split.appendChild(pane);
  };
  rerender();
  root.appendChild(split);
  const foot = el('div', 'set-foot');
  foot.appendChild(el('span', 'spacer'));
  const ok = el('button', 'btn primary', 'OK');
  ok.addEventListener('click', () => closeWindow(WIN_ID));
  foot.appendChild(ok);
  openWindow({ id: WIN_ID, title: 'FPBS Footprint Bar Statistics', body: root, foot, w: 760, h: 560 });
  return true;
}

/* ------------------------------------------------------------------- phone */
/* THE SHEET FORM. Same settings tree, the phone's own grammar: a head with back and close,
 * groups of 48pt rows, a row per control. Picks open the list sheet; numbers step in place;
 * colours keep the shared swatch. Nothing from the desktop form is dropped - the row slots,
 * their every field, the global override and the honestly-dimmed shading engine are all here. */
function phoneDialog(api) {
  const S = api.settings;
  const commit = (k, value) => {
    S.fpbs.fields[k].value = value;
    saveSettings(S);
    api.apply();
  };
  let page = 'main';
  let rerender = () => {};
  const go = (p) => { page = p; rerender(); };

  const root = el('div', 'fpb-root');
  const head = el('div', 'fpb-head');
  const back = el('button', 'fpb-back');
  back.type = 'button';
  back.setAttribute('aria-label', 'Back');
  back.appendChild(lucide('chevronLeft', 16));
  back.addEventListener('click', () => go('main'));
  const title = el('div', 'fpb-title', 'FPBS');
  const x = el('label', 'fpb-x');
  x.setAttribute('role', 'button');
  x.setAttribute('aria-label', 'Close');
  x.appendChild(lucide('x', 16));
  armHapticClose(x, () => closeWindow(WIN_ID));
  head.append(back, title, x);
  const main = el('div', 'fpb-main');
  root.append(head, main);

  /* ---- control rows ---- */
  const toggleRow = (label, get, set) => {
    const r = el('button', 'fpb-row');
    r.type = 'button';
    r.appendChild(el('span', 'fpb-row-label', label));
    const tog = el('span', 'fpb-row-tog' + (get() ? ' on' : ''));
    tog.appendChild(lucide('check', 16));
    const paint = () => tog.classList.toggle('on', !!get());
    r.addEventListener('click', () => { set(!get()); paint(); });
    r.appendChild(tog);
    return r;
  };
  const stepperRow = (label, get, set, lo, hi) => {
    const r = el('div', 'fpb-row');
    r.appendChild(el('span', 'fpb-row-label', label));
    const st = el('span', 'fpb-stepper');
    const minus = el('button', 'fpb-step');
    minus.type = 'button';
    minus.appendChild(lucide('minus', 14));
    const val = el('span', 'fpb-step-val', String(get()));
    const plus = el('button', 'fpb-step');
    plus.type = 'button';
    plus.appendChild(lucide('plus', 14));
    const bump = (d) => {
      const v = Math.max(lo, Math.min(hi, get() + d));
      if (v === get()) return;
      set(v);
      val.textContent = String(v);
    };
    minus.addEventListener('click', () => bump(-1));
    plus.addEventListener('click', () => bump(1));
    st.append(minus, val, plus);
    r.appendChild(st);
    return r;
  };
  const pickRow = (label, options, get, set) => {
    const norm = options.map((o) => (typeof o === 'string' ? { id: o, label: o } : o));
    const r = el('button', 'fpb-row');
    r.type = 'button';
    r.appendChild(el('span', 'fpb-row-label', label));
    const cur = norm.find((o) => o.id === get());
    r.appendChild(el('span', 'fpb-row-val' + (cur && cur.off ? ' dim' : ''), cur ? cur.label : String(get())));
    r.appendChild(lucide('chevronRight', 14));
    r.addEventListener('click', () => {
      openListSheet({
        title: label,
        groups: [{ items: norm.map((o) => ({ id: o.id, label: o.label, on: o.id === get(), off: o.off, why: o.off ? 'not in this build' : undefined })) }],
        onPick: (id) => {
          const hit = norm.find((o) => o.id === id);
          if (hit && hit.off) return;
          set(id);
          rerender();
        },
      });
    });
    return r;
  };
  const colorRow = (label, get, set) => {
    const r = el('div', 'fpb-row');
    r.appendChild(el('span', 'fpb-row-label', label));
    const cell = el('span', 'fpb-row-color');
    cell.appendChild(colorField(get(), set));
    r.appendChild(cell);
    return r;
  };
  const noteRow = (label, why) => {
    const r = el('div', 'fpb-row off');
    r.appendChild(el('span', 'fpb-row-label', label));
    r.appendChild(el('span', 'fpb-row-val', why));
    return r;
  };
  const group = (label) => el('div', 'fpb-group', label);

  /* ---- main page: the strip's slots, then the strip, then the override ---- */
  function mainPage() {
    const f = S.fpbs.fields;
    const spec = f.rowSpec.value;
    const m = el('div', 'fpb-page');
    let drag = null;
    m.appendChild(group('Rows - the strip, top to bottom'));
    spec.forEach((row, i) => {
      const r = el('div', 'fpb-row fpb-slot' + (row.on ? '' : ' off'));
      r.draggable = true;
      const grip = el('span', 'fpb-slot-grip');
      grip.appendChild(lucide('gripVertical', 14));
      r.appendChild(grip);
      r.appendChild(el('span', 'fpb-row-label', rowLabel(row)));
      const tog = el('button', 'fpb-row-tog' + (row.on ? ' on' : ''));
      tog.type = 'button';
      tog.appendChild(lucide('check', 16));
      tog.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = spec.map((x, j) => (j === i ? { ...x, on: !x.on } : x));
        commit('rowSpec', next);
        rerender();
      });
      r.appendChild(tog);
      r.appendChild(lucide('chevronRight', 14));
      r.addEventListener('click', () => go(`row:${i}`));
      r.addEventListener('dragstart', (e) => { drag = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); r.classList.add('dragging'); });
      r.addEventListener('dragend', () => { drag = null; r.classList.remove('dragging'); });
      r.addEventListener('dragover', (e) => { if (drag == null || drag === i) return; e.preventDefault(); r.classList.add('drop-before'); });
      r.addEventListener('dragleave', () => r.classList.remove('drop-before'));
      r.addEventListener('drop', (e) => {
        e.preventDefault();
        r.classList.remove('drop-before');
        const from = drag;
        drag = null;
        if (from == null || from === i) return;
        const next = [...spec];
        const [moved] = next.splice(from, 1);
        next.splice(i, 0, moved);
        commit('rowSpec', next);
        rerender();
      });
      m.appendChild(r);
    });
    const ins = el('button', 'fpb-row');
    ins.type = 'button';
    ins.appendChild(lucide('plus', 15));
    ins.appendChild(el('span', 'fpb-row-label', 'Insert row'));
    ins.addEventListener('click', () => {
      const next = [...f.rowSpec.value, fpbsRowDefaults('Volume')];
      commit('rowSpec', next);
      go(`row:${next.length - 1}`);
    });
    m.appendChild(ins);
    m.appendChild(group('Strip'));
    m.appendChild(stepperRow('Row height', () => f.rowHeight.value, (v) => commit('rowHeight', v), 8, 50));
    m.appendChild(stepperRow('Min width to show text', () => f.minTextWidth.value, (v) => commit('minTextWidth', v), 1, 40));
    m.appendChild(pickRow('Text align', ['Left', 'Center', 'Right'], () => f.textAlign.value, (v) => commit('textAlign', v)));
    m.appendChild(toggleRow('Hide zeros', () => f.hideZeros.value, (v) => commit('hideZeros', v)));
    m.appendChild(toggleRow('Legend on the left', () => f.legendLeft.value, (v) => commit('legendLeft', v)));
    m.appendChild(toggleRow('Show Indicator Label', () => f.showLabel.value, (v) => commit('showLabel', v)));
    m.appendChild(toggleRow('Indicator Label Bg.', () => f.showLabelBg.value, (v) => commit('showLabelBg', v)));
    m.appendChild(toggleRow('Show FPBS', () => f.show.value, (v) => commit('show', v)));

    m.appendChild(group('Global override - every row'));
    const sizeRow = el('div', 'fpb-row');
    sizeRow.appendChild(el('span', 'fpb-row-label', 'Override text size'));
    const st = el('span', 'fpb-stepper');
    const minus = el('button', 'fpb-step');
    minus.type = 'button';
    minus.appendChild(lucide('minus', 14));
    const val = el('span', 'fpb-step-val', f.overrideTextSize.value ? `${f.overrideTextSizePx.value}px` : 'off');
    const plus = el('button', 'fpb-step');
    plus.type = 'button';
    plus.appendChild(lucide('plus', 14));
    const bumpSize = (d) => {
      if (!f.overrideTextSize.value) commit('overrideTextSize', true);
      else commit('overrideTextSizePx', Math.max(7, Math.min(18, f.overrideTextSizePx.value + d)));
      val.textContent = f.overrideTextSize.value ? `${f.overrideTextSizePx.value}px` : 'off';
    };
    minus.addEventListener('click', () => bumpSize(-1));
    plus.addEventListener('click', () => bumpSize(1));
    st.append(minus, val, plus);
    sizeRow.appendChild(st);
    m.appendChild(sizeRow);
    m.appendChild(toggleRow('Override Show Text', () => f.overrideShowText.value, (v) => commit('overrideShowText', v)));
    m.appendChild(toggleRow('Override Color grade steps', () => f.overrideSteps.value, (v) => commit('overrideSteps', v)));
    m.appendChild(noteRow('Shading engine - Volatility Decay', 'needs the cluster-shade engine'));
    m.appendChild(noteRow('Shading engine - Insignificant Noise', 'needs the cluster-shade engine'));
    m.appendChild(noteRow('Shading engine - Noise Filter Cap', 'needs the cluster-shade engine'));
    return m;
  }
  /* ---- a row slot's own page: every field the desktop form carries ---- */
  function rowPage(idx) {
    const f = S.fpbs.fields;
    const spec = f.rowSpec.value;
    const row = spec[idx];
    if (!row) { go('main'); return el('div', 'fpb-page'); }
    const patch = (changes, repaint) => {
      const next = spec.map((r, i) => (i === idx ? { ...r, ...changes } : r));
      commit('rowSpec', next);
      if (repaint) rerender();
    };
    const p = el('div', 'fpb-page');
    const signed = row.type === 'Delta' || row.type === 'CVD';

    p.appendChild(group('Row'));
    p.appendChild(toggleRow('Enable row', () => row.on, (v) => patch({ on: v }, true)));
    p.appendChild(pickRow('Row type', FPBS_ROW_TYPES, () => row.type, (t) => {
      const src = (FPBS_SOURCES[t] || [{ id: '' }])[0].id;
      patch({ type: t, source: src }, true);
      rerender();
    }));
    const sources = FPBS_SOURCES[row.type] || [];
    const srcLabel = row.type === 'Volume' ? 'Volume source' : row.type === 'Delta' ? 'Delta source' : row.type === 'CVD' ? 'CVD source' : `${row.type} source`;
    p.appendChild(pickRow(srcLabel, sources.map((o) => ({ id: o.id, label: o.id, off: !!o.off })), () => row.source, (v) => patch({ source: v }, true)));
    if (row.type === 'CVD') {
      p.appendChild(pickRow('CVD type', FPBS_CVD_TYPES, () => row.cvdType || 'Full data', (v) => patch({ cvdType: v }, true)));
    }

    p.appendChild(group('Colour'));
    if (row.type === 'POC') {
      p.appendChild(toggleRow('POC bg. grow Up / Down', () => row.pocGrow, (v) => patch({ pocGrow: v })));
      p.appendChild(stepperRow('Sequence max steps', () => row.pocSteps ?? 8, (v) => patch({ pocSteps: v }), 1, 50));
    } else {
      p.appendChild(colorRow(signed ? 'Background color + (up)' : 'Background color', () => row.bgUp, (v) => patch({ bgUp: v })));
      if (signed) p.appendChild(colorRow('Background color - (down)', () => row.bgDown, (v) => patch({ bgDown: v })));
      p.appendChild(stepperRow('Color grade steps', () => row.steps ?? 20, (v) => patch({ steps: v }), 2, 100));
      p.appendChild(stepperRow('Color grade stop %', () => row.stopPct ?? 90, (v) => patch({ stopPct: v }), 10, 100));
    }
    p.appendChild(toggleRow('Shade clusters', () => row.shadeClusters, (v) => patch({ shadeClusters: v })));

    p.appendChild(group('Text'));
    p.appendChild(toggleRow('Show text', () => row.showText !== false, (v) => patch({ showText: v }, true)));
    p.appendChild(toggleRow('Override text color', () => row.overrideTextColor, (v) => patch({ overrideTextColor: v })));
    p.appendChild(colorRow('Text color', () => row.textColor || '#ffffff', (v) => patch({ textColor: v })));
    if (row.type !== 'POC') p.appendChild(toggleRow('Short numbers', () => row.shortNumbers !== false, (v) => patch({ shortNumbers: v })));
    p.appendChild(toggleRow('Inverse cluster color', () => row.inverse, (v) => patch({ inverse: v })));
    p.appendChild(toggleRow('Shade text as cluster', () => row.shadeText, (v) => patch({ shadeText: v })));
    if (signed) p.appendChild(toggleRow('Show text as %', () => row.pct, (v) => patch({ pct: v }, true)));

    p.appendChild(group('Cluster filter'));
    p.appendChild(toggleRow('Enable Cluster Filter', () => row.filterOn, (v) => patch({ filterOn: v }, true)));
    p.appendChild(stepperRow('Filter Threshold (USD)', () => row.filterUsd ?? 0, (v) => patch({ filterUsd: v }), 0, 1e9));
    p.appendChild(toggleRow('Filter Background', () => row.filterBg, (v) => patch({ filterBg: v })));
    p.appendChild(toggleRow('Filter Border', () => row.filterBorder, (v) => patch({ filterBorder: v })));
    p.appendChild(stepperRow('Filter Border width', () => row.filterBorderW ?? 1, (v) => patch({ filterBorderW: v }), 1, 6));
    p.appendChild(toggleRow('Filter Text Color', () => row.filterText, (v) => patch({ filterText: v })));
    p.appendChild(toggleRow('Hide Clusters if Filter no pass', () => row.filterHideCells, (v) => patch({ filterHideCells: v })));
    p.appendChild(toggleRow('Hide Text if Filter no pass', () => row.filterHideText, (v) => patch({ filterHideText: v })));

    p.appendChild(group('This slot'));
    const clone = el('button', 'fpb-row');
    clone.type = 'button';
    clone.appendChild(lucide('copy', 15));
    clone.appendChild(el('span', 'fpb-row-label', 'Clone row'));
    clone.addEventListener('click', () => {
      const next = [...spec.slice(0, idx + 1), { ...row }, ...spec.slice(idx + 1)];
      commit('rowSpec', next);
      go(`row:${idx + 1}`);
    });
    p.appendChild(clone);
    const ins = el('button', 'fpb-row');
    ins.type = 'button';
    ins.appendChild(lucide('plus', 15));
    ins.appendChild(el('span', 'fpb-row-label', 'Insert row below'));
    ins.addEventListener('click', () => {
      const next = [...spec.slice(0, idx + 1), fpbsRowDefaults('Volume'), ...spec.slice(idx + 1)];
      commit('rowSpec', next);
      go(`row:${idx + 1}`);
    });
    p.appendChild(ins);
    const del = el('button', 'fpb-row danger');
    del.type = 'button';
    del.appendChild(lucide('trash', 15));
    del.appendChild(el('span', 'fpb-row-label', 'Delete row'));
    del.addEventListener('click', () => {
      const next = spec.filter((_, i) => i !== idx);
      commit('rowSpec', next);
      go(next.length ? `row:${Math.max(0, idx - 1)}` : 'main');
    });
    p.appendChild(del);
    return p;
  }
  rerender = () => {
    const spec = S.fpbs.fields.rowSpec.value;
    if (page.startsWith('row:') && !spec[Number(page.slice(4))]) page = 'main';
    const isRow = page.startsWith('row:');
    back.style.visibility = isRow ? 'visible' : 'hidden';
    const idx = isRow ? Number(page.slice(4)) : -1;
    title.textContent = isRow ? rowLabel(spec[idx] || {}) : 'FPBS';
    main.innerHTML = '';
    main.appendChild(page === 'main' ? mainPage() : rowPage(idx));
  };
  rerender();
  openWindow({ id: WIN_ID, title: 'FPBS', body: root, bare: true, onClose: () => {} });
  return true;
}
