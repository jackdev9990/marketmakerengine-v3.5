import { ZONES } from './timefmt.js';
import { DASH_NAMES } from './draw.js';
/* The settings tree.
 *
 * This is the single source of truth for the whole UI: the settings dialogs, the right-click
 * context menu and the toolbar are all GENERATED from it. That is deliberate - it is what makes
 * "every setting is clickable and does something" structurally true rather than a promise. A
 * control cannot exist here without a value behind it, and cannot be added to the UI without
 * appearing here first.
 *
 * Structure and option names follow Exocharts' documented model (reference/EXO-MANUAL.md).
 * Defaults marked OWNER were read 1:1 from the owner's install (reference/EXO-SETTINGS-ACTUAL.md).
 */

import { exoGroups } from './settings-exo.js';
import { GROUP_OPTIONS } from './dom-ranges.js';
import { BINS as BOOK_BINS } from './booklines.js';
import { SESSION_ZONES } from './session-time.js';

export const CLUSTER_MODES = [
  'Void',
  'Volume Profile',
  'Delta Profile',
  'Volume Cluster',
  'Delta Cluster',
  'Bid-Ask Profile',
  'Delta-Ladder Cluster',
  'Delta-Ladder Profile',
  'Boxed Cluster',
];

/* The reference renamed these at some point and the owner's stored workspace may hold either
 * spelling. Mapping on read costs nothing and avoids a settings reset over a hyphen. */
export const CLUSTER_MODE_ALIASES = {
  'Delta Ladder': 'Delta-Ladder Cluster',
  'Delta Ladder Profile': 'Delta-Ladder Profile',
};

export const CANDLE_MODES = [
  'None',
  'Color Candle',
  'Color Box',
  'Bordered Candle',
  'Flat Candle',
  'Mono Candle',
  'Mono Box',
  'OHCL',
  'OC',
  'HL',
  'Embed',
  'Exo Candle',
];

export const TEXT_MODES = ['None', 'Sync', 'Volume', 'Delta', 'Bid-Ask', 'Imbalance'];

/* The reference's own rungs, per unit: milliseconds and seconds folded from the raw-trade
   journal, 1/2/3/5/7/10/15/30/45/60/90 minutes, the hours, the day and the week rolled up from
   the 1-minute grid, and two CALENDAR buckets - the month and the session - which the server cuts
   by boundary rather than by duration. */
export const TIMEFRAMES = [
  /* Milliseconds and seconds both fold server-side from the raw-trade journal, so they reach only
     as far back as the recording. The fractional minutes are rounded to whole milliseconds at
     every consumer. Below a second the bucket is the millisecond itself. */
  { label: '100ms', minutes: 100 / 60_000 },
  { label: '250ms', minutes: 250 / 60_000 },
  { label: '500ms', minutes: 500 / 60_000 },
  { label: '1s', minutes: 1 / 60 },
  { label: '5s', minutes: 5 / 60 },
  { label: '15s', minutes: 15 / 60 },
  { label: '30s', minutes: 30 / 60 },
  { label: '1m', minutes: 1 },
  { label: '2m', minutes: 2 },
  { label: '3m', minutes: 3 },
  { label: '5m', minutes: 5 },
  { label: '7m', minutes: 7 },
  { label: '10m', minutes: 10 },
  { label: '15m', minutes: 15 },
  { label: '30m', minutes: 30 },
  { label: '45m', minutes: 45 },
  { label: '60m', minutes: 60 },
  { label: '90m', minutes: 90 },
  { label: '1h', minutes: 60 },
  { label: '2h', minutes: 120 },
  { label: '3h', minutes: 180 },
  { label: '4h', minutes: 240 },
  { label: '6h', minutes: 360 },
  { label: '8h', minutes: 480 },
  { label: '12h', minutes: 720 },
  { label: '1d', minutes: 1440 },
  { label: '1w', minutes: 10080 },
  /* Two buckets that are not durations. The minutes here are only what the CLIENT uses to size
     its window and space its bars; the server is told the span by name and cuts the real calendar
     month, or the real session boundary, itself. */
  { label: '1M', minutes: 43_200 },
  { label: '1sess', minutes: 1440 },
];

/** Buckets the server cuts by calendar rather than by duration. */
export const SPAN_OF_TF = { '1M': 'month', '1sess': 'session' };

/* Custom rungs added through the Select Period window's "+ Add...". Folded in HERE, before
   defaults() builds the timeframe pick's options - otherwise a saved "25m" fails the stored-value
   validation on the next load and the chart silently falls back to the default, which reads as
   the custom rung having never been saved. Guarded: this module also runs under Node for the
   audits, where there is no localStorage. */
try {
  if (typeof localStorage !== 'undefined') {
    const c = JSON.parse(localStorage.getItem('orderflow.period.custom.v1') || 'null');
    for (const [unit, mins] of [['ms', 1 / 60_000], ['s', 1 / 60], ['m', 1], ['h', 60]]) {
      for (const n of (c && c.period && c.period[unit]) || []) {
        const label = `${n}${unit}`;
        if (Number.isFinite(n) && n > 0 && !TIMEFRAMES.some((t) => t.label === label)) {
          TIMEFRAMES.push({ label, minutes: n * mins });
        }
      }
    }
  }
} catch { /* a malformed custom list must never take the settings tree down */ }

export const VWAP_ANCHORS = [
  'Session',
  'UTC+00',
  'Chart day',
  'Chart Week',
  'Chart Month',
  'Visible Range',
  'Full data',
];

/**
 * The session presets, as a zone and a local opening time each.
 *
 * This was a table of offsets in hours from UTC midnight, which is a value that is only correct
 * for half the year - and the numbers held were the summer ones, so every London, NASDAQ and CME
 * session would have opened an hour early from October to March. Aliased from the one module that
 * defines them rather than restated here: a second table is a second answer.
 *
 * Imported and re-exported rather than `export ... from`, which forwards the name without binding
 * it locally - and this file reads SESSIONS itself, nine hundred lines down.
 */
export const SESSIONS = SESSION_ZONES;

export const FPBS_ROW_TYPES = ['Volume', 'Delta', 'CVD', 'POC', 'High-Low', 'Time', 'Trades'];
/* Sources per row type. Only what this build can actually compute is live; the reference's other
   sources are named and dimmed in the window so nobody wonders where they went. */
export const FPBS_SOURCES = {
  Volume: [{ id: 'Candle volume' }],
  Delta: [
    { id: 'Candle delta' },
    { id: 'Max. delta' },
    { id: 'Min. delta' },
    { id: 'OI delta', off: 'needs open interest at bar granularity' },
    { id: 'NL delta new vs exit', off: 'needs net-longs at bar granularity' },
    { id: 'NS delta new vs exit', off: 'needs net-shorts at bar granularity' },
    { id: 'TSize 7 delta', off: 'needs per-trade size classes' },
  ],
  CVD: [{ id: 'Candle CVD' }],
  POC: [{ id: 'Candle POC' }],
  'High-Low': [{ id: 'Candle range' }],
  Time: [{ id: 'Bar open time' }],
  Trades: [{ id: 'Trade count' }],
};
export const FPBS_CVD_TYPES = ['Full data', 'Visible range', 'Session'];
/** One row slot, the reference's record, with its shipped defaults. */
export function fpbsRowDefaults(type = 'Volume', over = {}) {
  return {
    on: true,
    type,
    source: (FPBS_SOURCES[type] || [{ id: '' }])[0].id,
    /* VISIBLE RANGE, which is what the renderer's own comment has argued for all along while the
       default shipped the opposite.
       
       CVD is a running total from the start of the archive: on BTCUSD it sits around -27,300,000
       and moves by a few thousand a bar. Printed in a strip that wide, every one of two hundred
       and seventy cells reads "-27.30M" - the same six characters, bar after bar, while the number
       underneath is different every time, and the variation is five orders of magnitude below the
       digits being shown. The heat is just as dead: every value is within a hair of the maximum,
       so the whole row paints one flat band.
       
       Rebasing on the first bar in view prints the CHANGE since the left edge, which is the only
       part of a cumulative total a per-bar strip can carry. Session and Full data are still there
       for anyone who wants the absolute figure. */
    cvdType: 'Visible range',
    /* THE VOLUME ROW'S HIGH END (21z.49): the deep #3452d8 read as "too blue" at full heat -
       the owner's words, in the same breath as the short-numbers ask. One step lighter, same
       hue: #7d9bf0. The FPBS_VOL_HIGH fallback in panes.js moves with it. */
    bgUp: type === 'Volume' || type === 'Delta' ? '#3c4cd1' : '#22c55e',
    bgDown: type === 'Delta' ? '#fd8484' : '#ef4444',
    steps: 20,
    stopPct: 90,
    shadeClusters: false,
    showText: true,
    overrideTextColor: false,
    textColor: '#ffffff',
    shortNumbers: true,
    inverse: false,
    shadeText: false,
    pct: false,
    pocGrow: false,
    pocSteps: 8,
    filterOn: false,
    filterUsd: 0,
    filterBg: false,
    filterBorder: false,
    filterBorderW: 1,
    filterText: false,
    filterHideCells: false,
    filterHideText: false,
    ...over,
  };
}
export const FPBS_DEFAULT_ROWS = () => [
  fpbsRowDefaults('Volume'),
  fpbsRowDefaults('Delta'),
  fpbsRowDefaults('CVD'),
];

/** field kinds the dialog knows how to render */
const bool = (label, value, help) => ({ kind: 'bool', label, value, help });
/** A control that exists in Exocharts but cannot act on precomputed bars. Shown, explained, and
 *  disabled - which is more useful than hiding it or leaving it silently inert. */
/* `disabled` carries the REASON, not just `true`. The panel prints whatever string it finds there
   on the control itself and falls back to a flat "Not available yet" when it finds a boolean - so
   these four were the only blocked fields in the app that went dark without saying why. */
const blocked = (label, value, why) => ({ kind: 'bool', label, value, help: why, disabled: why });
const blockedNum = (label, value, why) => ({ kind: 'num', label, value, min: 0, help: why, disabled: why });
const num = (label, value, min, max, step, help) => ({ kind: 'num', label, value, min, max, step, help });
const pick = (label, value, options, help) => ({ kind: 'pick', label, value, options, help });
/* A line-style dropdown DRAWS its options rather than naming them. "ShortDash2" and "Wide gap" are
   two words that mean nothing until you see the stroke, and picking a pattern is a visual decision
   the whole way down - the reference draws its samples, and every drawing dialog here already does.
   The option list is the pattern table's own key order, so a pattern added there appears here. */
const dashPick = (label, value, help) => ({ kind: 'pick', label, value, options: DASH_NAMES, help, dash: true });
const color = (label, value, help) => ({ kind: 'color', label, value, help });

/* A control whose backend does not exist yet is shown, disabled, with the reason on it. Hiding it
 * would be tidier and less honest: the reference tool has the control, so its absence would read as
 * a missing feature rather than a known gap. */
const dis = (label, value, why) => ({ kind: 'bool', label, value, help: why, disabled: why });

/* A dropdown that is shown, and says why it cannot act. The reference has these controls and a
 * missing row reads as a missing feature rather than a stated boundary - but a control that
 * silently does nothing is worse than either. Same shape as `dis`, for a pick. */
