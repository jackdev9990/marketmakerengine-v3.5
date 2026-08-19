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
import { TABS, PAGES, GROUP_TO_PAGE } from './settings-layout.js';
import { openWindow, closeWindow } from './window.js';

const WIN_ID = 'settings';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

let state = { tab: 'chart', page: 'dataSource' };

/** Build one control for a `group.key` path. Returns null when the path is unknown. */
function buildControl(path, S, commit) {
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
  } else if (field.kind === 'pick') {
    input = el('select');
    for (const o of field.options) {
      const opt = el('option', null, o);
      opt.value = o;
      if (o === field.value) opt.selected = true;
      input.appendChild(opt);
    }
    input.addEventListener('change', () => commit(g, k, input.value));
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
    /* A swatch AND the hex, because a colour someone chose once needs to be repeatable. Picking
       from a wheel is fine for exploring; typing #1c46c8 is how you match a value you already
       have, and every reference tool with a serious colour picker offers both. */
    input = el('span', 'swatchwrap');
    const sw = el('input', 'swatch');
    sw.type = 'color';
    sw.value = field.value;

    const hex = el('input', 'hex');
    hex.type = 'text';
    hex.value = String(field.value).toUpperCase();
    hex.spellcheck = false;
    hex.setAttribute('aria-label', `${field.label} hex value`);

    const valid = (v) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);

    sw.addEventListener('input', () => {
      hex.value = sw.value.toUpperCase();
      hex.classList.remove('bad');
      commit(g, k, sw.value);
    });
    hex.addEventListener('input', () => {
      const v = hex.value.trim().replace(/^(?=[0-9a-f])/i, '#');
      const ok = valid(v);
      hex.classList.toggle('bad', !ok);
      if (!ok) return;
      sw.value = v.length === 4
        ? '#' + v.slice(1).split('').map((c) => c + c).join('')
        : v;
      commit(g, k, sw.value);
    });
    hex.addEventListener('blur', () => {
      // a half-typed value must not stick around looking like the current colour
      hex.value = String(sw.value).toUpperCase();
      hex.classList.remove('bad');
    });

    input.append(sw, hex);
  }

  if (!input) return null;
  input.classList.add('fld-input');
  if (field.disabled) {
    input.disabled = true;
    input.title = typeof field.disabled === 'string' ? field.disabled : 'Not available yet';
  }
  return { input, field };
}

export function renderPage(page, S, commit, ctx, onAction) {
  const body = el('div', 'set-page');

  for (const spec of page.rows) {
    // explanatory copy, as the reference has beneath several controls
    if (spec && spec.note) {
      body.appendChild(el('div', 'set-note', spec.note));
      continue;
    }
    if (spec && spec.head) {
      body.appendChild(el('div', 'set-head', spec.head));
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
      const b = el('button', 'btn ghost set-btn', spec.button);
      b.addEventListener('click', () => onAction(spec.action));
      body.appendChild(b);
      continue;
    }

    // several controls on one line - colour pairs and triples
    if (spec && spec.row) {
      const built = spec.row.map((p) => buildControl(p, S, commit)).filter(Boolean);
      if (!built.length) continue;
      const row = el('div', 'fld');
      row.appendChild(el('label', 'fld-label', spec.label || built[0].field.label));
      const cell = el('div', 'fld-multi');
      for (const b of built) cell.appendChild(b.input);
      row.appendChild(cell);
      body.appendChild(row);
      continue;
    }

    const path = typeof spec === 'string' ? spec : spec.path;
    const built = buildControl(path, S, commit);
    if (!built) {
      // Visible on purpose: a layout row naming a field that does not exist is a bug worth seeing.
      body.appendChild(el('div', 'set-missing', `${path} — not in settings tree`));
      continue;
    }
    const row = el('div', 'fld' + (built.field.disabled ? ' fld-disabled' : ''));
    row.appendChild(
      el('label', 'fld-label', (typeof spec === 'object' && spec.label) || built.field.label),
    );
    row.appendChild(built.input);
    if (built.field.help) row.appendChild(el('div', 'fld-help', built.field.help));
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

function paint(api) {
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

  const root = el('div', 'set-root');

  /* --- top tab strip --- */
  const tabs = el('div', 'set-tabs');
  for (const t of TABS) {
    const b = el('button', 'set-tab' + (t.id === state.tab ? ' on' : ''), t.label);
    b.addEventListener('click', () => {
      state.tab = t.id;
      state.page = (PAGES[t.id] && PAGES[t.id][0] && PAGES[t.id][0].id) || null;
      paint(api);
    });
    tabs.appendChild(b);
  }

  /* --- left nav tree --- */
  const nav = el('div', 'set-nav');
  for (const p of pages) {
    const b = el('button', 'set-navitem' + (p.id === state.page ? ' on' : '') + (p.star ? ' star' : ''));
    b.innerHTML = `<span class="set-star">${p.star ? '✻' : ''}</span><span>${p.label}</span>`;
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
  split.append(nav, pane);
  root.append(tabs, split);

  /* --- footer --- */
  const foot = el('div', 'set-foot');
  const help = el('button', 'btn ghost round', '?');
  help.title = 'What am I looking at?';
  help.addEventListener('click', () => {
    const t = page ? `${tabLabel} › ${page.label}` : tabLabel;
    alert(
      `${t}\n\n` +
        'Every control here writes straight into the chart - there is no Apply step, so you can ' +
        'watch a change land while the window stays open.\n\n' +
        'Drag the title bar to move this window, drag any edge or the bottom-right grip to resize, ' +
        'and close it from the × in the top right.',
    );
  });

  const reset = el('button', 'btn ghost', 'Reset all to defaults');
  reset.addEventListener('click', () => {
    if (!confirm('Reset every setting back to its default?')) return;
    api.replaceSettings(resetSettings());
    api.apply();
    paint(api);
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
}
