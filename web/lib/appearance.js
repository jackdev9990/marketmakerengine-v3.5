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
import { PHONE } from './device.js';

/* The reference tool ships a themes panel over the FlatLaf/IntelliJ packs - Nord, Dracula,
 * Gruvbox, Solarized, One Dark, Monokai, Material and friends. Those are open, widely published
 * palettes, not anyone's trade dress, so the same list can live here honestly.
 *
 * A theme sets the CHROME. Market colours - buy, sell, POC, VWAP - are deliberately NOT themed
 * away: a trader's eye is trained on those and having "Dracula" repaint what buy means would be
 * actively dangerous. Only the ground, panels, lines and ink move. That is also how the reference
 * behaves: its theme list changes the application, and "Override Theme Colors" is a separate
 * switch for the chart's own palette.
 */
export const THEMES = ['TradingView', 'TradingView Light', 'Familiar', 'Terminal', 'Own identity', 'Win32'];

const KEY = 'orderflow.appearance.v1';

/* Chart colours per theme, keyed by field name in the settings tree's `colors` group.
 *
 * The candles stay green and red in BOTH themes, and that is not an oversight: the reference
 * draws green/red candles over a blue/red cluster ladder, so the candle answers "which way did
 * this bar close" while the ladder answers "who was crossing the spread". Making both blue/red
 * would collapse two questions into one colour. */
