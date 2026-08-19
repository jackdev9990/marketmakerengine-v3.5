/* The theme panel.
 *
 * Appearance lived two levels inside the settings tree, which is the right home for a setting you
 * choose once and the wrong one for light-versus-dark: that is a thing people flip when the sun
 * moves, and it has to be one click from the chart.
 *
 * The two lists are separate on purpose, because they answer different questions - the chart's
 * palette and the application's chrome - but almost nobody wants to answer them separately, so
 * the pair of buttons at the top sets both at once and the lists are there for the times you do.
 */

import { openWindow, closeWindow } from './window.js';
import { THEMES, CHROME_THEMES } from './appearance.js';

const WIN_ID = 'theme';

/* A light chart under dark chrome is a lamp in a dark room - it is not a look anyone chooses on
 * purpose. The presets keep the two halves in agreement. */
const PRESETS = {
  Light: { theme: 'Win32', chrome: 'Windows' },
  Dark: { theme: 'Familiar', chrome: 'Exo Dark' },
};

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/**
 * @param {object} api { get(path), set(path, value), apply() }
 */
export function openThemePanel(api) {
  const body = el('div', 'th-root');

  const now = () => ({ theme: api.get('appearance.theme'), chrome: api.get('appearance.chromeTheme') });

  const quick = el('div', 'th-quick');
  for (const [name, preset] of Object.entries(PRESETS)) {
    const b = el('button', 'th-preset', name);
    b.addEventListener('click', () => {
      api.set('appearance.theme', preset.theme);
      api.set('appearance.chromeTheme', preset.chrome);
      api.apply();
      paint();
    });
    quick.appendChild(b);
  }
  body.appendChild(quick);

  const split = el('div', 'th-split');
  const chartCol = el('div', 'th-col');
  const chromeCol = el('div', 'th-col');
  split.append(chartCol, chromeCol);
  body.appendChild(split);

  function paint() {
    const cur = now();
    for (const [col, head, options, path, value] of [
      [chartCol, 'Chart', THEMES, 'appearance.theme', cur.theme],
      [chromeCol, 'Application', Object.keys(CHROME_THEMES), 'appearance.chromeTheme', cur.chrome],
    ]) {
      col.innerHTML = '';
      col.appendChild(el('div', 'th-head', head));
      const list = el('div', 'th-list');
      for (const name of options) {
        const b = el('button', 'th-item' + (name === value ? ' on' : ''), name);
        b.addEventListener('click', () => {
          api.set(path, name);
          api.apply();
          paint();
        });
        list.appendChild(b);
      }
      col.appendChild(list);
    }
    for (const b of quick.children) {
      const p = PRESETS[b.textContent];
      b.classList.toggle('on', p.theme === cur.theme && p.chrome === cur.chrome);
    }
  }
  paint();

  const foot = el('div', 'th-foot');
  const ok = el('button', 'btn primary', 'Close');
  ok.addEventListener('click', () => closeWindow(WIN_ID));
  foot.appendChild(ok);

  openWindow({ id: WIN_ID, title: 'Theme', body, foot });
}
