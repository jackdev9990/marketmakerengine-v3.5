/* Appearance: one switch that moves the whole app between two coherent looks.
 *
 * "Familiar" is the reference tool's visual grammar - blue buy, red sell, near-black ground,
 * condensed type, dense bands - for someone whose hands and eyes were trained there. "Own
 * identity" is this project's own: neutral ground, green buy, a system face.
 *
 * A theme is not just CSS here, because half the app is a canvas. Chrome reads CSS custom
 * properties; the chart reads the colours out of the settings tree. So applying a theme writes
 * BOTH, and it writes the settings tree rather than a parallel palette - otherwise the colour
 * pickers in Settings would disagree with what is on screen, which is worse than either look.
 *
 * Values the user has changed by hand are left alone. Switching a theme should not silently
 * discard the one colour someone deliberately picked.
 */

import { defaults } from './settings.js';

export const THEMES = ['Familiar', 'Own identity'];

const KEY = 'orderflow.appearance.v1';

/* Chart colours per theme, keyed by field name in the settings tree's `colors` group.
 *
 * The candles stay green and red in BOTH themes, and that is not an oversight: the reference
 * draws green/red candles over a blue/red cluster ladder, so the candle answers "which way did
 * this bar close" while the ladder answers "who was crossing the spread". Making both blue/red
 * would collapse two questions into one colour. */
const PALETTES = {
  /* MEASURED from the owner's running 3.7.0, not remembered: the whole chart canvas was sampled
     and the histogram counted. Ground #1c1c1c-#222222, candles #22c55e / #ef4444, POC #fff978,
     and - the part that makes it look expensive - the ladder cells are NEAR-WHITE tints of red
     and green (#e5c9c9, #d3e9db, #ece4e4), not saturated fills.
     
     That is the whole trick. Saturation is spent on two things only: the candle body and the POC.
     Everything else is a pale wash, so the eye reads structure first and colour second. Painting
     every level in full-strength green and red is what makes a footprint look cheap - it is the
     same mistake as a chart where every series is a primary. */
  Familiar: {
    background: '#1f1f1f',
    grid: '#282828',
    buy: '#22c55e',
    sell: '#ef4444',
    /* the candle: saturated, and the only strong colour on the pane */
    candleUp: '#22c55e',
    candleDown: '#ef4444',
    volUp: '#22c55e',
    volDown: '#ef4444',
    poc: '#fff978',
    pocFill: '#fff978',
    imbBuy: '#22c55e',
    imbSell: '#ef4444',
    vwap: '#e7c74a',
    cvd: '#e7c74a',
    oi: '#4a7fd4',
    rektLong: '#ef4444',
    rektShort: '#22c55e',
    sessionMarker: '#3a3a3a',
    dayMarker: '#676767',
  },
  'Own identity': {
    background: '#0f0f11',
    grid: '#1a1a1d',
    buy: '#21924f',
    sell: '#c2382f',
    candleUp: '#35c46f',
    candleDown: '#e85449',
    volUp: '#21924f',
    volDown: '#c2382f',
    poc: '#8f7434',
    pocFill: '#d9a441',
    imbBuy: '#35c46f',
    imbSell: '#e85449',
    vwap: '#7aa2f7',
    cvd: '#d9a441',
    oi: '#5aa9e6',
    rektLong: '#c2382f',
    rektShort: '#21924f',
    sessionMarker: '#4d5666',
    dayMarker: '#7c8798',
  },
};

/* Settings outside the colour group that belong to the look rather than to the data: the chart
   font, and the couple of density values that make a footprint read dense or airy. */
const CHART_SETTINGS = {
  Familiar: {
    'chart.font': 'Condensed',
    'chart.minClusterHeightForText': 6,
    'chart.clusterMaxFontSize': 10,
    'chart.candleBorderWidth': 1,
    'chart.candleBodyOpacity': 100,
    /* POC as a filled bar rather than an outlined box. A stroked rectangle round every cluster
       cell is the single loudest cheap tell on the pane; the reference fills it. */
    'va.pocFill': true,
    'va.pocBorder': false,
    /* The POC marker is the width of the bar's own cluster, not a band across it. */
    'va.pocBorderFullSpan': false,
    'va.outsideVaOpacity': 70,
    'appearance.minCellPx': 3,
  },
  'Own identity': {
    'chart.font': 'Monospace',
    'chart.minClusterHeightForText': 7,
    'chart.clusterMaxFontSize': 11,
    'chart.candleBorderWidth': 1,
    'chart.candleBodyOpacity': 75,
    'va.pocFill': false,
    'va.pocBorder': true,
    'va.pocBorderFullSpan': true,
    'va.outsideVaOpacity': 100,
    'appearance.minCellPx': 11,
  },
};

export function loadAppearance() {
  try {
    const v = localStorage.getItem(KEY);
    return THEMES.includes(v) ? v : 'Familiar';
  } catch {
    return 'Familiar';
  }
}

export function saveAppearance(name) {
  try {
    localStorage.setItem(KEY, name);
  } catch {
    /* private mode: the theme simply does not persist */
  }
}

/**
 * Apply a theme to both halves of the app.
 *
 * @param {string} name      one of THEMES
 * @param {object} settings  the settings tree, written in place
 * @param {object} [opts]    { force: overwrite hand-picked colours too }
 */
export function applyAppearance(name, settings, opts = {}) {
  const theme = THEMES.includes(name) ? name : 'Familiar';
  document.documentElement.dataset.appearance = theme === 'Familiar' ? 'familiar' : 'own';

  const other = theme === 'Familiar' ? 'Own identity' : 'Familiar';
  const palette = PALETTES[theme];
  const previous = PALETTES[other];

  /* "Hand-picked" means: not the shipped default, and not either theme's value. Comparing only
     against the other theme was wrong - a fresh install holds the DEFAULTS, which match neither
     theme's table exactly, so every colour looked hand-picked and the theme silently did nothing
     to the chart. The chart is most of the pixels, so it looked like the switch was broken. */
  const base = defaults();
  const isDefault = (g, k, value) => base?.[g]?.fields?.[k]?.value === value;

  if (settings?.colors?.fields) {
    for (const [key, value] of Object.entries(palette)) {
      const field = settings.colors.fields[key];
      if (!field) continue;
      const untouched = field.value === previous[key]
        || field.value === value
        || isDefault('colors', key, field.value);
      if (untouched || opts.force) field.value = value;
    }
  }

  for (const [path, value] of Object.entries(CHART_SETTINGS[theme])) {
    const [g, k] = path.split('.');
    const field = settings?.[g]?.fields?.[k];
    if (!field) continue;
    const untouched = field.value === CHART_SETTINGS[other][path]
      || field.value === value
      || isDefault(g, k, field.value);
    if (untouched || opts.force) field.value = value;
  }

  saveAppearance(theme);
  return theme;
}
