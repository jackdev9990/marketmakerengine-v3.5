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