const disPick = (label, value, options, why) =>
  ({ kind: 'pick', label, value, options, help: why, disabled: why });

export function defaults() {
  return {
    chart: {
      title: 'Chart settings',
      fields: {
        showMainChart: bool('Show main chart', true),
        /* THE PRODUCT IS ON WHEN IT OPENS.
         *
         * This shipped as Void, and Void draws no footprint at all - so liquiditycharts.xyz, a
         * site whose whole pitch is footprint clusters, opened on a plain candle chart with
         * "Void / None" in the legend. A visitor had to know the tool existed, find the cluster
         * button, and pick from eight names before seeing the thing they came for. That is most
         * of "the users are not familiar with it".
         *
         * It got there honestly: the default used to be the opposite extreme - clusters, the
         * volume profile, VWAP, REKT, the value area, POC, imbalance boxes, the statistics strip
         * and four indicator panes, all at once, which read as noise. The correction went to
         * zero. The middle is the right place: ONE footprint, nothing else layered over it.
         *
         * Delta Cluster with Delta text rather than the two-column Bid-Ask, because a single
         * figure per cell stays legible at the width the chart actually opens at - a pair needs
         * roughly twice the bar. Bid-Ask is one tap away on the toolbar for anyone who wants it,
         * and the chart says so when a mode does not fit. */
        clusterMode: pick('Cluster type', 'Delta Cluster', CLUSTER_MODES),
        candleMode: pick('Candle type', 'Color Candle', CANDLE_MODES),
        textMode: pick('Cluster text', 'Delta', TEXT_MODES),
        /* OFF by default, because the reference tool prints them.
         *
         * The argument for blanks is that a zero is the absence of a reading rather than a
         * reading - and it is wrong here for a specific reason: a footprint column is a GRID, and
         * a grid with cells missing reads as damage, not as emptiness. Measured against the
         * reference tool's own pixels, it prints "0 0.08" and "0.4 0" rather than leaving gaps.
         *
         * Kept as a setting, because on a very thin instrument the zeros genuinely do dominate -
         * but the default follows the tool people are coming from. */
        hideZeroCells: bool('Hide zero cluster values', false,
          'Leave a cell blank when nothing traded on that side, instead of printing 0'),
        tickSize: num('Tick size', 1, 0.0001, 100000, 0.0001, 'Row height in quote currency. The toolbar shows it as a multiple of the instrument tick: 1.00 on a 0.1 tick reads as Tick x 10.'),
        timeframe: pick('Timeframe', '15m', TIMEFRAMES.map((t) => t.label)),

        barType: pick('Bar type', 'Time',
          ['Time', 'Range', 'RangeY', 'Volume', 'Tick', 'Delta', 'Renko',
            'TrendReverse', 'PF', 'TickImbalance', 'Entropy'],
          'Non-time bars are merged from 1m bars, so each is at least the threshold rather than '
          + 'exactly it. Exact non-time bars need the raw tape at query time.'),
        barParam: num('Bar threshold (0 = auto)', 0, 0, 1e9, 1,
          'Price distance for Range and Renko, volume for Volume, trade count for Tick, delta '
          + 'size for Delta. Zero picks a value from the data.'),        /* PER CANDLE, not across the screen.
         *
         * This drives how long a profile mode's bar is drawn, and it shipped on Adaptive - one
         * scale for the last fifty candles. A single loud level anywhere in that window made
         * every other candle's profile a two-pixel stub beside a number with nothing under it,
         * which is what "the profiles look chopped and glitchy" was describing. Scaling each
         * candle against its own loudest level is what makes a profile fill the slot it is drawn
         * in, and it is the only setting at which the mode answers its own question. Adaptive is
         * still here for anyone comparing sizes between candles. */
        barWidthMode: pick('Bar width calculation', 'Current rotation',
          ['Adaptive', 'Current rotation', 'Fixed volume'],
          'How long a profile mode draws its bars. Current rotation scales each candle against '
          + 'its own busiest level, so every candle fills its slot; Adaptive scales them all '
          + 'against the candles around them, so length is comparable across the screen.'),
        barWidthSensitivity: num('Bar width sensitivity', 3, 1, 20, 1,
          'Higher = less sensitive: the same volume draws a shorter bar. Three is the natural '
          + 'length, where the busiest level fills the slot exactly.'),
        fastMode: bool('Fast mode', true, 'Drops cluster text when bars get dense'),
        fastModeRatio: num('Fast mode ratio', 12, 2, 200, 1,
          'Bar width in pixels below which cluster text is dropped. Fast mode exists to stop text '
          + 'turning into soup on hair-thin bars; at 40 it was hiding the numbers across most of '
          + 'the range a footprint is actually read at.'),
        minClusterPx: num('Minimum cluster height to draw', 1.5, 0.5, 20, 0.5,
          'The shortest a drawn cluster row may be. Below it the chart merges price rows to keep '
          + 'the footprint on screen, and falls back to plain candles only when merging cannot '
          + 'reach it either.'),
        /* The answer to "I have to zoom in a lot to see the cluster". A tick row is a fixed
           number of DOLLARS, so its height in pixels is set by the zoom - and on a zoomed-out
           one-minute chart it is a fraction of a pixel, which used to mean no footprint at all.
           Merging draws K ticks as one row instead, which is what the tick multiplier does by
           hand. Off restores the old behaviour exactly: rows stay one tick and the ladder
           disappears below the floor above. */
        /* OFF, on his verdict and on the reference tools' behaviour both.
           
           His: "the ticks become bigger when I zoom out, in a weird way. It's, like, too big.
           Looks glitching." The reference tools: Exocharts' own Font/Candle page documents a
           MINIMUM CLUSTER HEIGHT TO SHOW TEXT and an auto-font size - the text hides and the rows
           stay one tick. Sierra Chart's answer is a manual "Volume at Price Multiplier" and, when
           the numbers still do not fit, "increase the horizontal bar spacing". Neither re-lattices
           the ladder as you zoom, and a row whose price band changes while you move is a row you
           cannot read a level off.
           
           So the default is what every desk tool does: one tick per row, text hides first, cells
           second, candles never. The switch stays for the reach. */
        clusterAutoMerge: bool('Merge rows when zoomed out', false,
          'Draws several ticks as one cluster row when a single tick is too short to see, so the '
          + 'footprint stays on screen as you zoom out instead of falling back to candles. Cell '
          + 'numbers are never merged - a printed figure is always one tick.'),
        clusterMergePx: num('Merge rows to at least (px)', 4, 2, 20, 0.5,
          'The height a merged cluster row aims for. Rows merge in round steps - two, four, five, '
          + 'ten ticks - so the bands stay numbers you can hold in your head, and the status bar '
          + 'states how many ticks a row is.'),
        showZeroClusters: bool('Show zero clusters', false),
        shortNumbers: bool('Short numbers', true, '1.2k instead of 1,234'),
        /* SHOWN AS IT ACTUALLY IS, and disabled, because it was a control that lied.
         *
         * The name is the reference's own - "scaled to the Lower bound of the chosen tick" - and
         * it describes where a price row sits. It was wired to `deltaShadeByDelta`, which changes
         * cluster SHADING, so ticking it changed something it does not name and changed nothing
         * it does. Worse, shading already has its own honest control in Cluster > Calculation
         * mode, so the wiring was redundant as well as wrong.
         *
         * Our grid is ALWAYS the lower bound: the accumulator buckets on
         * Math.floor(price / tick) * tick, in the live path and in every backfilled day on disk.
         * That is this setting ON, so ON is what it reads. A centred grid would be a different
         * bucketing of the whole archive, not a display toggle, which is why it is not a switch
         * anyone can flip by accident. */
        scaleClusterByLowerBound: dis('Scale clusters by lower bound', true,
          'Cluster rows are always scaled to the lower bound of the tick - the accumulator '
          + 'buckets on floor(price / tick), live and in every stored day. A centred grid would '
          + 're-bucket the whole archive rather than change the display, so it is not a toggle.'),
        directionCandleThick: bool('Direction candle thick', false),
        /* THREE, which is the reference tool's own `directionCandleWidth` on twenty-one of the
           owner's twenty-five tabs. Ours was a share of the bar - 18%, capped at 14 - so the mark
           grew with the zoom and covered the ladder it summarises. Zero restores that proportional
           rule for anyone who wants it. */
        directionCandleWidth: num('Candle width over clusters (px)', 3, 0, 24, 1,
          'How wide the candle is drawn when a footprint is under it. Constant, so it means the '
          + 'same thing at every zoom. Zero goes back to sizing it as a share of the bar.'),
        candleBorderWidth: num('Candle border width', 1, 1, 8, 1),
        /* Solid. A body at 75% over a dark ground is a washed candle, and it was the default: the
           chart opened looking faded and nothing said why. Every tool people know draws the body
           at full strength - transparency is for the layers BEHIND the price, not the price. */
        candleBodyOpacity: num('Candle body opacity', 100, 5, 100, 5),
        indicatorLabelFontSize: num('Indicator label font size', 11, 8, 20, 1),
        indicatorBorderWidth: num('Indicator border width', 1, 0, 6, 1),
        lastCandlePaddingRight: num('Last candle padding right (when locked)', 60, 0, 400, 10),
        yPaddingAutoScale: num('Chart Y padding when auto-scale', 4, 0, 30, 1),
        showToolsToolbar: bool('Show tools toolbar', true),
        font: pick('Chart font', 'System', ['Monospace', 'System', 'Condensed']),
        minClusterHeightForText: num('Min. cluster height to show text', 7, 3, 30, 1),
        clusterMaxFontSize: num('Cluster max font size', 11, 6, 40, 1),
        /* The other end of the same control, and the answer to "I want to still see the numbers
           when I am kinda zoomed out". The digits shrink with the bars down to this, and only
           below it do they hide - so this is literally how far out the footprint keeps its
           figures. Five is small and sharp on a 2x panel (ten device pixels); on a 1x monitor six
           is the honest floor, which is why it is a control and not a constant. */
        /* ON. It shipped off out of caution - a merged figure is a different aggregation from
           the one the tick control names, and a chart that silently re-aggregates is the bug
           behind every "your numbers don't match" report. But off meant the answer to "let me
           see the numbers from further away" was a switch nobody had turned on, which is not an
           answer. The danger was never the merge, it was the SILENCE: the toolbar carries the
           multiplier ("$10 x2") and the chart says how many ticks a row holds, for as long as a
           row holds more than one. Zoom back in and both disappear along with the merge. */
        clusterMergeText: bool('Merge numbers too when zoomed out', true,
          'Off, cluster numbers hide once rows are too short to print into. On, several ticks '
          + 'are drawn and summed into one row so the figures stay on screen further out - the '
          + 'same thing a coarser tick does, and the toolbar says which row height is in use.'),
        clusterMinFontSize: num('Cluster min font size', 5, 4, 10, 1,
          'How small cluster numbers may shrink before they hide instead. Lower keeps the '
          + 'figures on screen further out; raise it if they get too small to read.'),
        topInfoFontSize: num('Top info font size', 11, 9, 22, 1),
        showTopInfoOhlc: bool('Top info: OHLC', true),
        showTopInfoVolDelta: bool('Top info: Vol, Delta, Buys, Sells', true),
        /* ON, since the toolbar's mode buttons became icons: the info row is now the one place
           the current cluster and text types are stated in words - "CL: Delta Ladder Profile
           TXT: Bid-Ask", exactly the reference's own readout. */
        showTopInfoClusterType: bool('Top info: cluster type', true),
        showBottomInfo: bool('Bottom info bar', true),
        showWatermark: bool('Show chart watermark', true),
        watermarkShort: bool('Watermark: short form', true,
          'BTCUSD 15m rather than the venue and full instrument name'),
        watermarkSize: num('Watermark max. size', 50, 10, 200, 5),
        watermarkOpacity: num('Watermark opacity', 12, 1, 40, 1,
          'How strongly the symbol shows through the chart. Keep it low enough to read past: '
          + 'above about 15 it starts competing with the bars.'),
        showTimer: bool('Show countdown to bar close', true),
        pulseBeforeCloseSec: num('Pulse before close (s)', 0, 0, 60, 1),
      },
    },

    va: {
      title: 'VA / POC / Imbalance',
      fields: {
        /* ON, as the owner's install runs it: the value area IS how a footprint states where the
           business happened, and the ends of the candle outside it dim rather than colour. */
        showVa: bool('Show value area', true),
        vaPerc: num('VA %', 68, 1, 100, 1),
        vaLines: bool('Show VA lines', false),
        /* 60, not 100: at 100 the control is on and does nothing, and the whole point of the
           value area on a ladder is that the ends visibly recede. */
        outsideVaOpacity: num('Outside VA opacity', 60, 1, 100, 1),
        /* ON: the POC row's rectangle is the one landmark every footprint reader looks for. */
        showPoc: bool('Show POC', true),
        pocFill: bool('POC fill', false),
        pocBorder: bool('POC border', true),
        pocBorderWidth: num('POC border width', 1, 1, 5, 1),
        pocBorderFullSpan: bool('POC border full width', true),
        rawPoc: bool('Use raw POC', false),
        showNakedPoc: bool('Show naked POC lines', false),
        nakedPocLookBack: num('Naked POC look back', 10000, 100, 100000, 100),
        nakedPocLookForward: num('Naked POC look forward', 400, 10, 5000, 10),
        imbalancePerc: num('Imbalance %', 250, 100, 2000, 10),
        /* On, as the owner's install runs it: the manual's "bordered box in black with the
           imbalance in a green or red highlight". Without the box, an imbalance is just a
           brighter digit on a pale cell, which is not a mark anyone spots at speed. */
        showImbalanceBoxes: bool('Show imbalance boxes', true),
        imbalanceIgnoreZeros: bool('Imbalance ignore zeros', false),
        showStackedImbalances: bool('Show stacked imbalances', false),
        minStack: num('Stacked imbalance min count', 3, 2, 20, 1),
        minImbalanceVol: num('Stacked imbalance min volume', 1, 0, 1e9, 1),
        nakedPocOpacity: num('Naked POC opacity', 55, 5, 100, 5),
        nakedPocWidth: num('Naked POC width', 1, 1, 6, 1),
      },
    },

    fpbs: {
      title: 'FPBS (Footprint bar statistics)',
      fields: {
        show: bool('Show FPBS', false),
        /* The chip on the pane wears this, so the strip can be called what its owner calls it. */
        label: { kind: 'text', label: 'Pane label', value: 'FPBS' },
        rowHeight: num('Row height', 20, 8, 50, 1, 'Manual: min 8, max 50'),
        hideZeros: bool('Hide zeros', false),
        legendLeft: bool('Legend on the left', false),
        colorGradeSteps: num('Color grade steps', 20, 2, 100, 1),
        colorGradeStopPct: num('Color grade stop %', 90, 10, 100, 1),
        /* The strip is a list of ROW SLOTS, each a record of its own - type, source, colours,
           grading, text, filter - ordered by hand in its window, the reference's form. The old
           `rows` name list migrates into this once (see app.js). Kind 'json': the main browser
           never renders it; the FPBS window owns it. */
        rowSpec: { kind: 'json', label: 'Rows', value: FPBS_DEFAULT_ROWS() },
        minTextWidth: num('Min width to show text', 5, 1, 40, 1),
        minTextBarW: num('Min bar width to show text (px)', 14, 4, 80, 1),
        textAlign: pick('Text align', 'Center', ['Left', 'Center', 'Right']),
        showLabel: bool('Show indicator label', true),
        showLabelBg: bool('Show indicator label background', true),
        /* Global override - the reference's page: one switch that wins over every row. */
        overrideTextSize: bool('Override text size (all rows)', false),
        overrideTextSizePx: num('Text size (all rows)', 10, 7, 18, 1),
        overrideShowText: bool('Override Show Text (all rows)', false),
        overrideSteps: bool('Override Color grade steps (all rows)', false),
      },
    },

    dbars: {
      title: 'DBars (Delta bars)',
      fields: {
        show: bool('Show delta bars', false),
        mode: pick('Mode', 'CVD', ['CVD', 'Histogram']),
        cvdType: pick('CVD type', 'Visible range', ['Session', 'Visible range', 'Full data'],
          'Where the running sum starts: Session at each session boundary, Visible range at the ' +
          'left edge of the screen, Full data at the start of the local archive, so the same bar ' +
          'always shows the same number. The absolute level is an arbitrary anchor - only the ' +
          'differences mean anything.'),
        cvdFullHeight: bool('CVD full height', false),
        showCvdLine: bool('Show CVD line', true),
        cvdLineWidth: num('CVD line width', 2, 1, 10, 1),
        fillSides: bool('Fill sides', true),
        fillOpacity: num('Side fill opacity', 35, 1, 100, 1),
        showDeltaDivergence: bool('Show delta divergence', false),
        divType: pick('Divergence type', 'LH-CVD', ['D', 'LH-D', 'LH-CVD'],
          'D marks any bar whose direction and delta disagree. LH-D compares swing highs and '
          + 'lows against the delta at those swings; LH-CVD compares them against the cumulative '
          + 'delta line - the classic CVD divergence.'),
        divLoose: num('Loose (swing bars)', 3, 1, 10, 1,
          'Bars required on each side of a swing point. Larger reads only the slower, '
          + 'structural swings.'),
        divLookback: num('Lookback (bars)', 120, 20, 500, 10,
          'How far back the previous swing may sit. Older pairs are stale structure, not '
          + 'divergence.'),
        divOnMain: bool('Marks on main chart', false),
  /* OFF BY DEFAULT (owner, 2026-10-02: "remove the diagonal horizontal line that sometimes gets
     placed on the last candle for some reason"). That line is this feature: the delta-divergence
     swing pair, dashed, in the down-candle colour, landing on the newest bars exactly when a
     signal fires - which reads as a glitch if you never asked for it, and he never did (probe:
     the canvas confessed a 1px #e2857f stroke (1478,854.5)->(1475,841.5) four frames running).
     The setting stays for anyone who wants the marks back. */
        divLine: bool('Connect swings with a line', true),
        divNoRepaint: bool('Disable repaint', true,
          'Only swings whose confirming bars have all closed are read, so a mark that has '
          + 'printed never disappears.'),
        height: num('Indicator height', 120, 30, 300, 5),
      },
    },

    vol: {
      title: 'Volume',
      fields: {
        /* ON by default: a volume pane under the bars is what every chart this is measured
           against opens with, and the owner asked for it by name. */
        show: bool('Show volume', true),
        showLastValue: bool('Show last value', true),
        shortNumbers: bool('Short numbers', true),
        height: num('Pane height', 90, 40, 300, 10),
        /* THE PANE'S OWN COLOURS, and the owner's report that decided them: his volume pane drew
           black and white "when I didn't change the color in settings of it" - because the pane
           painted the buy/sell pair and never read the volume colours the settings tree already
           advertised. These are per-pane and win over the global Volume colours row, so a pane
           can be repainted without moving every other green/red on the chart. */
        upColor: color('Up colour', '#22c55e'),
        downColor: color('Down colour', '#ef4444'),
        /* Width as a share of the bar slot: 100 is the full comb the pane has always drawn;
           thinner reads calmer over a dense footprint and is the one "size" control height
           doesn't cover. */
        barWidth: num('Bar width', 100, 20, 100, 5),
      },
    },

    tc: {
      title: 'Trade Count',
      fields: {
        show: bool('Show trade count', false,
          'Number of trades per candle. The bar takes the candle colour; the count is not split '
          + 'by side.'),
        showLastValue: bool('Show last value', true),
        shortNumbers: bool('Short numbers', true),
        height: num('Pane height', 90, 40, 300, 10),
      },
    },

    trade: {
      title: 'Trading',
      fields: {
        accounts: bool('Trading accounts panel', true,
          'The account along the bottom of the window, the way a terminal shows it: exchange, '
          + 'account, symbol, status, type, price, size, size in dollars, the take profit and '
          + 'stop levels, and the time - with Positions and Orders as its two tabs. It reads the '
          + 'same account the ticket writes to, so it says the same thing whether you are '
          + 'practising or trading.'),
        live: bool('Allow live trading (real money)', false,
          'Off means this panel is a practice account and nothing else: the Testnet and Mainnet '
          + 'modes are not offered, no wallet is asked for, no key is stored and nothing can '
          + 'reach an exchange. Turn it on only when you have placed one small order yourself '
          + 'and watched it land where the panel said it would. Live order routing has never '
          + 'filled an order from this build.'),
        show: bool('Show the trade column', false,
          'Your own Hyperliquid account, docked to the right of the chart: the position, the '
          + 'resting orders and a ticket. Orders are signed on this device and go straight to '
          + 'Hyperliquid - this site never holds funds and cannot withdraw them. It opens on '
          + 'Testnet until you deliberately switch it, and the switch is in the panel header.'),
      },
    },

    domWin: {
      title: 'DOM & Tape',
      fields: {
        show: bool('Show DOM & Tape', false,
          'The resting order book and the tape. Live only, Bybit only - no venue publishes an '
          + 'order-book archive.'),
        dock: pick('Where it lives', 'Right panel', ['Right panel', 'Floating window'],
          'The panel docks to the right of the chart and its left edge drags to resize. The '
          + 'window floats over it. Same ladder either way.'),
        group: pick('Row size', 'Auto', GROUP_OPTIONS,
          'How much price one ladder row covers, as a multiple of the venue tick - the control '
          + 'every order book has, and the toolbar prints the price it works out to. Auto sizes '
          + 'a row off the spacing of the levels the venue is really publishing, so the ladder is '
          + 'a column of numbers rather than a column of gaps. Fit puts the whole published book '
          + 'in the column at once; Chart takes the chart tick, one ladder row per footprint '
          + 'row.'),
        traded: pick('Traded volume at price', 'Off', ['Off', 'Session', '5m', '1m'],
          'Volume that has actually traded at each price, drawn behind the price column. The book '
          + 'says who is willing; this says who did - a wall nobody has traded into is a very '
          + 'different object from one price has been sawing at. Session reads the day from the '
          + 'archive; the short spans are summed from the live tape, so they only reach back as '
          + 'far as this panel has been open. Bybit only: Hyperliquid publishes no side split.'),
        levels: bool('Session levels', true,
          "The day's high, low, point of control and VWAP, drawn across the ladder. Four prices a "
          + 'book cannot tell you and that change what every level on it means.'),
        hideBelow: num('Hide levels below (% of biggest)', 0, 0, 50, 1,
          'A book is mostly a lot or two parked for a second. This drops anything smaller than '
          + 'the given share of the largest level on screen, so what is left is the size worth '
          + 'looking at. Measured against what is on screen, so it needs no resetting when the '
          + 'reach changes.'),
        rowHeight: num('Row height', 18, 10, 40, 1,
          'Ctrl or shift with the wheel over the ladder changes this without opening anything.'),
        showTape: bool('Show tape column', true),
        cumulative: bool('Cumulative depth', false,
          'Each row also carries the total size between it and the spread - what a taker would '
          + 'have to eat through to reach that price.'),
        held: bool('Mark established size', false,
          'A hairline inside each bar at the smallest size that price has held for the last '
          + 'twenty seconds. Size at or below it has been continuously available and will still '
          + 'be there when you reach for it; size past it arrived inside the window and may not '
          + 'be real. Off by default: the marks are a reading for people who want them, and on a '
          + 'busy book they put a second grid of small lines inside the bars.'),
        combine: bool('Combine every exchange into one book', false,
          'Sums the order books of every venue that lists this coin into a single ladder, so a '
          + 'level shows what the whole market has resting there rather than what one exchange '
          + 'does. Sizes are normalised to the coin before they are added, because the venues do '
          + 'not quote in the same unit. The exchanges do not reach equally far - one covers a '
          + 'third of one per cent and another twenty-five - so the ladder marks where each '
          + "one's book ends: past that line you are looking at a single exchange, not a total."),
        sizeUnit: pick('Sizes counted in', 'Venue', ['Venue', 'Coin', 'USD'],
          "What a size on this ladder means. Venue uses the contract's own convention, which is "
          + 'not the same across markets: a Bybit inverse contract is quoted in USD - a size of '
          + '1410 on BTCUSD is $1,410, because a contract is a dollar - while a linear contract '
          + 'is quoted in the coin, so the identical depth reads as 0.014 on BTCUSDT. Pick Coin '
          + 'or USD to hold one unit across every instrument, and to match whatever another tool '
          + 'is showing beside this one.'),
        flash: bool('Flash on change', true,
          'A level brightens when size is added and washes out when size is pulled. On a book '
          + 'the change is the signal; the standing number is only where it got to.'),
        shortNumbers: bool('Short numbers', true),
        /* THE LADDER'S OWN PAIR (21y). The colour presets in the ladder's right-click menu used to
           write the SHARED market colours - so picking "Teal / red" for the book repainted the
           volume pane and every other reader of the chart palette with it. The pair lives here
           now, and only the ladder and its tape read it. Defaults are the chart's own pair, so a
           fresh install looks exactly as before. */
        bidColor: color('Bid colour', '#22c55e'),
        askColor: color('Ask colour', '#ef4444'),
        width: num('Panel width', 400, 200, 900, 10,
          'Docked panel only, and the drag handle on its left edge writes the same value.'),
      },
    },

    cs: {
      title: 'Candle statistics',
      fields: {
        show: bool('Show candle statistics', false,
          'Total volume and delta printed above each candle. Figures that no longer fit the bar '
          + 'spacing are skipped rather than clipped.'),
        showVolume: bool('Show volume', true),
        showDelta: bool('Show delta', true),
        shortNumbers: bool('Short numbers', true),
        fontSize: num('Font size', 10, 7, 16, 1),
      },
    },

    oi: {
      title: 'OI (Open interest)',
      fields: {
        show: bool('Show open interest', false),
        source: pick('Source', 'venue', ['venue', 'bybit', 'binance-cm', 'binance-um'],
          'Venue follows the chart: a Bybit chart shows Bybit open interest. Bybit publishes no ' +
          'bulk OI archive but its API pages backwards, so the history is walked rather than ' +
          'downloaded. Pick a specific source to compare one venue against another.'),
        /* ON by default, at his word: "you just add the numbers, it should be by default".
           The pane's whole job is the contract count, and a number nobody switched on is a number
           nobody reads. The label placer thins these out by measured width, so defaulting them on
           costs nothing at density. */
        textType: pick('Text', 'OI Close', ['None', 'OI Close', 'OI Delta', 'OI Delta %']),
        candles: bool('Draw as candles', true),
        histogram: bool('Histogram mode', false),
        /* Visible range by default. Scaled against the FULL archive the pane's span is fifty
           million contracts while a session moves one - every candle rendered as a one-pixel dash
           floating in empty space, which on a phone read as a broken pane. Full data remains a
           choice for reading the macro level; it is no longer the first impression. */
        // Full data, matching his install (OI_LineType, uniform across all 25 tabs). Open interest
        // is a running total, so a line rebased to whatever is on screen shows a shape that changes
        // as you pan. The full series is the honest one.
        lineType: pick('Line type', 'Full data', ['Full data', 'Session', 'Visible range']),
        shortNumbers: bool('Short numbers', true),
        showLastValue: bool('Show last value', true),
        fillSession: bool('Fill session histogram', true),
        fillOpacity: num('Fill session opacity', 13, 1, 100, 1),
        height: num('Indicator height', 110, 30, 300, 5),
        zigZag: bool('Zig-Zag', false),
        zigZagMinPct: num('ZigZag leg minimum %', 0.5, 0.01, 100, 0.01),
      },
    },

    /* NL and NS are TWO indicators, not one signed series with a sub-option.
     *
     * They read the price-and-open-interest cross, which has four states, and each side owns two
     * of them: price up with OI up is longs OPENING and price down with OI down is longs CLOSING,
     * so both belong to NL; price down with OI up is shorts opening and price up with OI down is
     * shorts closing, so both belong to NS. Collapsing that into one pane threw away half of it -
     * a bar of "long-side pressure" cannot tell you whether longs piled in or shorts gave up. */
    nl: {
      title: 'NL (Net longs)',
      fields: {
        /* The same three scope words the OI and CVD panes use, in the same order. A reader who
           learns them on one pane has learned them on all of them. */
        scope: pick('NL type', 'Visible range', ['Session', 'Visible range', 'Full data'],
          'What the cumulative line accumulates over. A running total means nothing without an '
          + 'origin, which is why this is the same choice CVD offers.'),
        histogram: bool('Histogram mode', true,
          'Per-bar flow as bars. Off draws the running total as a line instead.'),
        textType: pick('Text type', 'None',
          ['None', 'NL Close', 'NL Delta', 'NL Delta % from OI'],
          'Printed above the last bar. Delta % from OI states the flow as a share of open '
          + 'interest, which is what makes it comparable across instruments.'),
        fullHeight: bool('Full height', false,
          'Scale against the pane rather than half of it, when only one direction is in use.'),
        shortNumbers: bool('Short numbers', true),
        showLastValue: bool('Show last value', true),
        zeroLine: bool('Show zero line', true),
        openColor: color('Opening colour', '#35c46f',
          'New positions on this side.'),
        exitColor: color('Closing colour', '#989ba3',
          'Positions leaving on this side. Deliberately quiet: a wall of new shorts and a wall of '
          + 'shorts covering mean opposite things and must not look alike.'),
        zigZag: bool('Show ZigZag', false),
        zigZagMinPct: num('ZigZag leg minimum %', 0.05, 0.01, 100, 0.01),
        show: bool('Show NL', false,
          'Long-side open interest. Up is longs opening - price rising while OI rises. Down is '
          + 'longs closing or being liquidated - price falling while OI falls.'),
        height: num('Indicator height', 70, 30, 300, 5),
        fillOpacity: num('Fill opacity', 40, 1, 100, 1),
      },
    },
    ns: {
      title: 'NS (Net shorts)',
      fields: {
        /* The same three scope words the OI and CVD panes use, in the same order. A reader who
           learns them on one pane has learned them on all of them. */
        scope: pick('NS type', 'Visible range', ['Session', 'Visible range', 'Full data'],
          'What the cumulative line accumulates over. A running total means nothing without an '
          + 'origin, which is why this is the same choice CVD offers.'),
        histogram: bool('Histogram mode', true,
          'Per-bar flow as bars. Off draws the running total as a line instead.'),
        textType: pick('Text type', 'None',
          ['None', 'NS Close', 'NS Delta', 'NS Delta % from OI'],
          'Printed above the last bar. Delta % from OI states the flow as a share of open '
          + 'interest, which is what makes it comparable across instruments.'),
        fullHeight: bool('Full height', false,
          'Scale against the pane rather than half of it, when only one direction is in use.'),
        shortNumbers: bool('Short numbers', true),
        showLastValue: bool('Show last value', true),
        zeroLine: bool('Show zero line', true),
        openColor: color('Opening colour', '#e85449',
          'New positions on this side.'),
        exitColor: color('Closing colour', '#989ba3',
          'Positions leaving on this side. Deliberately quiet: a wall of new shorts and a wall of '
          + 'shorts covering mean opposite things and must not look alike.'),
        zigZag: bool('Show ZigZag', false),
        zigZagMinPct: num('ZigZag leg minimum %', 0.05, 0.01, 100, 0.01),
        show: bool('Show NS', false,
          'Short-side open interest. Up is shorts opening - price falling while OI rises. Down is '
          + 'shorts covering - price rising while OI falls, which is the squeeze.'),
        height: num('Indicator height', 70, 30, 300, 5),
        fillOpacity: num('Fill opacity', 40, 1, 100, 1),
      },
    },

    vwap: {
      title: 'VWAP',
      fields: {
        show: bool('Show VWAP', false),
        anchor: pick('Anchor', 'UTC+00', VWAP_ANCHORS),
        showAxisLabel: bool('Show VWAP price label', true,
          'A tag on the price axis carrying the current VWAP, in the same grammar as the last '
          + 'price tag - a level you trade against should be readable without hovering it.'),
        extendRight: bool('Extend to price', true,
          'A dashed ray from the newest bar to the edge, so the level stays visible in the space '
          + 'ahead of price.'),
        lineWidth: num('Line width', 2, 1, 10, 1),
        showNaked: bool('Show naked VWAP', false),
        stDev1: bool('StDev 1', false),
        stDev1Mult: num('StDev 1 multiplier', 1, 0.1, 10, 0.1),
        stDev2: bool('StDev 2', false),
        stDev2Mult: num('StDev 2 multiplier', 2, 0.1, 10, 0.1),
        stDev3: bool('StDev 3', false),
        stDev3Mult: num('StDev 3 multiplier', 3, 0.1, 10, 0.1),
        fillBands: bool('Fill bands', true),

        /* ---- the reference's own VWAP window, page by page ----
         *
         * Transcribed from its five pages rather than invented. Every field below is READ by
         * drawVwap - a settings window copied control for control from somewhere else is only
         * worth having if the controls do the thing their labels claim, and a faithful row of
         * dead switches is a worse copy than an honest short one. */
        showLine: bool('Show VWAP line', true,
          'Off leaves the deviation bands and the price label without the line itself, which is '
          + 'how some people read a VWAP envelope.'),
        color: color('VWAP line colour', '#e8b14d'),
        customDash: bool('VWAP custom dash', false,
          'Sets the dash from a number rather than a named pattern, for when you want a '
          + 'specific gap.'),
        customDashGap: num('Custom dash spacing', 2, 1, 40, 1),
        nakedWidth: num('Naked VWAP line width', 1, 1, 6, 1),
        labelFontSize: num('Font size labels', 13, 8, 24, 1),

        stDev1Fill: bool('Fill StDev 1', true),
        stDev2Fill: bool('Fill StDev 2', true),
        stDev3Fill: bool('Fill StDev 3', true),
        stDevUpColor: color('StDev colour up', '#2fd39b'),
        stDevDownColor: color('StDev colour down', '#f2635c'),
        stDevWidth: num('StDev line width', 1, 1, 6, 1),
        stDevDashCustom: bool('StDev custom dash', false),
        stDevDashGap: num('StDev dash spacing', 0, 0, 40, 1),

        vwap2DashCustom: bool('VWAP 2 custom dash', false),
        vwap3DashCustom: bool('VWAP 3 custom dash', false),

        /* VWAP SPLIT BY TRADE SIZE cannot be computed from what we store.
         *
         * The reference's TSize page draws seven VWAPs, one per trade-size band. That needs the
         * NOTIONAL OF EVERY INDIVIDUAL TRADE at bar resolution, and the stored grid is already
         * aggregated - a cell carries bid and ask volume at a price, not the trades that made it.
         * Shown, disabled, with the reason on it, rather than seven colour pickers that would
         * change nothing. */
        tsizeSplit: blocked('VWAP split by trade size', false,
          'Needs the notional of every individual trade at bar resolution. The stored grid is '
          + 'aggregated - a cell holds bid and ask volume at a price, not the trades behind it - '
          + 'so the seven size bands cannot be separated after the fact.'),
        dash: dashPick('VWAP dash', 'Solid',
          'The line pattern. The first four are the shipped set; the rest are longer dashes, a '
          + 'dot-and-dash, a fine dot that reads as truly dotted rather than dashed, and a wide '
          + 'gap for a level you want present but quiet.'),
        lineCap: pick('Line ends', 'Flat', ['Flat', 'Round'],
          'Round turns a dot pattern into circles and takes the cut ends off a dash. It applies '
          + 'to the line and its deviation bands together.'),
        bandOpacity: num('Band opacity', 30, 1, 100, 1,
          'How strongly the StDev envelope fills. 30 is the shipped weight.'),
        /* The second and third VWAP lines the reference offers: same maths, their own anchor,
           colour, width and dash - a week line over a day line is two different questions on one
           pane, which is the whole use of them. */
        vwap2Show: bool('Show VWAP 2', false),
        vwap2Mode: pick('VWAP 2 Mode', 'Chart Week', VWAP_ANCHORS),
        vwap2Width: num('VWAP 2 line width', 2, 1, 10, 0.5),
        vwap2Color: color('VWAP 2 colour', '#4a9ba5'),
        vwap2Dash: dashPick('VWAP 2 dash', 'ShortDash2'),
        vwap3Show: bool('Show VWAP 3', false),
        vwap3Mode: pick('VWAP 3 Mode', 'Visible Range', VWAP_ANCHORS),
        vwap3Width: num('VWAP 3 line width', 2, 1, 10, 0.5),
        vwap3Color: color('VWAP 3 colour', '#3f7fd4'),
        vwap3Dash: dashPick('VWAP 3 dash', 'ShortDash2'),
      },
    },

    profile: {
      title: 'Volume profile (right)',
      fields: {
        show: bool('Show profile', false),
        /* THE TRADINGVIEW ANSWER (21z.64, owner: "I'm trying to have a good volume profile like
           the one that you can add on TradingView. Not the fixed range, the other one."). The
           shipped default had been the Bid-Ask split, whose two dimmed columns read as grey
           furniture; Volume Profile now draws the four-colour up/down histogram in the value
           area that both his references draw. Bid-Ask stays, one click away. Installs holding
           the old default are walked across by the orderflow.migrated.vpFourColour21z64 one-shot
           in app.js - a choice made after it runs sticks, as with every migration. */
        mode: pick('Type', 'Volume Profile', ['Volume Profile', 'Delta Profile', 'Bid-Ask Profile'],
          'Volume Profile splits every row into up and down volume, in the value areas own '
          + 'colours. Delta Profile draws the row delta; Bid-Ask draws both sides side by side.'),
        widthPct: num('Profile max width %', 14, 5, 60, 1),
        showValues: bool('Show values', false),
        showPoc: bool('Show POC', true),
        showVaRays: bool('Show VA rays', true),
        flipSide: bool('Flip side', false),
        source: disPick('Source', 'Traded volume', ['Traded volume'],
          'Only traded volume is available. Live DOM depth arrives with the order-book feed, '
          + 'which is a live-only stream with no archive behind it, so a profile built from it '
          + 'could not be drawn for any past day.'),
        /* The DOM and CPL controls moved to their own groups when those features were built -
           see the cpl* and cprSettings* groups. */
      },
    },

    tpo: {
      title: 'TPO (Time price opportunity)',
      fields: {
        show: bool('Show TPO', false),
        chartMode: bool('TPO Chart mode', false,
          'A dedicated TPO view: letters only. Turning this on remembers how the '
          + 'chart is dressed, hides candles, clusters and cell text, and shows TPO; turning it '
          + 'off puts everything back exactly as it was.'),
        periodMinutes: num('Period (minutes)', 30, 1, 1440, 1),
        splitBy: pick('Split by', 'Session', ['Session', 'UTC+00', 'Week', 'Month']),
        /* SEVENTY, off his own TPO Flow dialog. The footprint's value area is a different
           setting with a different number - this one moves every TPO VAH and VAL on the
           chart, and 68 was a textbook figure rather than the one his tool runs. */
        vaPerc: num('TPO VA %', 70, 1, 100, 1),
      },
    },

    /* The Hyperliquid liquidation map. Distinct from `liq`, which is order-book depth: this is
       where open positions get FORCED out, and every level in it is already committed. */
    liqmap: {
      title: 'Liq Map (Hyperliquid liquidations)',
      fields: {
        /* THE WHOLE TAB, not just the overlay: the chart is stripped to a price chart and the
           ladder is what it is for. See syncLiqMode in app.js - this is the flag the tab carries
           and the door the new-tab row opens. */
        chartMode: bool('Liq Map chart mode', false,
          'Dresses this tab as a liquidation map: candles, no clusters, the Hyperliquid ladder on '
          + 'the price pane and the axis opened out to reach it.'),
        /* THE TWO THINGS THAT REST ON THIS BOOK. A liquidation is a position that MUST close at
           a price; a stop is an order that WILL. Both are forced flow waiting to happen, both are
           read off the same sweep, and the old map view carried them as two tabs - so they are
           one control here rather than two overlays that can be on at once by accident. */
        source: pick('Levels from', 'Liquidations', ['Liquidations', 'Resting stops', 'Both'],
          'Liquidation levels are where open positions get forced out. Resting stops are trigger '
          + 'orders sitting on the book: sell stops arm below price, buy stops above.'),
        show: bool('Show liquidation map', false,
          'Where the largest Hyperliquid accounts get liquidated. Longs liquidate below price and '
          + 'their exit is forced selling; shorts liquidate above and theirs is forced buying.'),
        width: num('Max bar width (px)', 190, 40, 600, 10),
        fitAxis: bool('Fit the price axis to the levels', true,
          'The chart pins its axis to the candles - a couple of per cent of price - and a liquidation ladder runs tens of per cent either way, so with this off nearly every level is outside the range and only the two off-screen totals show. On, the axis opens out to the ladder: the candles shrink and the whole map is there at once. Dragging the axis yourself takes it back, as it does for any auto scale.'),
        reachPct: num('Reach from price (%)', 25, 2, 60, 1,
          'How far above and below the mark the fitted axis opens out. The ladder really does run to minus sixty and plus eighty per cent, and showing all of it turns the candles into a line - so this is the trade between how much of the ladder you see and how much price action you can still read it against.'),
        /* A SKELETON, not a wall. These levels are context for where price might go, drawn
           behind everything that already happened, and at full strength they compete with the
           thing they are context for. Thirty-five reads as a filter laid over the chart. */
        /* Was 35, and at 35 the fill landed near a fifth of the ink: his read was "too dark of a
           colour on the candles". The ladder is still context rather than a wall - it sits under
           everything that actually traded - but it has to be legible against the ground first. */
        opacity: num('Opacity', 55, 5, 100, 5),
        /* A FLOOR, because a ladder is not a tape: at zero, BTC's map draws a bar for every
           account that ever opened a position, and a $1,200 level is a line the eye has to step
           over to reach the ones that move price. Sixty thousand is his own number - "not, like,
           one k, but maybe sixty k lowest, show all of it". */
        minUsd: num('Hide clusters under ($)', 60_000, 0, 100_000_000, 10_000),
        longColor: color('Long liquidations (forced selling)', '#c2382f'),
        shortColor: color('Short liquidations (forced buying)', '#21924f'),
      },
    },

    /* Alerts get a settings group of their own, like every other thing the chart draws. They had
       none: the line was hard-coded amber and always full width, so the one overlay that exists to
       be noticed was the one that could not be adjusted when it got in the way. */
    alerts: {
      title: 'Alerts',
      fields: {
        mode: pick('Alert style', 'Line', ['Line', 'Marker only'],
          'A line states the level across the plot. Marker only is an arrow with its price '
          + 'plate at the right edge - automarker style, no line until you hover that one '
          + 'alert. For when the chart already carries enough horizontal rules.'),
        /* White and dashed, the reference's own grammar: an alert is a marker, not a drawing,
           and the last thing it should do is out-ink the levels the trader actually drew. */
        color: color('Alert colour', '#ffffff'),
        width: num('Line width', 1, 1, 5, 1),
        dash: dashPick('Line style', 'Dashed'),
        showLabel: bool('Show price label', true),
        sound: bool('Play a sound when one fires', true),
        browserNotify: bool('Desktop notification when one fires', true),
      },
    },

    markers: {
      title: 'Auto-Markers',
      fields: {
        /* ON out of the box, which was the open question left on this feature.
         *
         * The reference terminal draws these on an empty chart and so does every desk that uses
         * one: yesterday s high, today s open and the value area are the lines a trader would
         * otherwise draw by hand before doing anything else. Off by default meant the single most
         * useful thing on the chart was behind a window somebody had to know existed.
         *
         * What that costs is now nine lines rather than seventeen - the week and the month ship
         * switched off - and every one of them spans the same way. See periodGroup in
         * settings-exo.js. Existing installs keep whatever they last chose; only a new one opens
         * with them on. */
        show: bool('Show markers', true),
        sessionLabelFontSize: num('Session label font size', 10, 8, 16, 1),
        utcDayLabel: bool('UTC day label + marker', true),
        dashStyle: pick('Marker dash style', 'Dashed 4x4', ['Solid', 'Dashed 4x4', 'Dashed 6x6', 'Dashed 10x6']),
      },
    },

    tape: {
      title: 'Tape (time & sales)',
      fields: {
        show: bool('Show tape', false, 'Live prints beside the chart (Bybit only)'),
        width: num('Panel width', 190, 120, 420, 10),
        rows: num('Rows', 40, 10, 200, 5),
        minSize: num('Filter: hide smaller than', 0, 0, 1e9, 1),
        showTime: bool('Show time', true),
        highlightLarge: num('Highlight at size', 10000, 0, 1e9, 100),
      },
    },

    rekt: {
      title: 'Rekt (liquidations)',
      fields: {
        show: bool('Show Rekt', false,
          'Live only - Bybit publishes no liquidation archive, so the history is whatever this ' +
          'server has recorded since it started.'),
        mapToLastPrice: bool('Keep Rekt inside the candle range', true,
          'A forced close is reported at the price the position closed at, which can sit outside '
          + 'the traded range - the venue triggers within a percentage of the stated liquidation '
          + 'price. On, a print outside its candle is pulled to the nearest edge; prints inside '
          + 'keep their exact price either way. Off draws every print exactly where the venue '
          + 'reported it.'),
        shape: pick('Marker shape', 'Circle', ['Circle', 'Square', 'Diamond', 'Triangle'],
          'Triangle points the way the position was forced: down for longs being liquidated, up '
          + 'for shorts. The others carry the side in colour alone.'),
        fillOpacity: num('Fill opacity', 28, 0, 100, 1,
          'The outline stays solid at every value, so a marker never disappears entirely.'),
        circleAutoSize: bool('Circle auto-size', true,
          'On, the largest print in the loaded feed draws at the maximum radius and the rest '
          + 'follow it - measured over the whole feed, so zooming does not resize anything. Off '
          + 'uses the fixed notional below, which is the only way a size means the same thing on '
          + 'two different days.'),
        maxCircleRadius: num('Max. circle radius', 25, 4, 120, 1),
        sizeKey: bool('Show size key', false,
          'Three reference circles in the corner stating what a size is worth, in the same shape '
          + 'the big-trade panels use.'),
        maxRadiusUsd: num('Fixed scale: notional at max radius (USD)', 5000000, 1000, 1e9, 1000,
          'Used when auto-size is off.'),
        shortNumbers: bool('Short numbers', true),
        hideOrdersLessThan: num('Hide orders less than', 10, 0, 1e9, 10,
          'Measured on the live feed: a typical print is a few hundred dollars, so a ' +
          'threshold in the thousands hides the entire feed and looks like a broken indicator.'),
        showOrderVolumeAndPrice: bool('Show order volume and price', true),
        boxBehindText: bool('Box behind text', true),
        backgroundColor: color('Rekt background color', '#111111'),
        textColor: color('Label colour', '#ffffff'),
      },
    },

    colors: {
      title: 'Colours',
      fields: {
        background: color('Chart background', '#131722'),
        grid: color('Grid', '#1e222d'),
        /* THE SOFT PAIR (21z.49): the 21u solid green/red one step lighter and a third less
           saturated, the owner's "lighter kind of colour... more bland... all, all colours".
           Installs holding the OLD values (21u's #22c55e/#ef4444) are migrated once at boot -
           see the softPair21z49 migration in app.js - and the untouched rule finishes the job
           for the theme tables; anything hand-picked to some third value stays hand-picked. */
        buy: color('Buy / ask', '#22c55e'),
        sell: color('Sell / bid', '#ef4444'),
        candleUp: color('Candle up', '#22c55e'),
        /* THE BORDER PAIR - the owner's own values, verbatim (2026-10-02). */
        candleBorderUp: color('Candle border up', '#22c55e'),
        candleBorderDown: color('Candle border down', '#f04132'),
        candleDown: color('Candle down', '#ef4444'),
        volUp: color('Volume up', '#22c55e'),
        volDown: color('Volume down', '#ef4444'),
        poc: color('POC border', '#fff978'),
        pocFill: color('POC fill', '#fff978'),
        imbBuy: color('Imbalance ask', '#22c55e'),
        imbSell: color('Imbalance bid', '#ef4444'),
        vwap: color('VWAP', '#93a4ba'),
        cvd: color('CVD line', '#d9b56a'),
        oi: color('Open interest', '#7f95a8'),
        /* Blue up, red down - the reference's own OI pair, restored at the owner's word after
           one evening as teal/coral: "still do red and blue candles, like Exocharts." OI is not
           buy-and-sell, and the blue is what says so. Both steps ride the 21z.49 softening. */
        /* Sentence case and British, like every other label in this group - "CVD line", "Rekt
           long", "Session marker". These two were Title Case American, which is the reference
           tool's own spelling and belongs in the pages transcribed from it, not in ours. */
        oiUp: color('OI colour up', '#7ba3e0'),
        oiDown: color('OI colour down', '#ef4444'),
        rektLong: color('Rekt long', '#ef4444'),
        rektShort: color('Rekt short', '#22c55e'),
        btPaneBuy: color('Big trades pane, buy', '#22c55e'),
        btPaneSell: color('Big trades pane, sell', '#ef4444'),
        sessionMarker: color('Session marker', '#5a5a61'),
        dayMarker: color('Day marker', '#7a7a82'),
        csVolume: color('Candle stats volume', '#d4b45f'),
      },
    },

    ofa: {
      title: 'OFA (Order Flow Analyzer)',
      fields: {
        showAbsorption: bool('Show absorption', false,
          'Heavy one-sided aggression into a level that fails to move price through it'),
        showIcebergs: bool('Show iceberg signatures', false,
          'A level that keeps absorbing across consecutive bars. Named a signature because a true '
          + 'iceberg is a book phenomenon and the book is not in evidence here'),
        showExhaustion: bool('Show exhaustion', false,
          'An extreme printed on unusually thin volume after a run in that direction'),
        volumeMultiple: num('Absorption: volume vs typical level', 3, 1.2, 50, 0.1,
          'How many times the bar\'s median level a cell must trade to count as heavy'),
        sideRatio: num('Absorption: one-sidedness', 2.5, 1.1, 50, 0.1,
          'How far ask must exceed bid, or bid exceed ask, at that level'),
        icebergMinBars: num('Iceberg: consecutive bars', 3, 2, 50, 1),
        thinFraction: num('Exhaustion: thin vs typical level', 0.35, 0.02, 1, 0.01),
        trendBars: num('Exhaustion: bars of run required', 3, 2, 50, 1),
        markSize: num('Marker size', 7, 3, 30, 1),
      },
    },

    btPane: {
      title: 'Big Trades pane',
      fields: {
        show: bool('Show big trades pane', false),
        mode: pick('Mode', 'Histogram', ['Histogram', 'Cumulative', 'Range'],
          'Histogram plots buy and sell notional per bar. Cumulative runs a total, so the slope '
          + 'is the direction big money is leaning. Range shows the price span the big prints '
          + 'covered inside each bar.'),
        scope: pick('Data scope', 'Visible range', ['Session', 'Visible range', 'Full data'],
          'What a cumulative total accumulates over. The same choice the CVD pane offers, and it '
          + 'matters for the same reason: a running total means nothing without an origin.'),
        source: pick('Source', 'Both', ['Limit', 'Market', 'Both'],
          'Limit is a single large fill against a resting order. Market is several fills swept '
          + 'by one aggressive order.'),
        splitSides: bool('Split buy and sell', true,
          'Buys above the line, sells below. Off stacks them as one total.'),
        height: num('Pane height', 90, 30, 400, 5),
        minUsd: num('Minimum notional', 100000, 0, 1e9, 10000),
        lineWidth: num('Line width', 2, 1, 6, 1),
      },
    },

    grid: {
      title: 'Grid, cursor, scale',
      fields: {
        showXGrid: bool('Show X grid', true),
        style: pick('Grid style', 'Dotted', ['Dotted', 'Solid'],
          'Dotted reads as a line at distance, as quiet texture up close.'),
        showYGrid: bool('Show Y grid', true),
        showCrosshair: bool('Show CrossHair', true),
        /* OFF, and that is a deliberate reversal.
         *
         * Snapped, the vertical line jumps from candle to candle: the hand moves smoothly and the
         * ruler arrives in steps, one per bar. On a wide footprint bar that step is most of an
         * inch. "It's like it stops on each candle, but that's not what I wanted - I want it to be
         * smooth" is the whole report, and it is the correct instinct: a crosshair is a pointer,
         * not a selection. What is SELECTED still snaps - the legend, the panes and the time chip
         * all read the bar under the cursor - so nothing that names a bar changes; only the line
         * that follows the hand does.
         *
         * Anyone who wants the old behaviour has it one click away, in the quick menu and on the
         * Grid page. */
        snapCrosshair: bool('Snap CrossHair', false),
        zoomToCursor: bool('Zoom to cursor', true),
        /* The reference's [C] cycle, stated as a setting: what one wheel notch means. Both-axis
           is the default (21z.40, owner: XO's wheel zoom is "an even field, like a microscope")
           - the price window moves in lockstep with the bars, around the cursor. Time-axis
           keeps the price scale frozen; pan turns the notch into travel. */
        wheelMode: pick('Mouse wheel', 'Zoom both axis',
          ['Zoom both axis', 'Zoom time axis', 'Pan chart left-right']),
        inverseScrollZoom: bool('Inverse scroll zoom', false),
        mouseZoomSensitivity: num('Mouse zoom sensitivity', 12, 1, 50, 1),
        /* The nav strip's deep-zoom latch, stated as a setting so the latch survives a reload:
           loadSettings() merges only keys declared here and saveSettings() writes only these
           fields, so an undeclared path is a toggle that silently forgets itself. */
        deepZoom: bool('Deep zoom (zoom out past the bar limit)', false),
        showSessionMarks: bool('Show session marks', false),
        /* OFF by default. On a 24/7 venue every gap is a recording seam, not a market fact, and
           a row of slashes through the dates punishes the reader for plumbing. The mark is here
           for anyone who wants the seams shown. */
        gapMarks: bool('Mark data gaps on the time axis', false),
        showMemoryUsage: bool('Show memory usage', false),
        priceAxisFontSize: num('Price axis font size', 10, 8, 18, 1),
        dateFormat: pick('Crosshair date format', 'TradingView', ['TradingView', 'ISO'],
          'TradingView reads "Sat, Aug 22, 11:48"; ISO 8601 reads "08-22 11:48".'),
        timeAxisFontSize: num('Time axis font size', 10, 8, 18, 1),
        priceAxisWidth: num('Price axis width', 74, 40, 160, 2),
        showMouseCoordinate: bool('Show mouse coordinate', true),
      },
    },

    data: {
      title: 'Data source',
      fields: {
        reconstructMarketOrders: dis('Reconstruct market orders', false,
          'Needs raw per-fill data at query time; the stored grid is already aggregated'),
        syntheticMode: pick('Synthetic volume mode', 'Volume / Price',
          ['Volume * Price', 'Volume / Price', 'Volume * Contract', 'Volume * Contract * Price']),
        exchangeTick: num('Instrument tick size', 0.1, 0.00000001, 1000, 0.00000001,
          'The venue\'s own price increment. Cluster rows are this multiplied by the Tick control, '
          + 'which is what "Tick * 20" means: 20 x 0.1 = 2.00 per row.'),
        contractSize: num('1 contract equals', 1, 0.0000001, 1e6, 1),
        overrideTickSize: dis('Override exchange tick size', false,
          'Needs a re-grid on the server: the tick is baked into the stored cells'),
        timeCandleOpensWithPrevClose: bool('Time candle opens with previous close', true,
          'On, a bar opens at the previous bar\'s close, so the '
          + 'candle bodies form an unbroken chain and every gap shows as a body rather than a '
          + 'space. Off, it opens at its own first trade, which is what the tape says. Only '
          + 'the open moves: high, low, close, volume and every cell are untouched.'),
        enableOiData: bool('Enable OI data (if available)', true),
        aggregateVenues: dis('Aggregate venues', false,
          'Not yet wired: needs simultaneous ingest of several venues into one grid'),
        chartTimezone: pick('Chart time zone', 'UTC', ZONES,
          'Relabels the clock only. The Session setting decides which trades belong to which day '
          + 'and is what a daily profile, a session VWAP and a session CVD are computed over; '
          + 'reading a Tokyo clock does not make the exchange day start in Tokyo.'),
        lookBackDays: num('Look back (days)', 0, 0, 1825, 1,
          'How many days of archive a load asks for. Zero sizes it from the timeframe so the bar '
          + 'count lands in the useful range, which is the right default; an explicit value is '
          + 'for when you know you want a quarter of history and do not want to discover the '
          + 'window one scroll at a time.'),
        live: bool('Live updates', true,
          'Streams the forming bar from the exchange when the selected date is today (Bybit only)'),
        syntheticVolume: bool('Use synthetic volume', false,
          'Inverse contracts: divide size by price to show base coin instead of USD contracts'),
        session: pick('Session', 'Default UTC', Object.keys(SESSIONS),
          'Sets the day boundary used by session CVD and TPO splits'),
        filterSmallTrades: blocked('Filter small trades', false,
          'Trade filters change how bars are aggregated, so they cannot be applied to precomputed ' +
          'bars. Re-run the backfill with the filter to use this.'),
        excludeSmallerOrEqual: blockedNum('Exclude trades <=', 0, 'Requires a re-aggregation pass'),
        filterLargeTrades: blocked('Filter large trades', false, 'Requires a re-aggregation pass'),
        excludeLargerOrEqual: blockedNum('Exclude trades >=', 0, 'Requires a re-aggregation pass'),
      },
    },

    /* TPO, CPR, Big Trades and Auto-Markers: 582 fields across 32 panels, built alongside this
       file rather than inside it so both halves of the settings work could land without
       colliding. Same shape, same storage, same audit. */
    ...exoGroups(),

    /* The classic indicator set. Named MA 1/2/3 rather than fast/slow because the numbers are
       the identity: a "fast MA" means nothing until you know it is the 20. */
    ma: {
      title: 'Moving Averages',
      fields: {
        show: bool('Show moving averages', false, 'Master switch for the three lines below'),
        ma1Show: bool('MA 1', true),
        ma1Type: pick('MA 1 type', 'EMA', ['EMA', 'SMA', 'WMA']),
        ma1Len: num('MA 1 length', 20, 2, 500, 1),
        ma1Color: color('MA 1 colour', '#5aa9e6'),
        ma1Width: num('MA 1 width', 1.5, 1, 4, 0.5),
        ma2Show: bool('MA 2', true),
        ma2Type: pick('MA 2 type', 'EMA', ['EMA', 'SMA', 'WMA']),
        ma2Len: num('MA 2 length', 50, 2, 500, 1),
        ma2Color: color('MA 2 colour', '#d9a441'),
        ma2Width: num('MA 2 width', 1.5, 1, 4, 0.5),
        ma3Show: bool('MA 3', false),
        ma3Type: pick('MA 3 type', 'SMA', ['EMA', 'SMA', 'WMA']),
        ma3Len: num('MA 3 length', 200, 2, 500, 1),
        ma3Color: color('MA 3 colour', '#c678dd'),
        ma3Width: num('MA 3 width', 1.5, 1, 4, 0.5),
      },
    },
    bb: {
      title: 'Bollinger Bands',
      fields: {
        show: bool('Show Bollinger Bands', false),
        length: num('Length', 20, 2, 200, 1),
        mult: num('StdDev multiplier', 2, 0.5, 5, 0.1),
        basisColor: color('Basis colour', '#d9a441'),
        bandColor: color('Band colour', '#5aa9e6'),
        fillOpacity: num('Fill opacity %', 8, 0, 40, 1,
          'The tint between the bands. Zero leaves just the lines.'),
        lineWidth: num('Line width', 1, 1, 4, 0.5),
      },
    },
    stoch: {
      title: 'Stochastic',
      fields: {
        show: bool('Show Stochastic pane', false),
        height: num('Pane height', 80, 40, 300, 10),
        kLen: num('%K length', 14, 2, 100, 1),
        kSmooth: num('%K smoothing', 3, 1, 20, 1),
        dLen: num('%D length', 3, 1, 20, 1),
        /* 21z.49: the oscillator lines soften one step with everything else on the chart. */
        kColor: color('%K colour', '#7fb9e8'),
        dColor: color('%D colour', '#e6a468'),
        levelHigh: num('Upper level', 80, 50, 95, 1),
        levelLow: num('Lower level', 20, 5, 50, 1),
        fillZone: bool('Shade between levels', true),
        lineWidth: num('Line width', 1.5, 1, 4, 0.5),
        showLastValue: bool('Show last value', true),
      },
    },
    rsi: {
      title: 'RSI',
      fields: {
        show: bool('Show RSI pane', false),
        height: num('Pane height', 80, 40, 300, 10),
        length: num('Length', 14, 2, 100, 1,
          'Wilder smoothing, seeded with the first window - the same numbers TradingView prints.'),
        lineColor: color('RSI colour', '#93b1f2'),
        lineWidth: num('Line width', 1.5, 1, 4, 0.5),
        levelHigh: num('Upper level', 70, 50, 95, 1),
        levelLow: num('Lower level', 30, 5, 50, 1),
        fillZone: bool('Shade between levels', true),
        showLastValue: bool('Show last value', true),
      },
    },
    macd: {
      title: 'MACD',
      fields: {
        show: bool('Show MACD pane', false),
        height: num('Pane height', 90, 40, 300, 10),
        fast: num('Fast length', 12, 2, 100, 1),
        slow: num('Slow length', 26, 2, 200, 1),
        signal: num('Signal length', 9, 1, 100, 1),
        histogram: bool('Histogram', true),
        /* 21z.49: softened with the whole chart - see the note on the Stochastic colours. */
        macdColor: color('MACD line', '#7fb9e8'),
        signalColor: color('Signal line', '#e6a468'),
        upColor: color('Histogram above zero', '#22c55e'),
        downColor: color('Histogram below zero', '#dd7a74'),
        lineWidth: num('Line width', 1.5, 1, 4, 0.5),
        showLastValue: bool('Show last value', true),
      },
    },

    liq: {
      title: 'Order book heatmap',
      fields: {
        show: bool('Show the order book heatmap', false,
          'Resting limit orders, drawn against time: every price level is a cell coloured by how '
          + 'much size is parked there, so an order that sits for hours comes out as a horizontal '
          + 'line, and the line stops the moment it is filled or pulled. Bybit, and it reaches '
          + 'back as far as the book has been recorded here - no venue publishes an archive of '
          + 'resting depth, so what was not recorded never existed.'),
        showTopPct: num('Show the biggest (%)', 15, 0.5, 100, 0.5,
          'How much of the resting book to draw at all. Twenty-five draws the biggest quarter of '
          + 'it and leaves the rest as dark ground, which is what makes the map read as lines; a '
          + 'hundred draws every level the venue publishes, down to the one-lot quotes, and is a '
          + 'wash. It is a share rather than a fraction of the biggest wall on purpose: with a '
          + 'whale on screen a fraction of it is a high floor, and ten minutes later the same '
          + 'number is a low one, so the identical book paints two different pictures.'),
        hotTopPct: num('Full colour at the biggest (%)', 1, 0.1, 100, 0.5,
          'The share that gets the top of the ramp. Everything between this and what is shown is '
          + 'graded across the colours in logarithmic steps, because resting size spans three orders of '
          + 'magnitude and a linear grade puts almost all of it at one end. Cannot exceed the '
          + 'share being shown.'),
        scheme: pick('Colour scale', 'Thermal', ['Thermal', 'Mono'],
          'Thermal runs blue through teal and green to a hot crest. Mono is '
          + 'one grey ramp, for when the candles should stay the loudest thing on the chart.'),
        opacity: num('Opacity', 75, 5, 100, 5,
          'The map is painted under the candles and the clusters, so this is how loudly it argues '
          + 'with them. Seventy-five leaves the walls plain and the near-price cloud behind the '
          + 'footprint; a phone at a tight price range is the case that wants it lower.'),
      },
    },

    dbook: {
      title: 'Order book on chart',
      fields: {
        show: bool('Show the book on the chart', false,
          'The live order book drawn against the price axis of the chart itself: a solid bar at '
          + 'each price where size is resting, and the length of the bar is the size. Asks above '
          + 'price, bids below. Zoom out and the far walls stay visible, lined up with the '
          + 'candles that will hit them. Different question to the DOM & Tape panel, which is the '
          + 'ladder in its own column. Live only, Bybit only.'),
        source: pick('Book source', 'Chart venue', ['Chart venue', 'Coinbase spot (full reach)'],
          'Chart venue reads the same live book as the DOM panel: dollar-precise, pushed many '
          + 'times a second, but bounded - the venue stops publishing a few per cent from price. '
          + 'Coinbase spot is the complete book from the one venue that publishes every level, '
          + 'refreshed every thirty seconds: the bids parked at 50,000 exist only there. Its '
          + 'sizes are shown as USD notional at each level price.'),
        bin: pick('Price bin', 'Auto', BOOK_BINS,
          'Levels are summed into bins this wide before anything is drawn. Auto keeps about three '
          + 'hundred bins across whatever price range is on screen.'),
        minPercent: num('Hide below (% of largest)', 0, 0, 100, 1,
          'Zero draws every level the venue publishes, as a fringe against the axis. Raise it to '
          + 'keep only the size worth looking at - "there is a wall at 79,500".'),
        maxLines: num('Most bars drawn', 400, 5, 600, 5),
        rangePercent: num('Range from mid (%)', 0, 0, 20, 0.5,
          'Zero draws everything on screen. Any other value hides levels further than this from '
          + 'the mid, whether or not the chart is showing them.'),
        barWidth: num('Widest bar (% of chart)', 22, 2, 60, 1,
          'How much of the pane the biggest level on screen may take. Every other bar is measured '
          + 'against it, so a level half the wall is half the length.'),
        opacity: num('Opacity', 85, 5, 100, 5),
        showLabels: bool('Label the biggest', true),
        labelCount: num('How many labels', 6, 1, 30, 1),
        bidColor: color('Bid colour', '#3b82d6'),
        askColor: color('Ask colour', '#ef5350'),
      },
    },
  };
}

