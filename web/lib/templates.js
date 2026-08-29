/* Templates: named, reusable settings.
 *
 * A workspace captures the whole screen; a template captures ONE thing's settings so it can be
 * put on another chart. Those are different needs and the reference keeps them apart for a
 * reason: you save a workspace once a month and apply a template several times a day.
 *
 * Three scopes, because the question "save what?" has three honest answers:
 *
 *   chart      everything except the instrument and timeframe - the look of the chart
 *   indicator  one group, so a DBars setup can be moved without dragging the rest along
 *   drawing    one drawing's style, so the next trend line comes out the same
 *
 * Deliberately NOT saved with a template: the instrument, the timeframe and the tick. Applying a
 * template should never move the chart off what is being watched, and a template that changes the
 * symbol is a workspace wearing the wrong name.
 */

import { openWindow, closeWindow } from './window.js';
import { lucide } from './icons.js';
import { askText, askConfirm, notice } from './ask.js';

const LS_KEY = 'orderflow.templates.v1';
const WIN_ID = 'templates';

/* The chart's identity, never captured. */
const NEVER = new Set(['chart.timeframe', 'chart.tickSize', 'data.exchangeTick', 'data.contractSize']);

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function save(list) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(list));
  } catch {
    /* quota: templates are a convenience, not worth interrupting anyone over */
  }
}

export const list = (scope) => load().filter((t) => !scope || t.scope === scope);

/**
 * Capture the current values.
 * @param {object} settings the live settings tree
 * @param {string} scope    'chart' | 'indicator' | 'drawing'
 * @param {string} [group]  required for 'indicator'
 */
export function capture(settings, scope, group) {
  const values = {};
  const groups = scope === 'indicator' && group ? [group] : Object.keys(settings);
  for (const g of groups) {
    const grp = settings[g];
    if (!grp) continue;
    for (const [k, f] of Object.entries(grp.fields)) {
      const path = `${g}.${k}`;
      if (NEVER.has(path)) continue;
      // a disabled control has no working value to carry, so it would only travel as noise
      if (f.disabled) continue;
      values[path] = f.value;
    }
  }
  return values;
}

export function saveTemplate(name, settings, scope, group) {
  const next = load().filter((t) => !(t.name === name && t.scope === scope && t.group === group));
  next.push({
    name,
    scope,
    group,
    savedAt: new Date().toISOString(),
    values: capture(settings, scope, group),
  });
  save(next);
  return next;
}

/**
 * Apply a template onto the live tree.
 *
 * Values are matched by path and validated against the field they land on, because a template
 * saved before a dropdown's options changed would otherwise leave a select showing nothing, and a
 * number saved before a range tightened would sit outside it. Unknown paths are skipped rather
 * than added, so an old template cannot resurrect a setting that has since been removed.
 *
 * @returns {{applied: number, skipped: number}}
 */
export function applyTemplate(tpl, settings) {
  let applied = 0;
  let skipped = 0;
  for (const [path, value] of Object.entries(tpl.values || {})) {
    const [g, k] = path.split('.');
    const f = settings[g] && settings[g].fields[k];
    if (!f || f.disabled) { skipped++; continue; }
    if (f.kind === 'pick' && !f.options.includes(value)) { skipped++; continue; }
    if (f.kind === 'num' && !Number.isFinite(Number(value))) { skipped++; continue; }
    if (f.kind === 'rows' && !Array.isArray(value)) { skipped++; continue; }
    f.value = f.kind === 'num'
      ? Math.max(f.min ?? -Infinity, Math.min(f.max ?? Infinity, Number(value)))
      : value;
    applied++;
  }
  return { applied, skipped };
}

export function removeTemplate(tpl) {
  save(load().filter((t) => !(t.name === tpl.name && t.scope === tpl.scope && t.group === tpl.group)));
}

/* ------------------------------------------------------------- the window */

/**
 * @param {object} api    { settings, apply, replaceSettings }
 * @param {string} scope  which kind to manage
 * @param {string} [group] the indicator group, for scope 'indicator'
 */
export function openTemplates(api, scope = 'chart', group) {
  const paint = () => {
    const mine = load().filter((t) => t.scope === scope && (scope !== 'indicator' || t.group === group));
    const root = el('div', 'tpl-root');

    const bar = el('div', 'tpl-bar');
    const label = scope === 'indicator' ? `${group} settings` : 'chart settings';
    bar.appendChild(el('span', 'tpl-scope', `Templates for ${label}`));
    bar.appendChild(el('span', 'spacer'));
    const saveBtn = el('button', 'btn ghost', 'Save current as…');
    saveBtn.addEventListener('click', () => {
      askText('Save template', 'Template name', `${label} ${mine.length + 1}`).then((name) => {
        if (!name) return;
        saveTemplate(name, api.settings, scope, group);
        paint();
      });
    });
    bar.appendChild(saveBtn);
    root.appendChild(bar);

    const rows = el('div', 'tpl-list');
    if (!mine.length) {
      rows.appendChild(el('div', 'muted pad',
        'No templates yet. "Save current as…" stores every setting in this scope under a name, '
        + 'so it can be put on another chart. The instrument, timeframe and tick are never '
        + 'captured - applying a template should not move the chart off what you are watching.'));
    }

    for (const t of mine) {
      const row = el('div', 'tpl-row');
      row.appendChild(el('span', 'tpl-name', t.name));
      row.appendChild(el('span', 'tpl-meta',
        `${Object.keys(t.values || {}).length} settings · ${(t.savedAt || '').slice(0, 10)}`));

      const apply = el('button', 'btn ghost tpl-apply', 'Apply');
      apply.addEventListener('click', () => {
        const r = applyTemplate(t, api.settings);
        api.apply();
        if (r.skipped) {
          notice('Template applied', `Applied ${r.applied} settings. ${r.skipped} were skipped `
            + 'because they no longer exist or no longer accept the stored value.');
        }
        paint();
      });
      row.appendChild(apply);

      const del = el('button', 'tpl-x');
      del.appendChild(lucide('x', 12));
      del.title = 'Delete template';
      del.addEventListener('click', () => {
        askConfirm('Delete template', `Delete template "${t.name}"?`, 'Delete', true).then((yes) => {
          if (!yes) return;
          removeTemplate(t);
          paint();
        });
      });
      row.appendChild(del);
      rows.appendChild(row);
    }
    root.appendChild(rows);

    const foot = el('div', 'set-foot');
    foot.appendChild(el('span', 'spacer'));
    const ok = el('button', 'btn primary', 'OK');
    ok.addEventListener('click', () => closeWindow(WIN_ID));
    foot.appendChild(ok);

    openWindow({ id: WIN_ID, title: 'Templates', body: root, foot, w: 520, h: 420 });
  };

  paint();
}
