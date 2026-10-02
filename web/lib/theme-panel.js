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
import { CHROME_THEMES } from './appearance.js';

/* Which packs are light. Used to keep the chart palette on the same side as the chrome.
 * 'TradingView Light' was missing from this set, so choosing it handed the chart the dark
 * Familiar palette - the mismatch the presets exist to prevent, produced by the list underneath
 * them. */
const LIGHT_CHROME = new Set(['Windows', 'Windows Classic', 'Exo Light', 'Solarized Light',
  'Atom One Light', 'TradingView Light']);

/* Packs that ARE an appearance, not just a colour scheme. Choosing one of these should bring its
 * own chart palette rather than the generic light or dark stand-in. */
const PACK_APPEARANCE = {
  'TradingView Dark': 'TradingView',
  'TradingView Light': 'TradingView Light',
  'Exo Dark': 'Familiar',
  'Exo Darker': 'Familiar',
  'Exo Light': 'Win32',
  Windows: 'Win32',
  'Windows Classic': 'Win32',
  'Windows Dark': 'Familiar',
  'Terminal Black': 'Terminal',
};

const WIN_ID = 'theme';

/* A light chart under dark chrome is a lamp in a dark room - it is not a look anyone chooses on
 * purpose. The presets keep the two halves in agreement. */
/* Light and Dark are the SAME application with the lights flipped: both native Windows chrome,
   same type, same sizes, same square corners. Dark used to borrow Exo Dark, which swapped the
   font stack, the control sizes and the radii along with the colours - "the typography changes
   so much when I click dark" was the exact complaint. */
const PRESETS = {
  /* Plain light and plain dark FIRST, and neutral rather than borrowed. These two were the Windows
     control palettes - #f0f0f0 grey and #202020 - so the light switch handed you an operating
     system's colours instead of the product's. */
  Light: { theme: 'TradingView Light', chrome: 'Light' },
  Dark: { theme: 'Own identity', chrome: 'Dark' },
  /* Two TradingView presets rather than one, because the entire value of that look is that it is
     FAMILIAR, and half the people who know it know it dark and half know it light. Offering only
     one would make the other half convert it by hand, which is the opposite of familiar. */
  'TV Dark': { theme: 'TradingView', chrome: 'TradingView Dark' },
  'TV Light': { theme: 'TradingView Light', chrome: 'TradingView Light' },
  /* The TC2000 console: raw primaries on pure black, the Exo layout underneath. */
  Terminal: { theme: 'Terminal', chrome: 'Terminal Black' },
};

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* Typography, as three named choices rather than a font field. Nobody wants to type a font stack
 * into a trading terminal; they want the numbers to look like the numbers in the tool they came
 * from. Each option names what it is FOR, and the chart and the interface move together. */
const TYPE_SETS = {
  System: { chart: 'System', blurb: 'Segoe UI throughout. What the rest of the desktop uses.' },
  Mono: { chart: 'Monospace', blurb: 'Every digit the same width, so columns line up.' },
  Condensed: { chart: 'Condensed', blurb: 'Narrow figures. More numbers per cell.' },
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
    b.dataset.preset = name;
    b.addEventListener('click', () => {
      /* The typography choice belongs to the Typography list, not to the light switch. Each chart
         palette carries a default font, and applyAppearance treats a font matching ANY theme's
         default as fair game to replace - so a hand-picked Condensed flipped to System on every
         preset click. Carried across explicitly: the preset changes colours, nothing else. */
      const font = api.get('chart.font');
      api.set('appearance.theme', preset.theme);
      api.set('appearance.chromeTheme', preset.chrome);
      api.apply();
      api.set('chart.font', font);
      api.apply();
      paint();
    });
    quick.appendChild(b);
  }
  body.appendChild(quick);

  const split = el('div', 'th-split');
  const typeCol = el('div', 'th-col');
  const chromeCol = el('div', 'th-col');
  split.append(typeCol, chromeCol);
  body.appendChild(split);

  function paint() {
    const cur = now();
    const font = api.get('chart.font');

    typeCol.innerHTML = '';
    typeCol.appendChild(el('div', 'th-head', 'Typography'));
    const typeList = el('div', 'th-fixedlist th-list');
    for (const [name, set] of Object.entries(TYPE_SETS)) {
      const b = el('button', 'th-item' + (set.chart === font ? ' on' : ''));
      b.appendChild(el('span', 'th-item-name', name));
      b.appendChild(el('span', 'th-item-blurb', set.blurb));
      b.addEventListener('click', () => {
        api.set('chart.font', set.chart);
        api.apply();
        paint();
      });
      typeList.appendChild(b);
    }
    typeCol.appendChild(typeList);

    /* The full chrome list stays, one level down: the two presets cover the choice people make,
       and the nineteen packs are for the day someone wants Nord. */
    chromeCol.innerHTML = '';
    chromeCol.appendChild(el('div', 'th-head', 'More themes'));
    const list = el('div', 'th-list');
    for (const [name, pal] of Object.entries(CHROME_THEMES)) {
      const b = el('button', 'th-item th-pack' + (name === cur.chrome ? ' on' : ''));
      /* WHAT IT LOOKS LIKE, beside its name. Twenty-one rows reading Nord, Darcula, Gruvbox Dark
         Hard, Material Oceanic is a list you can only use if you already know every one of them
         by heart - and on a phone it is the whole screen. The pack is six colours; three of them
         drawn at 34x20 is the answer to "which of these is light" without opening it.
         [bg, panel, line, ink, inkDim, sel] - see CHROME_THEMES. */
      const sw = el('span', 'th-swatch');
      sw.style.background = pal[0];
      sw.style.borderColor = pal[2];
      const bar = el('span', 'th-swatch-ink');
      bar.style.background = pal[3];
      const bar2 = el('span', 'th-swatch-dim');
      bar2.style.background = pal[4];
      sw.append(bar, bar2);
      b.append(sw, el('span', 'th-item-name', name));
      b.addEventListener('click', () => {
        const font = api.get('chart.font');
        api.set('appearance.chromeTheme', name);
        /* A chrome pack decides light or dark on its own, so the chart palette has to follow it or
           the two disagree - a dark chart in light chrome is the exact mismatch the presets exist
           to prevent. */
        api.set('appearance.theme', PACK_APPEARANCE[name]
          ?? (LIGHT_CHROME.has(name) ? 'TradingView Light' : 'TradingView'));
        api.apply();
        api.set('chart.font', font);
        api.apply();
        paint();
      });
      list.appendChild(b);
    }
    chromeCol.appendChild(list);

    for (const b of quick.children) {
      const p = PRESETS[b.dataset.preset];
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