/* v7: the default chart.
 *
 * v6 opened with the footprint clusters, the volume profile, VWAP, REKT, the value area, POC,
 * imbalance boxes, the bar-statistics strip and four indicator panes all switched on at once. Every
 * one of those is a real feature and the sum of them is unreadable: the first thing anyone saw was
 * a chart with six horizontal lines across it and no way to tell which mattered.
 *
 * The default is now an ordinary candle chart, which is what every tool people already know opens
 * with, and the order flow is one click away in Indicators. A tool's default is its argument about
 * what matters; ours was arguing that everything did.
 *
 * The version bump is load-bearing. Defaults only apply to a browser that has never stored
 * anything, so without it every existing workspace keeps the old wall and the change ships to
 * nobody. */
const KEY = 'orderflow.settings.v7';

/* ONE-TIME PATCHES, and the first one exists to undo damage this file did.
 *
 * A default only ever reaches a browser that has never stored anything. An attempt at redesigning
 * the OI pane flipped `oi.candles` to false and shipped a patch that dropped the stored key so the
 * new default would land. The redesign was reverted in the same afternoon - but a browser that had
 * opened the settings dialog in between had already written `candles: false` back to disk, because
 * saveSettings flattens EVERY field, not the ones that were touched. The code said candles and the
 * pane drew a line, and no amount of reverting source was going to change that.
 *
 * So: drop those three stored keys once more, under a NEW id so the browsers that ran the first
 * patch run this one too. After it, the pane reads its defaults again - candles on - and anything
 * set deliberately from here stays set.
 *
 * The general lesson is in the mechanism, not the incident: bumping KEY re-defaults EVERYTHING, so
 * changing one pane would cost everyone their whole workspace. A patch names the handful of stored
 * keys a change has made stale, drops exactly those, and records that it ran. */