const PALETTES = {
  /* TRADINGVIEW. The default, and until now the one theme with no table behind it - the picker
     offered it, the settings file shipped it, and applyAppearance silently coerced it to Win32
     because THEMES did not list it. The result was the pair this file's own comment calls a lamp
     in a dark room: TradingView's blue-black chrome wrapped around Win32's white chart with its
     cream-and-amber ladder. Nobody chose that; it was a gap.

     Their grammar, our values. The owner has since called the ground: NEUTRAL black, no blue
     tint ("black or mac grey black mix") - so the blue-black is gone and the values below are
     the same neutral family the rest of the software wears. A grid that is barely a shade off
     it, and - the part that carries the look - the ladder is a WASH. Colour is
     spent on the candle body, the POC and the imbalance marks, and nowhere else. */
  TradingView: {
    background: '#141414',
    grid: '#1e1e1e',
    /* THE SOFT PAIR (21z.49) - the 21u solid green/red one step lighter and a third less
       saturated, the owner's "lighter kind of colour... more bland... all, all colours". One hue
       pair on the whole pane: candle, volume, ladder wash and imbalance all agree, which is most
       of what makes a chart read as calm. POC stays the reference's yellow. Familiar and Own
       identity still wear the 21u values on purpose: a stored install holding #22c55e/#ef4444
       matches THEIR tables, so the untouched rule below rewrites it to this pair at the next
       boot instead of mistaking it for a hand-picked colour. */
    buy: '#4fc08d',
    sell: '#e2857f',
    candleUp: '#4fc08d',
    candleDown: '#e2857f',
    volUp: '#4fc08d',
    volDown: '#e2857f',
    poc: '#fff978',
    pocFill: '#fff978',
    imbBuy: '#4fc08d',
    imbSell: '#e2857f',
    vwap: '#9db1f0',
    cvd: '#e8c76f',
    oi: '#8aa9ef',
    oiUp: '#7ba3e0',
    oiDown: '#e2857f',
    rektLong: '#e2857f',
    rektShort: '#4fc08d',
    sessionMarker: '#242424',
    dayMarker: '#4a4a4a',
  },
  /* The same application with the lights on. Half the people who know this look know it light,
     and pairing their light chrome with a dark chart would reproduce the mismatch in reverse.
     The candle and imbalance colours do NOT move between the two: a trader's eye is trained on
     those, and having the light switch change what buy looks like is the one thing a theme must
     never do. */
  'TradingView Light': {
    background: '#ffffff',
    grid: '#e6e9ef',
    /* The candle and imbalance colours do NOT move between the two TV themes: a trader's eye is
       trained on those, and having the light switch change what buy looks like is the one thing
       a theme must never do. Both wear the 21z.49 soft pair, so the flip changes nothing but the
       lights. */
    buy: '#4fc08d',
    sell: '#e2857f',
    candleUp: '#4fc08d',
    candleDown: '#e2857f',
    volUp: '#4fc08d',
    volDown: '#e2857f',
    poc: '#a17b12',
    pocFill: '#ffe9a8',
    imbBuy: '#4fc08d',
    imbSell: '#e2857f',
    vwap: '#2962ff',
    cvd: '#a17b12',
    oi: '#2962ff',
    rektLong: '#e2857f',
    rektShort: '#4fc08d',
    sessionMarker: '#e6e9ef',
    dayMarker: '#a3a9b8',
  },
  /* MEASURED from the owner's running 3.7.0, not remembered: the whole chart canvas was sampled
     and the histogram counted. Ground #1c1c1c-#222222, candles #22c55e / #ef4444, POC #fff978,
     and - the part that makes it look expensive - the ladder cells are NEAR-WHITE tints of red
     and green (#e5c9c9, #d3e9db, #ece4e4), not saturated fills.
     
     That is the whole trick. Saturation is spent on two things only: the candle body and the POC.
     Everything else is a pale wash, so the eye reads structure first and colour second. Painting
     every level in full-strength green and red is what makes a footprint look cheap - it is the
     same mistake as a chart where every series is a primary. */
  Familiar: {
    /* THE CANVAS IS BLACK (owner's live Exocharts 3.7.0, pixel-sampled 2026-10-02: plot #010101,
       every chrome band one flat #1e1e1e, hairlines #292929). The terminal look IS this
       contrast - a chrome-gray frame around a black instrument - and the old #1f1f1f canvas put
       the plot and the frame in the same gray, which read as a web page, not a terminal. */
    background: '#010101',
    grid: '#161616',
    buy: '#22c55e',
    sell: '#ef4444',
    /* the candle: saturated, and the only strong colour on the pane. The DOWN BODY is Exo's own
       deep red (#C30F0A, histogrammed off the owner's live 3.7.0 - his bands are our exact
       #22c55e/#ef4444 pair, but the candle body runs a step deeper than the band), which is what
       gives his bars their weight. Up body stays the band green. */
    candleUp: '#22c55e',
    candleDown: '#c30f0a',
    /* Volume and liquidations run the DEEP family like the reference: volume up sampled
       #109904 straight off his chart, and the liquidation circles fill #109904 with a #1ee82a
       rim. VWAP is his gold #fbc200, not our softer #e7c74a. */
    volUp: '#109904',
    volDown: '#c30f0a',
    poc: '#fff978',
    pocFill: '#fff978',
    imbBuy: '#22c55e',
    imbSell: '#ef4444',
    vwap: '#fbc200',
    cvd: '#e7c74a',
    oi: '#4a7fd4',
    rektLong: '#ef4444',
    rektShort: '#109904',
    /* The UTC-day separator: his dashes read #838586 on the black. */
    sessionMarker: '#6e6f70',
    dayMarker: '#676767',
  },
  /* WIN32. Ported from the native terminal in the owner's own screenshot, not invented.
   *
   * The thing that makes that look work is a rule our dark themes do not have: the CELL HEAT IS
   * SIDE-BLIND. Every cluster cell runs the same pale-cream to amber ramp whatever the delta, and
   * the side is carried by a thin coloured tick on the cell's edge. So the field reads as ONE
   * quantity - how much traded here - and the eye is not asked to compare a green intensity
   * against a red one, which it cannot do. Colour returns for the candle and the imbalance marks.
   *
   * White ground, grey rules, black figures: a Win32 application, not a dark web page. */
  Win32: {
    background: '#ffffff',
    grid: '#dcdcdc',
    buy: '#1a7f37',
    sell: '#c0362c',
    candleUp: '#1a7f37',
    candleDown: '#c0362c',
    volUp: '#4a8f5f',
    volDown: '#c07a72',
    poc: '#7a6a00',
    pocFill: '#ffe27a',
    imbBuy: '#008000',
    imbSell: '#cc0000',
    vwap: '#1f4fa8',
    cvd: '#8a5a00',
    oi: '#1f6fb0',
    rektLong: '#c0362c',
    rektShort: '#1a7f37',
    sessionMarker: '#b0b0b0',
    dayMarker: '#707070',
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

/* COLOUR only. Not the font, not the densities, not the radii.
 *
 * These used to carry chart.font and four size/density values, so switching palette changed the
 * typeface and the geometry of the footprint with it. A theme that reshapes the interface is not
 * a theme. What is left is colour and the two opacity values that are colour by another name.
 *
 * `chart.clusterMode` used to be in here, and every theme set it to a footprint mode. That is not
 * a look, it is what KIND of chart you are looking at - so picking a colour scheme silently turned
 * plain candles into a delta ladder, and it overrode the setting default, which meant the default
 * chart could not be changed from the settings tree at all. A theme changes colours and type. It
 * does not decide what is plotted. */
const CHART_SETTINGS = {
  /* Airy rather than dense: their whole density argument is that a chart is easier to read when
     there is space around the marks. The ladder text needs a little more room than the Exo-style
     themes give it, and the cells need a floor of a few pixels or the wash turns into noise. */
  TradingView: {
    'chart.candleBodyOpacity': 100,
    /* POC exactly as the owner's install runs it: a 1px border across the full row, not a fill.
       And VA by dimming the outside, at the manual's default strength. */
    'va.pocFill': false,
    'va.pocBorder': true,
    'va.pocBorderFullSpan': true,
    'va.outsideVaOpacity': 60,
    /* THE RAMP STARTS AT THE GROUND.
     *
     * The reference's model - "the lower the volume, the more the cluster colour tends towards a
     * white" - is written for a WHITE chart, and it was shipped here as a literal near-white on a
     * blue-black one. That inverts the instrument: every traded level paints a pale slab, the
     * footprint becomes a bright block on a dark pane, and the value-area dim composites those
     * pale fills to opaque grey. Photographed beside any other footprint tool's dark theme it is
     * the one thing that does not match, and it is what "it looks nothing like the other venues"
     * was pointing at.
     *
     * On a dark ground the same RECIPE - start at the chart, climb toward the side colour - is
     * what every other tool draws, so the low end is derived rather than stated. The literal
     * value below is what a user gets back by turning the switch off. */
    'cluster.autoLowColor': true,
    'cluster.colorLow': '#eef0f4',
    /* THE SOFT PAIR (21z.49), SECOND TABLE. The palette pass regraded PALETTES but missed the
       CHART_SETTINGS ramp once before (21u regraded, 21v repainted) - applyAppearance writes THIS
       table over the settings tree at every boot, so both tables move together, always. The ramp
       climbs to the same soft pair the candles wear: #4fc08d / #e2857f. */
    'cluster.colorHighPos': '#4fc08d',
    'cluster.colorHighNeg': '#e2857f',
    /* A VISIBLE rim, not the background.
       Boxed Cluster is a cell with an outline - that outline is the whole mode, it is what makes
       a column of levels read as a ladder you can count. Set to the chart colour it drew nothing
       a dark theme could see, so the mode was a pixel-for-pixel copy of Delta Cluster and one of
       the eight menu entries did not exist. */
    'cluster.boxBorderColor': '#3a4256',
    'cluster.boxBorderOpacity': 70,
    /* Colour carries the weight, opacity does not: cells paint solid. */
    'cluster.fadeToOpacity': false,
  },
  'TradingView Light': {
    'chart.candleBodyOpacity': 100,
    'va.pocFill': false,
    'va.pocBorder': true,
    'va.pocBorderFullSpan': true,
    'va.outsideVaOpacity': 60,
    /* Same rule as Win32 learned the hard way: the palest cell has to be VISIBLE on the ground it
       sits on, or a quiet bar paints nothing and the data looks missing. On paper that is a stated
       near-white rather than a derived one - the derivation would give the same family, and this
       theme has a chosen tint. */
    'cluster.autoLowColor': false,
    'cluster.colorLow': '#e6eaf1',
    /* The soft pair, second table - see the dark theme's note above. */
    'cluster.colorHighPos': '#4fc08d',
    'cluster.colorHighNeg': '#e2857f',
    'cluster.boxBorderColor': '#c3c9d6',
    'cluster.boxBorderOpacity': 70,
    'cluster.fadeToOpacity': false,
  },
  Familiar: {
    'chart.candleBodyOpacity': 100,
    /* The owner's install, read from its own store: pocBorder true, width 1, full span - a
       hairline across the whole row, not a filled bar. */
    'va.pocFill': false,
    'va.pocBorder': true,
    'va.pocBorderFullSpan': true,
    'va.outsideVaOpacity': 60,
    /* The cluster ramp, stated. Win32's table paints a cream-to-amber ramp with black-on-cream
       text; a theme that says nothing about those keys leaves them as whatever the LAST theme set,
       which is how the Dark preset kept cream cells on a #1f1f1f ground - a light theme's clusters
       wearing a dark theme's chrome. These are the shipped dark values. */
    'cluster.autoLowColor': true,
    'cluster.colorLow': '#e8e8e8',
    'cluster.colorHighPos': '#22c55e',
    'cluster.colorHighNeg': '#ef4444',
    'cluster.boxBorderColor': '#4a4a4a',
    'cluster.boxBorderOpacity': 70,
    'cluster.fadeToOpacity': false,
    /* THE LEVEL FAMILIES, pixel-sampled off the owner's live Exocharts (2026-10-02, 21z.75):
       day levels print GREEN #69cf57 (dPOC, dVAL, dOpen, dLow lines all measured the same),
       previous day prints CYAN #09adc4 (pdHigh), week levels print BLUE #2563EB (wVAH). The
       tags are the #1e1e1e box with the level colour as its hairline and a #d3d3d3 ink - the
       bordered label the base already draws, coloured per level. */
    'mrkDay.color': '#69cf57',
    'mrkDay.openLine': '#69cf57', 'mrkDay.openLabel': '#69cf57',
    'mrkDay.highLine': '#69cf57', 'mrkDay.highLabel': '#69cf57',
    'mrkDay.lowLine': '#69cf57', 'mrkDay.lowLabel': '#69cf57',
    'mrkDay.pocLine': '#69cf57', 'mrkDay.pocLabel': '#69cf57',
    'mrkDay.vahLine': '#69cf57', 'mrkDay.vahLabel': '#69cf57',
    'mrkDay.valLine': '#69cf57', 'mrkDay.valLabel': '#69cf57',
    'mrkPrevDay.color': '#09adc4',
    'mrkPrevDay.openLine': '#09adc4', 'mrkPrevDay.openLabel': '#09adc4',
    'mrkPrevDay.highLine': '#09adc4', 'mrkPrevDay.highLabel': '#09adc4',
    'mrkPrevDay.lowLine': '#09adc4', 'mrkPrevDay.lowLabel': '#09adc4',
    'mrkPrevDay.pocLine': '#09adc4', 'mrkPrevDay.pocLabel': '#09adc4',
    'mrkPrevDay.vahLine': '#09adc4', 'mrkPrevDay.vahLabel': '#09adc4',
    'mrkPrevDay.valLine': '#09adc4', 'mrkPrevDay.valLabel': '#09adc4',
    'mrkWeek.color': '#2563eb',
    'mrkWeek.highLine': '#2563eb', 'mrkWeek.highLabel': '#2563eb',
    'mrkWeek.lowLine': '#2563eb', 'mrkWeek.lowLabel': '#2563eb',
    'mrkWeek.vahLine': '#2563eb', 'mrkWeek.vahLabel': '#2563eb',
    'mrkWeek.valLine': '#2563eb', 'mrkWeek.valLabel': '#2563eb',
  },
  /* TERMINAL carries the same Exo level families (the LAYOUT he knows) over the raw-primary
     ground - TC2000 has no level-marker feature of its own to copy. */
  Terminal: {
    'chart.candleBodyOpacity': 100,
    'va.pocFill': false,
    'va.pocBorder': true,
    'va.pocBorderFullSpan': true,
    'va.outsideVaOpacity': 60,
    'cluster.autoLowColor': true,
    'cluster.colorLow': '#c8c8c8',
    'cluster.colorHighPos': '#00ff00',
    'cluster.colorHighNeg': '#ff0000',
    'cluster.boxBorderColor': '#404040',
    'cluster.boxBorderOpacity': 70,
    'cluster.fadeToOpacity': false,
    'mrkDay.color': '#69cf57',
    'mrkDay.openLine': '#69cf57', 'mrkDay.openLabel': '#69cf57',
    'mrkDay.highLine': '#69cf57', 'mrkDay.highLabel': '#69cf57',
    'mrkDay.lowLine': '#69cf57', 'mrkDay.lowLabel': '#69cf57',
    'mrkDay.pocLine': '#69cf57', 'mrkDay.pocLabel': '#69cf57',
    'mrkDay.vahLine': '#69cf57', 'mrkDay.vahLabel': '#69cf57',
    'mrkDay.valLine': '#69cf57', 'mrkDay.valLabel': '#69cf57',
    'mrkPrevDay.color': '#09adc4',
    'mrkPrevDay.openLine': '#09adc4', 'mrkPrevDay.openLabel': '#09adc4',
    'mrkPrevDay.highLine': '#09adc4', 'mrkPrevDay.highLabel': '#09adc4',
    'mrkPrevDay.lowLine': '#09adc4', 'mrkPrevDay.lowLabel': '#09adc4',
    'mrkPrevDay.pocLine': '#09adc4', 'mrkPrevDay.pocLabel': '#09adc4',
    'mrkPrevDay.vahLine': '#09adc4', 'mrkPrevDay.vahLabel': '#09adc4',
    'mrkPrevDay.valLine': '#09adc4', 'mrkPrevDay.valLabel': '#09adc4',
    'mrkWeek.color': '#2563eb',
    'mrkWeek.highLine': '#2563eb', 'mrkWeek.highLabel': '#2563eb',
    'mrkWeek.lowLine': '#2563eb', 'mrkWeek.lowLabel': '#2563eb',
    'mrkWeek.vahLine': '#2563eb', 'mrkWeek.vahLabel': '#2563eb',
    'mrkWeek.valLine': '#2563eb', 'mrkWeek.valLabel': '#2563eb',
  },
  /* TERMINAL. The TC2000 console grammar, pixel-sampled off the owner's screenshot (2026-10-02):
     pure #000 ground everywhere, RAW primaries on data - #00ff00 green, #ff0000 red, the literal
     console palette - a #2d2d2d grid, #404040 hairlines, and nothing soft anywhere. The level
     families stay the Exo ones (green day, cyan prev-day, blue week) because the LAYOUT he knows
     is Exocharts; only the cosmetics wear TC2000. POC and VWAP take the tan #edbf62 his OHLC
     readout carries; CVD the light blue #62bfed. */
  Terminal: {
    background: '#000000',
    grid: '#2d2d2d',
    buy: '#00ff00',
    sell: '#ff0000',
    candleUp: '#00ff00',
    candleDown: '#ff0000',
    volUp: '#00ff00',
    volDown: '#ff0000',
    poc: '#edbf62',
    pocFill: '#edbf62',
    imbBuy: '#00ff00',
    imbSell: '#ff0000',
    vwap: '#edbf62',
    cvd: '#62bfed',
    oi: '#4682b4',
    oiUp: '#62bfed',
    oiDown: '#ff0000',
    rektLong: '#ff0000',
    rektShort: '#00ff00',
    sessionMarker: '#404040',
    dayMarker: '#555555',
  },
  /* The cluster ramp goes cream -> amber for BOTH sides, which is what makes the native look */
  Win32: {
    'chart.candleBodyOpacity': 100,
    /* The ramp's low end has to be VISIBLE on the ground it sits on. #fffdf0 on white is white:
       a quiet bar painted no cells at all, so on a busy day most of the chart was empty and the
       data looked missing. The reference terminal's palest cell is a cream you can plainly see. */
    /* Stated, not derived: this theme's ramp is a cream-to-amber table of its own and the whole
       look depends on that particular cream. */
    'cluster.autoLowColor': false,
    'cluster.colorLow': '#fff4c2',
    'cluster.colorHighPos': '#f08c00',
    'cluster.colorHighNeg': '#f08c00',
    'cluster.boxBorderColor': '#b09a63',
    /* And every cell keeps a visible outline, so even the palest one still reads as a cell rather
       than as a gap. That is the whole point of a boxed ladder: you count rows. */
    'cluster.boxBorderOpacity': 55,
    'va.pocFill': true,
    'va.pocBorder': false,
    'va.pocBorderFullSpan': false,
    'va.outsideVaOpacity': 75,
    'cluster.fadeToOpacity': false,
  },

  'Own identity': {
    'chart.candleBodyOpacity': 100,
    'va.pocFill': false,
    'va.pocBorder': true,
    'va.pocBorderFullSpan': true,
    'va.outsideVaOpacity': 75,
    'cluster.autoLowColor': true,
    'cluster.colorLow': '#e8e8e8',
    'cluster.colorHighPos': '#22c55e',
    'cluster.colorHighNeg': '#ef4444',
    'cluster.boxBorderColor': '#3a3a42',
    'cluster.boxBorderOpacity': 70,
    'cluster.fadeToOpacity': false,
  },
};

/* Which stylesheet a theme wears. Both TradingView palettes wear theme-tv.css - it is one look
 * with the lights flipped, and the shape of the chrome does not change with the colours. */
const APPEARANCE_ATTR = {
  TradingView: 'tv',
  'TradingView Light': 'tv',
  Familiar: 'familiar',
  Terminal: 'terminal',
  'Own identity': 'own',
  Win32: 'own',
};

/**
 * THE DEFAULTS AS THIS APPEARANCE SHIPS THEM.
 *
 * A theme WRITES its palette into the settings tree - that is how the chart changes colour - so
 * on any install not sitting on the base tree, every chart colour differs from defaults() without
 * anybody having touched one. Anything asking "what has been changed here" therefore has to ask
 * against the themed baseline, or it answers with ten colours the reader has never seen a control
 * for. See the Changed view in settings-dialog.js.
 *
 * @param {object} base  a fresh defaults() tree, mutated in place and returned
 * @param {string} [name]  the appearance to bake in; the saved one by default
 */
export function withAppearanceDefaults(base, name) {
  const theme = THEMES.includes(name) ? name : loadAppearance();
  /* BOTH tables, because applyAppearance writes both: the chart palette into colors.*, and
     CHART_SETTINGS into whatever group each path names - the cluster colours among them. Baking
     one and not the other leaves the second half of the noise in place. */
  const palette = PALETTES[theme];
  if (palette && base?.colors?.fields) {
    for (const [key, value] of Object.entries(palette)) {
      const field = base.colors.fields[key];
      if (field) field.value = value;
    }
  }
  for (const [path, value] of Object.entries(CHART_SETTINGS[theme] || {})) {
    const [g, k] = path.split('.');
    const field = base?.[g]?.fields?.[k];
    if (field) field.value = value;
  }
  return base;
}

export function loadAppearance() {
  /* THE DIRECTION (owner, 2026-10-02): the terminal look leads - "more in the looks of exo
     charts ... more like an instrumental tool and not clean like mmt". A fresh install lands in
     the reference grammar and decides from there; existing installs move once, in app.js's
     familiarDefault migration, by the same both-halves rule the TradingView rounds used. */
  try {
    const v = localStorage.getItem(KEY);
    return THEMES.includes(v) ? v : (PHONE ? 'TradingView' : 'Familiar');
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
  const theme = THEMES.includes(name) ? name : 'TradingView';
  const attr = APPEARANCE_ATTR[theme] ?? 'own';
  document.documentElement.dataset.appearance = attr;
  try {
    localStorage.setItem(BOOT_ATTR_KEY, attr);
  } catch { /* private mode */ }

  const palette = PALETTES[theme];
  /* Every OTHER theme's value counts as "not hand-picked". With two themes this was one lookup;
     with three, comparing against a single other theme would leave the third theme's colours
     looking hand-picked and the switch would silently do nothing to the chart - which is the
     exact bug this test was written for the first time. */
  const others = THEMES.filter((t) => t !== theme).map((t) => PALETTES[t]).filter(Boolean);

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
      const untouched = others.some((p) => field.value === p[key])
        || field.value === value
        || isDefault('colors', key, field.value);
      if (untouched || opts.force) field.value = value;
    }
  }

  for (const [path, value] of Object.entries(CHART_SETTINGS[theme])) {
    const [g, k] = path.split('.');
    const field = settings?.[g]?.fields?.[k];
    if (!field) continue;
    const untouched = THEMES.some((t) => t !== theme && CHART_SETTINGS[t]?.[path] === field.value)
      || field.value === value
      || isDefault(g, k, field.value);
    if (untouched || opts.force) field.value = value;
  }

  saveAppearance(theme);
  return theme;
}

/* ------------------------------------------------------------------ themes */

/**
 * Chrome palettes, published values from each project. Six tokens is all a theme needs here:
 * everything else in the stylesheet derives from them.
 *
 * bg / panel / line / ink / inkDim / sel
 */
export const CHROME_THEMES = {
  /* Plain dark and plain light, first in the list and the default.
   *
   * DARK IS THE SOFTWARE'S OWN BLACK NOW (owner's colour run: one black for frame, software and
   * website). It used to be a neutral #0d0d0f - "no hue in the ground" - while the chart canvas
   * itself is PALETTE.bg #131722, so the furniture and the chart wore two different blacks and
   * the seam between them was the first thing the eye caught. The default chrome now reads the
   * canvas palette verbatim - bg / panel / line / ink / dim / sel - so a theme change can never
   * split them again. Light stays neutral: a white that is actually white. */
  Dark:                ['#141414', '#1d1d1d', '#2a2a2a', '#d4d4d4', '#989898', '#2a2a2a'],
  Light:               ['#ffffff', '#f7f8fa', '#e3e5ea', '#131316', '#5f6470', '#eceef2'],
  /* The TradingView grammar: a blue-black ground rather than a neutral one, panels a step lighter
   * than the chart, borders that are barely there, and text that is off-white rather than white.
   * Our values, their vocabulary - the same line theme-familiar.css draws for Exocharts. */
  'TradingView Dark':  ['#131722', '#1b1f2b', '#2b3040', '#d3d6de', '#8b90a0', '#2a2f3d'],
  'TradingView Light': ['#ffffff', '#f6f7f9', '#dfe2e8', '#131722', '#5d6570', '#e8eaf0'],
  /* THE OWNER'S EXOCHARTS, PIXEL-SAMPLED off his live 3.7.0 (2026-10-02): menubar, tab strip,
     toolbar and rail are ONE flat #1e1e1e - not a ramp of grays - the hairlines between bands are
     #292929, and the only lift is the hover fill (~#404040). One chrome gray around a black
     instrument is the whole terminal trick. */
  /* TC2000 RE-SAMPLED (owner, 2026-10-03, pixel rows off his photo): white caption
     strip, then EVERY band below it pure #000000 with ~#6a6a6a separators - the owner
     called our grey twice. The Exo measurement above stays for the record; the values
     below are the TC2000 frame: black bands, #404040 hairlines, hover and data untouched. */
  'Exo Dark':          ['#000000', '#000000', '#404040', '#dfdfe0', '#a9a9aa', '#363636'],
  'Exo Darker':        ['#141516', '#1b1c1d', '#2a2b2c', '#dfdfe0', '#9a9a9b', '#242526'],
  'Exo Light':         ['#f2f2f2', '#e8e8e8', '#d0d0d0', '#1f1f1f', '#5a5a5a', '#dcdcdc'],
  /* THE TC2000 CONSOLE (owner's screenshot, 2026-10-02): pure black frames, #1e1e1e header
     bands, #404040 hairlines, and the selection is the one Windows blue the reference spends -
     SteelBlue #4682b4, here as a quiet #0a5fb4 plate. */
  'Terminal Black':    ['#000000', '#1e1e1e', '#404040', '#e8e8e8', '#9a9a9a', '#0a5fb4'],
  Darcula:             ['#2b2b2b', '#3c3f41', '#4e5254', '#bbbbbb', '#808080', '#4b6eaf'],
  Dracula:             ['#282a36', '#343746', '#44475a', '#f8f8f2', '#a1a3ad', '#44475a'],
  Nord:                ['#2e3440', '#3b4252', '#434c5e', '#eceff4', '#a6adbb', '#434c5e'],
  'One Dark':          ['#282c34', '#31353f', '#3e4451', '#abb2bf', '#7f848e', '#3e4451'],
  'Gruvbox Dark Hard': ['#1d2021', '#282828', '#3c3836', '#ebdbb2', '#a89984', '#3c3836'],
  'Solarized Dark':    ['#002b36', '#073642', '#0e4b56', '#93a1a1', '#657b83', '#073642'],
  'Solarized Light':   ['#fdf6e3', '#eee8d5', '#ddd6c1', '#073642', '#657b83', '#eee8d5'],
  'Monokai Pro':       ['#2d2a2e', '#353236', '#403e41', '#fcfcfa', '#939293', '#403e41'],
  'Material Oceanic':  ['#263238', '#2e3c43', '#37474f', '#eeffff', '#8f9ba1', '#37474f'],
  'Material Palenight':['#292d3e', '#323647', '#3a3f58', '#a6accd', '#7e829f', '#3a3f58'],
  Moonlight:           ['#212337', '#252942', '#2f334d', '#c8d3f5', '#828bb8', '#2f334d'],
  'Atom One Light':    ['#fafafa', '#f0f0f0', '#dcdcdc', '#383a42', '#696c77', '#e5e5e6'],
  'GitHub Dark':       ['#0d1117', '#161b22', '#30363d', '#c9d1d9', '#8b949e', '#21262d'],
  Cobalt2:             ['#193549', '#1f4662', '#28536b', '#e1efff', '#8fa3b5', '#28536b'],
  Spacegray:           ['#20242b', '#272b33', '#333842', '#c5c8c6', '#8c8f93', '#333842'],
  'High Contrast':     ['#000000', '#0a0a0a', '#4a4a4a', '#ffffff', '#c0c0c0', '#1a1a1a'],
  /* Win32 proper. Segoe UI on #f0f0f0 with #0078d7 selection is the Windows 10 control palette;
     the Classic entry is the #d4d0c8 of Win2000-era common controls. */
  Windows:             ['#f0f0f0', '#ffffff', '#a0a0a0', '#000000', '#4d4d4d', '#0078d7'],
  /* Windows 10's own dark mode palette: #202020 ground, #2b2b2b surfaces, the same #0078d7
     accent. It exists so Light and Dark can be the SAME application - same Segoe UI, same sizes,
     same square corners - with only the colours flipped. Before it, the Dark preset had to borrow
     a non-native pack and the whole typography changed with the lights. */
  'Windows Dark':      ['#202020', '#2b2b2b', '#5a5a5a', '#ffffff', '#a6a6a6', '#0078d7'],
  'Windows Classic':   ['#d4d0c8', '#ffffff', '#808080', '#000000', '#404040', '#000080'],
};

/* Themes that are not just a palette but a SHAPE: square corners, system type, hard focus.
 * Colour alone does not make a control look native - the radius is what gives it away. */
/* Kept as a name for the three packs that used to reshape the interface; nothing reads it now.
   See applyChromeTheme: a theme changes colour and nothing else. */
const NATIVE_CHROME = new Set(['Windows', 'Windows Dark', 'Windows Classic']);

export const CHROME_THEME_NAMES = Object.keys(CHROME_THEMES);

/** Lighten or darken a hex by a fraction, so a theme needs six values instead of twelve. */
function shift(hex, amount) {
  const h = String(hex).replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const to = amount > 0 ? 255 : 0;
  const t = Math.abs(amount);
  const ch = (c) => Math.round(c + (to - c) * t);
  return `rgb(${ch((n >> 16) & 255)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`;
}

/* What the boot script replays.
 *
 * theme-boot.js runs in <head>, before anything else, and applies the theme before the first
 * paint. It carries no palette table of its own on purpose: it replays the properties that were
 * resolved HERE, at the moment they were applied. A second copy of the tables would drift the
 * first time a colour is touched, and the failure mode of that drift is the same dark flash this
 * exists to remove, in a different colour.
 */
const BOOT_VARS_KEY = 'orderflow.chromeVars';
const BOOT_ATTR_KEY = 'orderflow.appearance.attr';
const BOOT_NATIVE_KEY = 'orderflow.chromeNative';
const BOOT_LIGHT_KEY = 'orderflow.chromeLight';

function rememberForBoot(vars, native, light) {
  try {
    if (vars === null) localStorage.removeItem(BOOT_VARS_KEY);
    else localStorage.setItem(BOOT_VARS_KEY, JSON.stringify(vars));
    if (native) localStorage.setItem(BOOT_NATIVE_KEY, '1');
    else localStorage.removeItem(BOOT_NATIVE_KEY);
    /* Replayed before first paint with the rest, or a light theme paints one frame of dark
       buttons on a white toolbar. */
    if (light) localStorage.setItem(BOOT_LIGHT_KEY, '1');
    else localStorage.removeItem(BOOT_LIGHT_KEY);
  } catch { /* private mode: the theme simply does not survive a refresh without a flash */ }
}

/**
 * Apply a chrome theme by writing CSS custom properties directly. This deliberately does NOT
 * touch buy, sell, POC or VWAP: those are the ones the eye is trained on.
 */
export function applyChromeTheme(name) {
  const t = CHROME_THEMES[name];
  const root = document.documentElement;
  if (!t) {
    // back to whatever the stylesheet and the appearance say
    for (const k of ['--bg', '--panel', '--panel-2', '--panel-3', '--line', '--line-2', '--grid',
      '--ink', '--ink-dim', '--ink-faint', '--sel', '--hov', '--hov-press']) root.style.removeProperty(k);
    // and forget the recording, or the next refresh would restore what was just removed
    delete root.dataset.chromeLight;
    rememberForBoot(null, false, false);
    return;
  }
  /* The native chrome's geometry and fonts are part of `vars` below, so this only owns the flag
     and the teardown - the properties themselves are written once, from one place. */
  /* No theme sets chromeNative any more - see the note below. Any geometry a previous session
     recorded is cleared, so an old localStorage entry cannot keep a square-cornered Win32 shape
     alive after the behaviour was removed. */
  for (const k of ['--r', '--r-surface', '--ui', '--ui-display', '--mono', '--t-sm']) root.style.removeProperty(k);
  delete root.dataset.chromeNative;

  const [bg, panel, line, ink, inkDim, sel] = t;
  /* Is this a LIGHT ground? Measured off the colour rather than kept as a second list, because a
     list of "which themes are light" is a list that goes stale the first time one is added. The
     button face reads this: a raised control on white is lighter than its surround and leans on
     its contact shadow, and on black it is the other way round. */
  const lum = (() => {
    const h = bg.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  })();
  if (lum > 0.5) root.dataset.chromeLight = '1';
  else delete root.dataset.chromeLight;
  /* Built as a map first, applied second, recorded third - so what the boot script replays is
     exactly what was applied, by construction, rather than by two lists staying in step. */
  const vars = {
    '--bg': bg,
    '--panel': panel,
    '--panel-2': shift(panel, 0.05),
    '--panel-3': shift(panel, 0.11),
    '--line': line,
    '--line-2': shift(line, 0.14),
    '--grid': shift(bg, 0.05),
    '--ink': ink,
    '--ink-dim': inkDim,
    '--ink-faint': shift(inkDim, -0.25),
    '--sel': sel,
    /* THE HOVER FAMILY (owner, 2026-10-03): --sel was doing double duty as the hover
       ground, and on the black grounds the sixth table value reads as a bright block.
       Hover and press are their own tokens now - a fixed subtle lift off the THEME'S OWN
       ground (dark grounds lift, light grounds darken) - and the stylesheets' :root
       defaults carry the same values for the no-chrome-theme case. Selected plates keep
       --sel. --stripe and --menu-open stay stylesheet-side so appearance overrides win. */
    '--hov': lum > 0.5 ? shift(bg, -0.10) : shift(bg, 0.14),
    '--hov-press': lum > 0.5 ? shift(bg, -0.16) : shift(bg, 0.20),
  };
  /* A THEME CHANGES COLOUR. NOTHING ELSE.
   *
   * The three Windows packs used to reach in here and reset the radii to zero, swap the interface
   * face to Segoe UI and Consolas, and bump the small type a pixel - so picking a colour scheme
   * silently reshaped every control in the application. That is why the buttons and the type
   * "change so much" between themes: they were not themes, they were three different designs.
   *
   * Geometry and type belong to the interface, and to the two settings that own them: Interface
   * text size and Interface font. A palette does not get a vote.
   */
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  rememberForBoot(vars, false, lum > 0.5);
}

/* ------------------------------------------------------- interface type

 * The chrome's own size and face, which is a different question from the chart's figures.
 *
 * Written as custom properties rather than a class, for the same reason the chrome theme is: the
 * whole stylesheet already derives from --t-xs/--t-sm/--t-md and the control heights, so one
 * write reaches every control instead of ninety rules learning about a new modifier.
 */
/* Every rung of the scale, not the three that used to be named.
 *
 * This wrote --t-xs/--t-sm/--t-md only, so the four rungs the stylesheets added above and below
 * them stayed frozen at their default pixel values: on Larger, a dialog title stayed 14px while
 * the body text under it grew to 15 and overtook it. A scale that only moves its middle is not a
 * scale. The ratios between rungs are held here rather than derived, because the small end wants
 * whole pixels and a computed ramp lands on 10.5 and 12.25.
 */
const UI_SCALES = {
  Compact: { xxs: 8, xs: 9, sm: 10, md: 11, lg: 13, xl: 15, xxl: 20, xxxl: 24, ctl: 20, bar: 26, tabs: 22, status: 18 },
  Default: { xxs: 9, xs: 10, sm: 11, md: 12, lg: 14, xl: 17, xxl: 22, xxxl: 27, ctl: 22, bar: 30, tabs: 26, status: 20 },
  Large: { xxs: 10, xs: 11, sm: 12.5, md: 13.5, lg: 16, xl: 19, xxl: 25, xxxl: 31, ctl: 26, bar: 34, tabs: 29, status: 22 },
  Larger: { xxs: 11, xs: 12, sm: 14, md: 15, lg: 17, xl: 21, xxl: 28, xxxl: 34, ctl: 30, bar: 40, tabs: 34, status: 26 },
};

/* The faces on offer under Interface font. Plex is the product's own and the default; the rest
   are here because somebody may prefer them, not because anything is tuned for them. */
const UI_FONTS = {
  Plex: "'Plex Sans', 'Segoe UI Variable Text', 'Segoe UI', -apple-system, system-ui, sans-serif",
  Inter: "'Inter', 'Segoe UI', -apple-system, system-ui, Roboto, sans-serif",
  System: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  Condensed: "'Noto Sans Display Cond', 'Roboto Condensed', 'Arial Narrow', system-ui, sans-serif",
  Monospace: "'Plex Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
};

const UI_KEY = 'orderflow.uiVars';

/** Apply the interface scale and face, and remember them for the pre-paint boot script. */
export function applyUiType(scaleName, fontName) {
  const s = UI_SCALES[scaleName] || UI_SCALES.Default;
  const f = UI_FONTS[fontName] || UI_FONTS.Plex;
  const vars = {
    '--t-2xs': `${s.xxs}px`,
    '--t-xs': `${s.xs}px`,
    '--t-sm': `${s.sm}px`,
    '--t-md': `${s.md}px`,
    '--t-lg': `${s.lg}px`,
    '--t-xl': `${s.xl}px`,
    '--t-2xl': `${s.xxl}px`,
    '--t-3xl': `${s.xxxl}px`,
    '--h-ctl': `${s.ctl}px`,
    /* EACH BAND IS ITS OWN NUMBER.
     *
     * The strip and the status bar were derived from the toolbar - 66% of it and 55% of it - and a
     * ratio is the wrong relationship between them: a tab strip holds one row of names, a toolbar
     * holds controls with padding above and below them, and a status bar holds a line of text.
     * They are three different jobs, and the arithmetic tying them together is why lowering the
     * toolbar to a terminal's height would have dragged the other two below legibility with it.
     * Stated, one per band, per scale.
     *
     * These are written INLINE on the root element, so once this module has run the table is the
     * last word on every band in the window - it outranks the stylesheets and both appearance
     * sheets. What the sheets still own is the FIRST FRAME, before any of this has loaded, so the
     * tokens there and the Default row here have to agree or a fresh install resizes its own
     * chrome a beat after it appears. They are in style.css (--h-tabs/--h-bar/--h-status) and in
     * theme-tv.css beside them. */
    '--h-bar': `${s.bar}px`,
    '--h-tabs': `${s.tabs}px`,
    '--h-status': `${s.status}px`,
    '--ui': f,
    '--ui-display': f,
  };
  const root = document.documentElement;
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  try {
    localStorage.setItem(UI_KEY, JSON.stringify(vars));
  } catch { /* private mode: the choice lasts the session */ }
}