const PATCH_KEY = 'orderflow.settings.patched';
const PATCHES = [
  /* THE BOOK'S REACH BECAME A ROW SIZE. `domWin.range` asked "how far, in per cent" and derived
     the row size from it, which is a control no order book anywhere has; it is now `domWin.group`,
     a tick multiple, the way Bybit, Binance, OKX and the Exocharts DOM all express it. A saved
     workspace holds every field, so the dead one is dropped rather than left to fail validation. */
  { id: 'dom-group-not-range-2026-08-25', drop: { domWin: ['range'] } },
  { id: 'oi-restore-candles-2026-08-23', drop: { oi: ['candles', 'textType', 'fillOpacity'] } },
  /* The on-chart book became a depth histogram (length = size) and three of its old fields -
     extend, weight, maxThickness - no longer exist; the ones that survived carry new defaults
     that saved workspaces would otherwise pin to the old look. The ladder's established-size
     hairlines also went opt-in, and every saved workspace holds `held: true` because saving
     flattens every field. */
  {
    id: 'dbook-axis-histogram-2026-08-24',
    drop: {
      dbook: ['extend', 'weight', 'maxThickness', 'minPercent', 'maxLines', 'opacity', 'bidColor', 'askColor'],
      domWin: ['held'],
    },
  },
  /* The big-trade markers stopped being ARRANGED and started being PLACED, and a saved workspace
     holds every field including the ones nobody ever touched - so the old buy-sell split of three
     pixels, and the old auto-scale, would have survived the change that exists to remove them. The
     two dead fields (offsetPct, autoScale) are dropped for tidiness; splitHorizontally and the
     live panel's floor are dropped so they take the new defaults. Anyone who genuinely wants a
     split still has the control. */
  /* The liquidity heatmap became an ORDER BOOK heatmap: a different source (Bybit's real ladder,
     not Hyperliquid's twenty buckets), a different geometry (placed in time, not stretched across
     the pane) and a different set of controls. Its bin size and range are the server's business
     now - they follow the pane and the recording - and the two that survive carry new defaults a
     saved workspace would otherwise pin to the old wash. */
  { id: 'liq-order-book-heatmap-2026-08-24', drop: { liq: ['step', 'rangePct', 'opacity'] } },
  /* The two cut-offs stopped being fractions of the biggest wall and became shares of the book -
     a different question with a different answer, so the old keys are dropped rather than
     reinterpreted. A stored `lowerPct: 1` read as `showTopPct: 1` would draw one per cent of the
     book and look broken. */
  { id: 'liq-cutoffs-are-shares-2026-08-24', drop: { liq: ['lowerPct', 'upperPct'] } },
  /* CLUSTER NUMBERS BECAME WHITE, AND LEARNED TO SURVIVE A ZOOM.
   *
   * Both are DEFAULT changes, and a default only ever reaches a browser that has never stored
   * anything - saveSettings flattens every field, so opening the settings dialog once pins all of
   * them. Without this the answer to "make the numbers white" and "let me see them from further
   * away" would have been two source changes nobody's own chart ever showed. That is not a
   * hypothetical: it is what happened to the first version of the second one.
   *
   * cluster.overrideTextColor / textColor take the white pair; chart.clusterMergeText takes the
   * new on. Anything set deliberately from here stays set. */
  /* MERGED NUMBERS BACK OFF, on his own verdict after using them: "they don't show each tick...
     the ticks become bigger when I zoom out, in a weird way, too big. Looks glitching."
     
     He is right, and the reason is worth keeping: a merge factor that changes with the zoom means
     the price band a row covers changes as you move, so the ladder re-lattices under the cursor.
     For the FILLS that is a fair trade - a coarse cell beats no cell - and it stays. For the
     NUMBERS it is not: a figure is a claim about a price level, and a level that keeps changing
     height while its number changes with it reads as the chart making things up. The control
     survives for anyone who wants the reach. */
  { id: 'cluster-numbers-per-tick-2026-08-25', drop: { chart: ['clusterMergeText', 'clusterAutoMerge', 'directionCandleWidth'] } },
  /* The FPBS row records are a saved JSON blob, so a new default inside one of them reaches
     nobody without dropping the blob. It is rebuilt from FPBS_DEFAULT_ROWS on the next load;
     rows added or reordered by hand are the cost, and the alternative is a CVD row that prints
     the same six characters two hundred and seventy times for everyone who ever opened it. */
  { id: 'fpbs-cvd-visible-range-2026-08-25', drop: { fpbs: ['rowSpec'] } },
  {
    id: 'cluster-white-numbers-2026-08-24',
    drop: {
      cluster: ['overrideTextColor', 'textColor'],
      chart: ['clusterMergeText', 'clusterMinFontSize'],
    },
  },
  /* THE CROSSHAIR FOLLOWS THE HAND. Snapping is now off by default, and a default only ever
     reaches a browser that has never stored anything - opening the settings dialog once pins every
     field - so without this the answer to "I want it to be smooth" would be a source change that
     nobody's own chart ever showed. Anyone who has deliberately switched snapping on since gets it
     back with one click. */
  { id: 'crosshair-follows-the-hand-2026-08-25', drop: { grid: ['snapCrosshair'] } },
  {
    id: 'bigtrades-placed-not-arranged-2026-08-24',
    drop: {
      btLimit: ['offsetPct', 'autoScale', 'splitHorizontally'],
      btMarket: ['offsetPct', 'autoScale', 'splitHorizontally'],
      btLive: ['autoScale', 'filterBelow'],
    },
  },
  /* THE MAP'S WINDOW OPENED. reachPct 12 answered a map fed by every account, where the nearest
     liquidations sit a few per cent from price; the sweep universe it actually has puts the
     nearest BTC marks twenty-two per cent out, so the fitted axis opened onto nothing and the
     legend said "none in view" of a map that had data. 25 is the new default, and the stored 12
     is dropped so it reaches the browsers that already saved a workspace. A hand-set value is
     the cost - the field is one drag in the map's own settings. */
  { id: 'liqmap-reach-25-2026-09-21', drop: { liqmap: ['reachPct'] } },
];

function applyPatches(saved) {
  if (!saved) return saved;
  let done = [];
  try {
    const raw = JSON.parse(localStorage.getItem(PATCH_KEY) || '[]');
    if (Array.isArray(raw)) done = raw;
  } catch { done = []; }
  let ran = false;
  for (const patch of PATCHES) {
    if (done.includes(patch.id)) continue;
    for (const [group, keys] of Object.entries(patch.drop)) {
      if (!saved[group]) continue;
      for (const k of keys) delete saved[group][k];
    }
    done.push(patch.id);
    ran = true;
  }
  if (ran) {
    /* Written back, or the patch runs on every load and keeps overriding a choice made since. A
       blocked or full store is not worth losing the session over. */
    try {
      localStorage.setItem(PATCH_KEY, JSON.stringify(done));
      localStorage.setItem(KEY, JSON.stringify(saved));
    } catch { /* private mode, quota */ }
  }
  return saved;
}

/** Merge stored values over defaults so a schema addition never breaks a saved config. */
export function loadSettings() {
  /* A stored value using the old spelling is remapped rather than rejected: a hyphen should not
   * cost someone their workspace. */

  const base = defaults();
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    saved = null;
  }
  saved = applyPatches(saved);
  if (saved) {
    for (const [group, g] of Object.entries(base)) {
      const sg = saved[group];
      if (!sg) continue;
      for (const key of Object.keys(g.fields)) {
        if (sg[key] === undefined) continue;
        let v = sg[key];
        if (group === 'chart' && key === 'clusterMode' && CLUSTER_MODE_ALIASES[v]) {
          v = CLUSTER_MODE_ALIASES[v];
        }
        // a stored value no longer offered would leave a select with no matching option
        const f = g.fields[key];
        if (f.kind === 'pick' && !f.options.includes(v)) continue;
        f.value = v;
      }
    }
  }
  return base;
}

export function saveSettings(tree) {
  const flat = {};
  for (const [group, g] of Object.entries(tree)) {
    flat[group] = {};
    for (const [key, f] of Object.entries(g.fields)) flat[group][key] = f.value;
  }
  localStorage.setItem(KEY, JSON.stringify(flat));
}

export function resetSettings() {
  localStorage.removeItem(KEY);
  return defaults();
}

/** Convenience accessor: v(tree, 'va.imbalancePerc') */
/* Settings paths are constant strings, so split each one ONCE.
 *
 * A draw frame makes something like six hundred and fifty of these lookups - the marker config
 * alone flattens two hundred and forty-six fields, and it is rebuilt every frame - and each was
 * allocating a two-element array to throw away immediately. Caching the split is four times
 * faster and cannot go stale: the key is the literal path, and a path that changes is a different
 * string.
 *
 * This is the safe half of the problem. The other half is that those config objects are rebuilt
 * every frame at all, which needs a settings revision to memoise against - and a revision that
 * misses one of the seven places writing field.value directly would leave a stale config on
 * screen, which is a far worse bug than the milliseconds it saves. */
const PARTS = new Map();
function parts(path) {
  let p = PARTS.get(path);
  if (!p) {
    p = path.split('.');
    PARTS.set(path, p);
  }
  return p;
}

export function v(tree, path) {
  const [g, k] = parts(path);
  return tree[g]?.fields[k]?.value;
}

export function setV(tree, path, value) {
  const [g, k] = parts(path);
  if (tree[g]?.fields[k]) tree[g].fields[k].value = value;
}
