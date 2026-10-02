/* TPO, CPR, Big Trades and Auto-Markers: fields and dialog layout.
 *
 * These four tabs are transcribed panel for panel and row for row from the reference tool's own
 * dialogs, so a trader moving across finds every control where their hands already expect it.
 * Numbers and toggles are the OWNER's live values where a screenshot recorded them; colours are
 * this project's palette rather than the reference's, because parity of STRUCTURE is the point -
 * copying someone else's colour scheme is not.
 *
 * They live outside settings.js so this half and the chart/CPL half can be built at the same time
 * without fighting over one file. settings.js spreads exoGroups() into the tree; settings-layout.js
 * spreads EXO_PAGES into PAGES. Storage, merge-on-load and the audit all work unchanged.
 *
 * Every field here is read by a renderer - tpo-render.js, markers.js, bigtrades.js or cpr.js.
 * `npm run audit:settings` fails the build if that stops being true.
 */

import { CHROME_THEME_NAMES } from './appearance.js';
import { POS_VALUES } from './pos-field.js';
import { DASH_NAMES } from './draw.js';

const bool = (label, value, help) => ({ kind: 'bool', label, value, help });
const num = (label, value, min, max, step, help) => ({ kind: 'num', label, value, min, max, step, help });
const pick = (label, value, options, help) => ({ kind: 'pick', label, value, options, help });
/* A line-style pick DRAWS each option instead of spelling it - see settings-dialog, which hands
   the pattern to the menu. Same door as every other pick; the value stored is still a name. */
const dashPick = (label, value, help) => ({ kind: 'pick', label, value, options: DASH_NAMES, help, dash: true });

/* A dropdown that is shown, and says why it cannot act. The reference has these controls and a
 * missing row reads as a missing feature rather than a stated boundary - but a control that
 * silently does nothing is worse than either. */
const disPick = (label, value, options, why) =>
  ({ kind: 'pick', label, value, options, help: why, disabled: why });
/* A switch that cannot do anything HERE, shown with the reason printed on it. Twenty-seven
   fields in this tree are declared this way, on the principle that a control which cannot work
   is more honest visible and explained than quietly removed. */
const disBool = (label, value, why) => ({ kind: 'bool', label, value, help: why, disabled: why });
const color = (label, value, help) => ({ kind: 'color', label, value, help });
/* A POSITION. Stored and audited as a `pick` - same seven strings, same merge-on-load guard - and
 * only the dialog knows to draw it as a grid rather than a dropdown. `posColor` names the field
 * whose colour lights the live cell; `posFallback` names the pair that 'Default' resolves to. */
const pos = (label, value, fallback, colorKey, help) =>
  ({ kind: 'pick', pos: true, label, value, options: POS_VALUES, posFallback: fallback,
    posColor: colorKey, help });
const text = (label, value, help) => ({ kind: 'text', label, value, help });
/* Palette echoes draw.js so a fresh install looks like one tool, not a settings dialog bolted on. */
const C = {
  ink: '#d7dee8', dim: '#7c8798', faint: '#4d5666',
  buy: '#21a179', sell: '#cf4a45', buyHi: '#2fd39b', sellHi: '#f2635c',
  poc: '#d9a441', vwap: '#7aa2f7', va: '#3a4657',
  /* THE PERIOD FAMILY: hue says which period, lightness says developing or previous.
   *
   * These were six unrelated colours - green, teal, blue, amber, purple, orange - and on the
   * chart the teal previous-day and the blue week were the same line twice: two dashed strokes a
   * few degrees of hue apart, at one pixel, on a dark ground. Nobody can hold "teal means
   * yesterday, blue means this week" in their head while reading price.
   *
   * One hue per timeframe - green day, blue week, violet month - and inside each hue the
   * developing period is the bright one and the finished period the deep one, so two facts travel
   * on two independent channels.
   *
   * THE DAY PAIR IS THE EXCEPTION, and it is deliberate: the reference draws yesterday in teal
   * against today's green, and those two are the levels anyone actually reads off a chart. Parity
   * on the pair people look at beats a tidier system on the four they rarely enable. */
  day: '#2fd39b', prevDay: '#4a9ba5',
  week: '#5aa9e6', prevWeek: '#3f74b0',
  month: '#c678dd', prevMonth: '#8b5fae',
};

/** Dropdown vocabularies, named as the reference names them. */
/* The reference's five, in its order. VA Color, Session Color and Volume Grade were ours and are
 * gone: three of the five names differed from the tool this is meant to match, and a colour mode
 * that exists here and nowhere else is not an extra feature, it is a reason to distrust the
 * mapping. Candle Up/Down and Delta Per Price are the two that were missing. */
/* The reference's five, plus its sixth quick-menu row.
 *
 * "Use Chart Cluster Mode" is item 6 of the quick-access menu and it is not a colour of its own:
 * it borrows the footprint's, so a profile block is shaded by how much traded at that price on
 * exactly the ramp the clusters beside it use. Change the cluster colours and the profile follows,
 * which is the whole point of the row. */
export const TPO_COLOR_MODES = ['None', 'TPO Mono Color', 'TPO HeatMap', 'TPO Candle Up/Down',
  'TPO Delta Per Price', 'Use Chart Cluster Mode'];
export const TPO_LETTER_MODES = ['TPO Letters VA Color', 'TPO Letters Mono Color', 'TPO Letters Session Color', 'TPO Letters HeatMap'];
export const FADING_MODES = ['Volume', 'TPO count', 'Time'];
export const FADING_ALGOS = ['Linear', 'Exponential', 'Logarithmic'];
export const INTERPOLATIONS = ['hsl', 'rgb', 'lab'];
export const SPLIT_MODES = ['No split', 'Split by UTC+00', 'Split by chart session', 'Split by 4 sessions'];
/* What the per-row column counts, in the reference's own three words. */
export const PRICE_STAT_FORMATS = ['TPO', 'TPO (Volume)', 'TPO (Volume, Delta)'];
export const VP_TYPES = ['Volume profile', 'Delta profile', 'Bid-Ask profile', 'Trades profile'];
/* The reference's eight text types, plus Trades - which it does not offer and which this build
   has the cell counts for. "Coloured" is a separate entry rather than a modifier because that is
   how the reference lists it, and because the uncoloured delta is a real choice: a column of
   red and blue numbers beside a red and blue profile is two colour languages saying one thing. */
export const VP_TEXT_TYPES = ['None', 'Volume', 'Delta', 'Delta Colored', 'Volume, Delta',
  'Volume %', 'Delta %', 'Delta % Colored', 'Trades'];
export const DELTA_OVERLAY_TYPES = ['Delta % of Bar', 'Delta absolute', 'Delta % of total'];
export const MP_BLOCK_TYPES = [
  'None', 'Total Volume', 'Total Delta', 'Rotation Factor', 'Avg. Candle Range',
  'TPO tPOC', 'TPO vPOC', 'TPOs Above/Below tPOC', 'VA High', 'VA Low', 'VA Range',
  'IB Range', 'Session Range', 'Session Time', 'Trades',
];
export const BT_SHAPES = ['Circle', 'Square', 'Diamond', 'Triangle'];
export const BT_SORTING = ['Last On Top', 'First On Top', 'Largest On Top'];
/* HOW DOLLARS BECOME A RADIUS.
 *   Day      the biggest print of the loaded day is the biggest circle. Steady while you zoom and
 *            pan, and it retunes itself per symbol - the default for that reason.
 *   Fixed    a stated dollar range, so the same circle means the same money on every chart and
 *            every day. This is Exocharts' vmin/vmax pair, and the only basis that lets two days
 *            be compared by eye.
 *   Visible  normalise against what is on screen. Honest about the hour you are looking at, and
 *            the reason the markers used to resize every time the view moved. */
export const BT_SIZE_BASIS = ['Day', 'Fixed (USD)', 'Visible'];
export const BT_LABEL_CONTENT = ['Size + Price', 'Size', 'Price', 'Size + Time'];
export const BT_LABEL_PLACE = ['Left', 'Right', 'Above', 'Inside'];
export const FLOW_DIRECTIONS = ['Right To Left', 'Left To Right'];
export const DOM_BAR_TYPES = ['DOM Single', 'DOM Split bid/ask', 'DOM Stacked'];
export const CPR_TEXT_TYPES = ['None', 'Text Single', 'Text Split'];
export const CPR_PERIODS = ['Live DOM', 'Visible range', 'Session', 'Day', 'Week', 'Month'];
export const MARKER_RENDERING = ['Above Chart', 'Behind Chart', 'Above Candles, behind clusters'];
export const MARKER_SESSIONS = ['All sessions', 'Session 1', 'Session 2', 'Session 3', 'Session 4'];
/* WHICH END OF THE LINE THE LABEL SITS ON, and where it sits against it. The label used to be
 * pinned to the right edge with the text baseline on the line, which is one of six reasonable
 * answers and was not a choice anybody had made - it was where the first version happened to put
 * it. The right edge is where the price axis is, so it is where a label collides with the axis
 * tags; the left end is empty on most charts. */
export const MARKER_LABEL_SIDES = ['Last candle', 'Center', 'Right end', 'Left end'];
export const MARKER_LABEL_ALIGNS = ['Above the line', 'On the line', 'Below the line'];

/* ====================================================================== TPO */

function tpoGroups() {
  return {
    tpoSet: {
      title: 'TPO settings',
      fields: {
        widthMultiplier: num('TPO Profile Width Multiplier', 1, 0.25, 10, 0.25,
          'Scales how wide one TPO letter column is drawn.'),
        ticksPerBarMult: num('TPO Ticks Per Bar Multiplier', 1, 1, 100, 1,
          'Multiplies the chart tick to give the TPO row height, so a TPO row can be coarser than a footprint row.'),
        lookBackSessions: num('Look-Back sessions for naked POC / IB / VA', 68, 1, 500, 1),
        fontLabels: num('Font size labels', 11, 6, 24, 1),
        fontInfoLabels: num('Font size Info Labels', 11, 6, 24, 1),
        fontRangeText: num('Font size Range Text', 11, 6, 24, 1),
        openArrow: bool('Open Arrow', false),
        openArrowCluster: bool('Open Arrow on cluster', true),
        /* YELLOW, off his own TPO Settings panel and visible in every screenshot of his TPO Flow as
           small yellow squares on the profiles. It was the POC red here, which is the one colour a
           profile reserves for a level - two different meanings in one hue. */
        openArrowColor: color('Open Arrow colour', '#e8b14d'),
        closeArrow: bool('Close Arrow', false),
        closeArrowCluster: bool('Close Arrow on cluster', true),
        closeArrowColor: color('Close Arrow colour', '#e8b14d'),
        showProfileCandle: bool('Show Profile Candle', true, 'Draws the session candle beside its profile.'),
        /* Neutral, like everything else on the profile: C.dim is a blue-grey at eighteen per
           cent saturation and the candle is a tall bar beside every session, so it was the
           loudest tinted thing left on a chart that is otherwise measured in greys. */
        profileCandleColor: color('Profile candle colour', '#8a8f98'),
        leftPadding: num('VA, Tails, Singles left padding', 0, 0, 200, 1),
        /* OFF, for the same reason the width stepper came off the canvas: it is furniture painted
           on the plot, and no other chart in this product has any. The reference does show the
           tick multiplier - in its TOOLBAR, as "TPO * 8", beside the controls it belongs with -
           and on a phone ours landed in the middle of the newest profile. The row height is
           stated where it is set, in the tick control and in TPO settings. */
        showTicksMultTop: bool('Show TPO Ticks per bar multiplier (top)', false),
        /* OFF, at the owner's word: "I don't like the thing at the bottom that says minus one x
           plus - it should just be a normal chart". The reference does paint that stepper on its
           canvas and his install has it on, but a widget floating over the plot is the one piece
           of furniture on this chart that no other chart here has, and it is what made a profile
           tab read as a different application. The control it drove is TPO Profile Width
           Multiplier, one row up in this same panel. */
        showWidthMultChart: bool('Show TPO Profile Width multiplier (chart)', false),
      },
    },

    tpoBlocks: {
      title: 'TPO blocks and letters',
      fields: {
        showLetters: bool('Show Letters', true,
          'Off draws each TPO row as a solid block instead of a row of period letters.'),
        expandBlocks: bool('Expand Blocks', false),
        expandLetters: bool('Expand Letters', false),
        colorMode: pick('TPO color mode', 'TPO Mono Color', TPO_COLOR_MODES),
        /* FULL STRENGTH, which is what the reference install runs at (TPO_opacity = 100).
         * Half was a guess and it is the difference between a profile and a stain: at 50 the
         * blocks sit a few points off the background, the value area stops separating from the
         * tails, and the whole overlay reads as something that failed to load. */
        profileOpacity: num('TPO Profile opacity', 100, 1, 100, 1),
        useMonoColor: bool('Use TPO Mono colour', true),
        /* A MARKET PROFILE IS MONOCHROME, and this is measurable rather than a taste.
         *
         * Sampled off the reference tool's own TPO chart (tools/_palcmp.mjs over
         * _tpo/ref/crop-tpo-panel.png): every colour covering that profile is a pure grey -
         * #303030 through #f0f0f0 at zero saturation - and exactly one saturated colour appears
         * anywhere in the region, the dark red of the POC line, on 0.3% of the pixels. The same
         * measurement over ours came back with every single entry between 17% and 55%
         * saturation, because the value area was painted in the VWAP blue and the ground outside
         * it in a blue-grey. That is the whole of "it feels like it's made by AI": a picture
         * tinted an accent colour somebody liked, where every tool a reader knows is grey with
         * one accent reserved for a level.
         *
         * Light inside the value area, mid grey outside it, and the POC keeps the red. */
        monoColor: color('TPO Mono colour', '#d1d4dc'),
        /* BLUE, which is what his own install paints outside the value area - the two-tone
           profile in his TPO Flow is grey inside VA and blue outside it, and the blue is at
           the extremes of every profile rather than at one end.

           This is NOT a return to the tint that was removed: that one painted the value
           area itself in the VWAP blue, so the eye was pulled to the middle of the
           distribution by a colour that meant nothing. The value area stays the light
           neutral it should be; only the ground outside it carries the hue, which is what
           separates 'in value' from 'out of value' at a glance. */
        outsideVaColor: color('Outside VA colour', '#4a72b8'),
        letterColorMode: pick('TPO Letter color mode', 'TPO Letters VA Color', TPO_LETTER_MODES),
        /* THE LETTER HAS TO READ AGAINST ITS OWN BLOCK.
         *
         * These were the block colours themselves - the value-area blue for a letter printed ON
         * the value-area blue, and the outside-VA grey on the outside-VA grey - so at the zoom
         * where letters finally appear they were the same colour as the thing behind them and
         * the profile read as a smudge with a texture. The reference prints dark characters on
         * its light blocks. Ink chosen for the ground, then: near-black inside the value area,
         * near-white outside it. */
        letterVaColor: color('TPO Letter, VA colour', '#10141f'),
        /* WHITE, because the ground under it stopped being grey.
         *
         * These two inks were chosen when both blocks were neutral: near-black read at 12.4:1 on
         * the light value area and at 5.6:1 on the mid grey outside it. The ground outside the
         * value area is his install's blue now, and near-black on #4a72b8 is 3.45:1 - under the
         * 4.5 a small character needs, which at six-pixel rows means letters you can see are
         * there and cannot read. White is the best available on that blue at 4.78:1, and it is
         * measured rather than picked: see the contrast check in verify:tpo. */
        letterOutsideVaColor: color('TPO Letter, outside VA colour', '#ffffff'),
        letterOpacity: num('TPO Letter opacity', 100, 1, 100, 1),
        minFontForLetters: num('Min. font size to show Letters', 1, 1, 20, 1),
        letterWidthRatio: num('Letter auto-size Width ratio', 1.5, 0.5, 5, 0.1),
        letterHeightRatio: num('Letter auto-size Height ratio', 1.2, 0.5, 5, 0.1),
        /* HIS BLOCKS ARE SQUARES WITH AIR BETWEEN THEM, ours were one continuous bar.
         *
         * With Expand Blocks off - which is how he runs it - we drew each price row as a
         * single rectangle spanning all its periods, so a profile read as a smooth
         * histogram. His reads as a lattice: every TPO is its own small square with a
         * pixel of ground showing between it and its neighbour, which is what makes the
         * count legible at a glance rather than a silhouette you have to measure.
         *
         * One DEVICE pixel, and only while a cell is wide enough to lose one - below that
         * the padding would be most of the block. Separate from Expand Blocks, which is a
         * much larger deliberate spacing; his has that off and this on. */
        blockPadding: bool('Increase block padding', true),
        clusterFading: bool('Add cluster fading', true),
        fadingMode: pick('Fading mode', 'Time', FADING_MODES),
        fadingAlgo: pick('Fading algo', 'Linear', FADING_ALGOS),
        fadingMax: num('Cluster fading max', 0.6, 0.05, 1, 0.05),
        heat1: color('HeatMap colour 1', '#cf4a45'),
        heat2: color('HeatMap colour 2', '#d9a441'),
        heat34: bool('Use HeatMap colours 3-4', true),
        heat3: color('HeatMap colour 3', '#21a179'),
        heat4: color('HeatMap colour 4', '#5aa9e6'),
        heatInterpolation: pick('HeatMap color interpolation', 'hsl', INTERPOLATIONS),
        continuousHeatMap: bool('Continuous TPO HeatMap', true,
          'Grades across the whole profile instead of restarting the scale per column.'),
      },
    },

    tpoSess: {
      title: 'TPO session split',
      fields: {
        showSessionNames: bool('Show session names', false),
        s2Override: bool('Session 2: override TPO, outside VA colour', false),
        s2Color: color('Session 2 colour', '#4a9ba5'),
        s3Override: bool('Session 3: override TPO, outside VA colour', false),
        s3Color: color('Session 3 colour', '#c678dd'),
        s4Override: bool('Session 4: override TPO, outside VA colour', false),
        s4Color: color('Session 4 colour', '#e08a4a'),
      },
    },

    tpoVa: {
      title: 'TPO value area',
      fields: {
        showVa: bool('Show Value Area', true),
        useVolumeForVa: bool('Use Volume for VA Calculation', false,
          'Off counts TPO letters; on weights by traded volume, which is the footprint VA.'),
        /* OFF, as his install runs it. The value area is already legible as the light half of
           the profile; two dashed rules across every session on top of that is the belt and
           braces that makes a chart look busy rather than precise. */
        showVaLines: bool('Show VA Lines', false),
        vaLineColor: color('VA line colour', '#9da1a8'),
        vaLineWidth: num('VA line width', 1, 1, 6, 1),
        showVaArea: bool('Show VA area', false),
        showVaRangeText: bool('Show VA range text', false),
        vaFillUntilNext: bool('VA fill space until next profile', false),
        vaNakedExtend: bool('VA Naked, Extend to Price', false),
      },
    },

    tpoPoc: {
      title: 'TPO POC',
      fields: {
        /* THE POC IS MARKED ON ITS PROFILE, AND NOT ACROSS THE CHART.
         *
         * These two shipped the wrong way round against the reference install, whose POC Ray is
         * off (TPO_ShowPOCRay = false) - so every session drew a bright red line running from
         * its profile to wherever price next touched it, twenty of them at a twenty-session
         * zoom, and the busiest price of the profile you are actually reading was lost in the
         * hatching. The POC belongs ON the distribution it is the point of control of; a level
         * that projects forward is what the Naked POC indicator is for. */
        timePoc: bool('Time POC', true),
        timePocRay: bool('Time POC Ray', false),
        timePocColor: color('Time POC colour', '#cf4a45'),
        timePocRayAutoWidth: bool('Time POC Ray auto-width', false),
        /* Shipped at 1: the reference's tPOC ray is a thin line, and the old default of 4 drew a
           red band across the chart that read as a rendering fault rather than a level. */
        timePocRayWidth: num('Time POC Ray width', 1, 1, 20, 1),
        timePocLetterColor: bool('Time POC TPO Letter custom color', false),
        timePocLetterColorValue: color('Time POC letter colour', '#cf4a45'),
        timePocPrice: bool('Time POC Price', false),
        timePocPrefix: text('Time POC Prefix', 'T'),
        volumePoc: bool('Show Volume POC', false),
        volumePocRay: bool('Volume POC Ray', false),
        volumePocColor: color('Volume POC colour', C.poc),
        volumePocRayAutoWidth: bool('Volume POC Ray auto-width', false),
        volumePocRayWidth: num('Volume POC Ray width', 6, 1, 20, 1),
        volumePocLetterColor: bool('Volume POC TPO Letter custom color', false),
        volumePocLetterColorValue: color('Volume POC letter colour', C.poc),
        volumePocPrice: bool('Volume POC Price', false),
        volumePocPrefix: text('Volume POC Prefix', 'V'),
        raysNakedToAxis: bool('Rays Naked, Extend to Axis', false),
        timePocAxisLabel: bool('Time POC Price label color, text', false),
        volumePocAxisLabel: bool('Volume POC Price label color, text', false),
      },
    },

    tpoSingle: {
      title: 'TPO single prints',
      fields: {
        show: bool('Single Print', false),
        minRows: num('Single Print minimum TPO rows', 3, 1, 50, 1),
        onlyFirstRange: bool('Show only first Print range', true),
        showRangeText: bool('Show SP range text', true),
        rangeTextColor: color('SP range text colour', C.ink),
        rangeTextSize: num('SP range text size', 12, 6, 24, 1),
        autoWidth: bool('Single Print auto-width', true),
        nakedExtend: bool('Single Prints Naked, Extend to Price', false),
        color: color('Single print colour', C.vwap),
      },
    },

    tpoTails: {
      title: 'TPO buy / sell tails',
      fields: {
        sellTail: bool('Sell Tail', false),
        stMinRows: num('ST minimum TPO rows', 3, 1, 50, 1),
        stRange: bool('ST Price range', true),
        stRangeColor: color('ST range colour', C.sellHi),
        stRangeTextSize: num('ST range text size', 12, 6, 24, 1),
        stAutoWidth: bool('ST auto-width', true),
        stPrefix: text('ST Label Prefix', 'ST'),
        stNakedExtend: bool('ST Naked, Extend to Price', false),
        buyTail: bool('Buy Tail', false),
        btMinRows: num('BT minimum TPO rows', 1, 1, 50, 1),
        btRange: bool('BT Price range', true),
        btRangeColor: color('BT range colour', C.buyHi),
        btRangeTextSize: num('BT range text size', 12, 6, 24, 1),
        btAutoWidth: bool('BT auto-width', true),
        btPrefix: text('BT Label Prefix', 'BT'),
        btNakedExtend: bool('BT Naked, Extend to Price', false),
      },
    },

    tpoPoor: {
      title: 'TPO poor high / poor low',
      fields: {
        /* Off, as the reference install has it (TPO_ShowPoorHigh = false). A poor high is a
           real and useful reading, and it is a reading you go LOOKING for - drawn by default it
           put a dotted violet cap on the top of every profile on the chart, which is decoration
           on twenty sessions to annotate the one or two it is true of. */
        poorHigh: bool('Poor High', false),
        poorHighColor: color('Poor High colour', '#c678dd'),
        phMinBlocks: num('PH minimum TPO Blocks (columns)', 2, 1, 50, 1),
        phRange: bool('PH Price range', true),
        phRangeColor: color('PH range colour', C.ink),
        phRangeTextSize: num('PH range text size', 12, 6, 24, 1),
        phAutoWidth: bool('PH auto-width', true),
        phPrefix: text('PH Label Prefix', 'PH'),
        phNakedExtend: bool('PH Naked, Extend to Price', false),
        poorLow: bool('Poor Low', false),
        poorLowColor: color('Poor Low colour', '#c678dd'),
        plMinBlocks: num('PL Minimum TPO Blocks (columns)', 2, 1, 50, 1),
        plRange: bool('PL Price range', true),
        plRangeColor: color('PL range colour', C.ink),
        plRangeTextSize: num('PL range text size', 12, 6, 24, 1),
        plAutoWidth: bool('PL auto-width', true),
        plPrefix: text('PL Label Prefix', 'PL'),
        plNakedExtend: bool('PL Naked, Extend to Price', false),
      },
    },

    tpoIb: {
      title: 'TPO initial balance',
      fields: {
        /* OFF, though the reference install has TPO_ShowIB on - because its initial balance is an
           embedded candle beside the profile and ours is a pair of dashed rules across it. On
           twenty sessions that is four dashed lines per profile over a distribution three
           hundred pixels wide, and the profile stops being the loudest thing in its own slot.
           Matching the flag while drawing a different mark buys the noise and none of the
           reading; it comes back on the day the embedded candle does. */
        show: bool('Initial Balance', false),
        candles: num('No. of first candles for IB', 2, 1, 48, 1),
        showLines: bool('Show IB Lines', false),
        showArea: bool('Show IB area', false),
        rangeText: bool('Initial Balance Range text', false),
        fillUntilNext: bool('IB fill space until next profile', false),
        nakedExtend: bool('IB Naked, Extend to Price', false),
        color: color('Initial balance colour', C.vwap),
        /* PRICE STATISTICS, items 7-9 of the reference's IB & Stats panel. It is a number per
           PROFILE ROW - how many TPOs, or how much traded, or the delta - printed in a column
           beside the profile, and it is the difference between reading a shape and reading a
           distribution. It lives in this group because that is the panel the reference puts it
           in, not because it has anything to do with the initial balance. */
        priceStats: bool('Price statistics (left col.)', false),
        priceStatsFormat: pick('Price statistics format', 'TPO', PRICE_STAT_FORMATS),
        priceStatsShort: bool('Price statistics short numbers', true),
        priceStatsColor: color('Price statistics colour', C.dim),
      },
    },

    tpoVp: {
      title: 'TPO volume profile',
      fields: {
        show: bool('Show Volume Profile', false),
        overlay: bool('Overlay Profile', false, 'Draws the volume profile over the TPO letters instead of beside them.'),
        flipSide: bool('Profile flip side', false),
        stickRight: bool('Profile stick to the right', false),
        opacity: num('Profile opacity', 50, 1, 100, 1),
        type: pick('Volume Profile type', 'Volume profile', VP_TYPES),
        vaHollow: bool('VA Hollow', true),
        vaHollowColor: color('VA hollow colour', C.vwap),
        outsideVaHollow: bool('Outside VA Hollow', true),
        outsideVaHollowColor: color('Outside VA hollow colour', C.faint),
        showPoc: bool('Show VP POC', true),
        pocColor: color('VP POC colour', '#cf4a45'),
        textType: pick('Profile Text type', 'Volume', VP_TEXT_TYPES),
        autoFontSize: bool('Auto-Font Size', true),
        overrideTextColor: bool('Override Text Color: Volume, Delta +/-', false),
        textColor: color('Profile text colour', C.dim),
        shortNumbers: bool('Profile Text short numbers', true),
        textOppositeSide: bool('Place Text on the opposite side', false),
        deltaOverlay: bool('Delta Overlay', false),
        deltaOverlayType: pick('Delta Overlay type', 'Delta % of Bar', DELTA_OVERLAY_TYPES),
        deltaOverlayNeg: color('Delta Overlay colour -', C.sell),
        deltaOverlayPos: color('Delta Overlay colour +', C.vwap),
        fadeOverlay: bool('Fade overlay, (to white)', false),
        maxWidth: num('Profile max width', 200, 20, 800, 10),
      },
    },

    /* WHICH OF THE TWO STRIPS IS ON BY DEFAULT, and why it is the second one.
     *
     * These shipped the other way round: the volume block under the profile on, the caption above
     * it off. That is not what the reference prints. Beside a profile it puts three lines - the
     * POC, how the TPOs split around it, and the average candle - and nothing else, because those
     * are the three numbers that describe the DISTRIBUTION you are looking at. Total volume and
     * session delta are facts about the day that the pane header and the CVD already carry.
     *
     * Both strips still exist and both are four configurable blocks. Only which one is on out of
     * the box has changed, and a migration moves anyone who never touched them. */
    tpoMp: {
      title: 'TPO MP statistics',
      fields: {
        show: bool('Show MP statistics', false),
        shortNumbers: bool('MP statistics short numbers', true),
        opacity: num('MP statistics Text opacity', 100, 1, 100, 1),
        b1Prefix: text('Block 1 prefix', 'VOL:'),
        b1Type: pick('Block 1 type', 'Total Volume', MP_BLOCK_TYPES),
        b1Override: bool('Block 1 override color', false),
        b1Color: color('Block 1 colour', C.ink),
        b2Type: pick('Block 2 type', 'Total Delta', MP_BLOCK_TYPES),
        b2Prefix: text('Block 2 prefix', 'D:'),
        b2Override: bool('Block 2 override color', false),
        b2Color: color('Block 2 colour', C.ink),
        b3Type: pick('Block 3 type', 'Rotation Factor', MP_BLOCK_TYPES),
        b3Prefix: text('Block 3 prefix', 'R/F:'),
        b3Override: bool('Block 3 override color', false),
        b3Color: color('Block 3 colour', C.ink),
        b4Type: pick('Block 4 type', 'Avg. Candle Range', MP_BLOCK_TYPES, 'Candle Range'),
        b4Prefix: text('Block 4 prefix', 'ACR:'),
        b4Override: bool('Block 4 override color', false),
        b4Color: color('Block 4 colour', C.ink),
      },
    },

    tpoMp2: {
      title: 'TPO MP statistics 2',
      fields: {
        /* OFF, as the reference install has both strips (TPO_ShowSessStats and
           TPO_ShowSessStats2 are false across all twenty-five of his chart tabs).
         *
         * It shipped on here on the argument that "the caption is what names a profile", and on
         * three sessions that is true. On twenty it is sixty lines of small grey text scattered
         * across the plot, each one describing the distribution beneath it in a place the eye
         * has to visit - the loudest thing on a chart whose subject is a shape. A profile is
         * named by where it sits on the time axis; the numbers are one hover away in the
         * readout, and one checkbox away here for anyone who wants them printed. */
        show: bool('Show MP statistics 2', false),
        shortNumbers: bool('MP statistics 2 short numbers', true),
        opacity: num('MP statistics 2 Text opacity', 50, 1, 100, 1),
        b1Prefix: text('Block 1 prefix', 'POC:'),
        b1Type: pick('Block 1 type', 'TPO tPOC', MP_BLOCK_TYPES),
        b1Override: bool('Block 1 override color', false),
        b1Color: color('Block 1 colour', C.dim),
        b2Prefix: text('Block 2 prefix', ''),
        b2Type: pick('Block 2 type', 'None', MP_BLOCK_TYPES),
        b2Override: bool('Block 2 override color', false),
        b2Color: color('Block 2 colour', C.dim),
        b3Prefix: text('Block 3 prefix', 'TPOs:'),
        b3Type: pick('Block 3 type', 'TPOs Above/Below tPOC', MP_BLOCK_TYPES),
        b3Override: bool('Block 3 override color', false),
        b3Color: color('Block 3 colour', C.dim),
        b4Prefix: text('Block 4 prefix', '~ACR:'),
        b4Type: pick('Block 4 type', 'Avg. Candle Range', MP_BLOCK_TYPES, 'Candle Range'),
        b4Override: bool('Block 4 override color', false),
        b4Color: color('Block 4 colour', C.dim),
      },
    },
  };
}

/* ============================================================== AUTO-MARKERS */

/**
 * What each level MEANS, in one clause of plain English.
 *
 * "dVAH" is four characters of jargon. Somebody arriving from TradingView has drawn a horizontal
 * line at yesterday's high a thousand times and has never once typed the word VAH, so the panel
 * that offers it has to say what it is - otherwise the honest response to nine unlabelled
 * checkboxes is to tick none of them and leave.
 *
 * The short code stays the row's LABEL, because that is what gets printed on the chart: reading
 * the panel is how you learn to read the marker. The sentence is the hover.
 */
export const MARKER_LEVEL_HELP = {
  open: 'Where the period opened.',
  high: 'The highest price traded in the period.',
  low: 'The lowest price traded in the period.',
  close: 'Where the period closed.',
  vwap: 'Volume-weighted average price across the whole period.',
  eq: 'The midpoint of the period range - halfway between its high and its low.',
  poc: 'Point of control: the price with more volume traded on it than any other.',
  vah: 'Value area high: the top of the band that holds the busiest 68% of the volume.',
  val: 'Value area low: the bottom of that same band.',
};

/**
 * The same thing again in three words, to sit inline beside the code.
 *
 * A sentence under every row is the correct amount of explanation and the wrong shape for it: nine
 * levels became nine hundred pixels of scroll, and a panel you have to scroll to see all of is a
 * panel you cannot compare across. The gloss rides on the label line, the sentence is the hover,
 * and all nine rows fit on one screen the way the reference's do.
 */
export const MARKER_LEVEL_GLOSS = {
  open: 'period open',
  high: 'highest trade',
  low: 'lowest trade',
  close: 'period close',
  vwap: 'volume-weighted average',
  eq: 'midpoint of the range',
  poc: 'busiest price',
  vah: 'top of the value area',
  val: 'bottom of the value area',
};

/** The nine levels every period panel offers, in the reference's own order and casing. */
export const MARKER_LEVELS = [
  { key: 'open', tag: 'Open' },
  { key: 'high', tag: 'High' },
  { key: 'low', tag: 'Low' },
  { key: 'close', tag: 'Close' },
  { key: 'vwap', tag: 'VWap' },
  { key: 'eq', tag: 'EQ' },
  { key: 'poc', tag: 'POC' },
  { key: 'vah', tag: 'VAH' },
  { key: 'val', tag: 'VAL' },
];

/**
 * One period panel: developing day, previous day, week, and so on.
 *
 * Nine levels x (toggle, line colour, label colour) is a lot of fields to type out, so they are
 * generated. They are still real, individually stored fields - the marker renderer reads every one
 * of them, and the audit enumerates the built tree rather than scanning source text, so generating
 * them buys brevity without buying dead controls.
 *
 * @param {string} prefix  level prefix as it appears on the chart: d, pd, w, pw, m, pm
 * @param {string[]} on    which level keys default to enabled, from the owner's install
 */
function periodGroup(title, prefix, lineColor, on, enabled) {
  const fields = {
    enable: bool(`Enable ${title.toLowerCase()}`, enabled !== false),
    color: color('Period colour', lineColor),
    /* OFF, and off does NOT mean the staircase any more - see mrk.lineStart.
     *
     * On, the line is a ray across the whole window - "a dash is a horizontal ray and it goes
     * through my whole left side". A level is furniture; it does not need to cross everything to
     * be read. Off starts every line at one point part way across, so the tags stand in one
     * column and the left half of the chart stays clear.
     *
     * Three looks, and only one of them is right. Where each period began is correct and is not
     * uniform: today starts at today s open and last month starts off the left of the window, so
     * six periods drew six left edges and the tags stepped down the screen. Edge to edge is
     * uniform and is too much - the owner s words on seeing it, "they are all the way to the left",
     * and he is right: a level is furniture, and furniture that crosses the whole window competes
     * with the bars. One column, part of the way across, is uniform AND quiet - which is what
     * "they should all be on the same vertical" asked for.
     *
     * So this switch now means "this period, and only this one, spans the whole chart"; where
     * every line STARTS when it is off is one chart-wide answer. */
    extendLeft: bool('Extend this period across the whole chart', false),
  };
  for (const lv of MARKER_LEVELS) {
    fields[lv.key] = bool(`${prefix}${lv.tag}`, on.includes(lv.key), MARKER_LEVEL_HELP[lv.key]);
    fields[`${lv.key}Line`] = color(`${prefix}${lv.tag} line colour`, lineColor);
    fields[`${lv.key}Label`] = color(`${prefix}${lv.tag} label colour`, lineColor);
    fields[`${lv.key}LabelPos`] = pos(`${prefix}${lv.tag} name tag position`, 'Default',
      ['mrk.labelSide', 'mrk.labelAlign'], `${lv.key}Label`);
    fields[`${lv.key}PricePos`] = pos(`${prefix}${lv.tag} price tag position`, 'Default',
      ['mrk.priceSide', 'mrk.priceAlign'], `${lv.key}Line`);
  }
  fields.lines = bool('Show Lines', true);
  fields.dashed = bool('Dashed', true);
  fields.labels = bool('Show Labels', true);
  /* Bordered, matching the axis price tags - the owner's word after a spell of bare text:
     "the same box around it as on the number, so they match." Same fill, same hairline in the
     level's colour, same ink. */
  fields.labelsBordered = bool('Labels bordered', true);
  /* Label only, by default. The reference's boxes read "dVAH" and "dPOC" - the price is already
     on the axis the line points at, and printing it inside the box doubles the box's width for
     information the eye can take from two centimetres away. */
  fields.prices = bool('Show Prices', false);
  fields.pricesBordered = bool('Prices bordered', true);
  return { title, fields, prefix };
}

function markerGroups() {
  return {
    mrk: {
      title: 'Auto-Markers',
      fields: {
        syncDataSource: bool('Sync Data Source settings from chart', false,
          'Off means markers keep using the chart symbol regardless of any per-indicator source override.'),
        useChartSession: bool('Use chart Session', true),
        onlySession: disPick('Marker use only selected session', 'All sessions', MARKER_SESSIONS,
          'Needs more than one session split. The session model has a single session, so every '
          + 'level already belongs to it - sessions 2 to 4 do not exist until a split is '
          + 'configured.'),
        /* 11px square boxes, not 13px rounded ones. The reference draws a marker as a hairline
           rectangle the height of its own text - the label reads as part of the chart furniture
           rather than as a designed badge sitting on top of it. */
        /* 13 and rounded, which is what the reference install actually runs - its own settings
           panel reads "Markers font size 13" and "All markers with Rounded Borders" ticked. An
           earlier note here asserted 11 and square on the strength of a look at a chart rather
           than at the panel, and this tool is measured against that one. */
        fontSize: num('Markers font size', 13, 7, 28, 1),
        roundedBorders: bool('All markers with Rounded Borders', true),
        /* WHAT A LEVEL LINE IS MADE OF, which every period has been drawing at one hard-coded
           four-on-four-off and no way to change. The reference terminal draws a finer dot, and
           the difference is not cosmetic on a chart carrying nine of these: a dash reads as a
           drawn object and a dot reads as a rule, which is what a level is. Per period there is
           still a Dashed switch - this is what "dashed" MEANS when it is on. */
        lineStyle: dashPick('Line style', 'Dotted',
          'The pattern every period draws with while its own Dashed switch is on.'),
        /* WHERE EVERY LINE STARTS, in one place. See the note on extendLeft. */
        lineStart: pick('Where the lines start', 'The same point on every line',
          ['The same point on every line', 'Where each period began'],
          'Every line runs the full width of the pane, left edge to axis, with the plates docked at the axis. Where each period began starts each line at its own period instead - truer to what a level is, and the left edges step down the screen.'),
        rendering: pick('Marker rendering', 'Above Chart', MARKER_RENDERING),
        /* THE DEFAULT EVERY LEVEL FOLLOWS until it is told otherwise. Fifty-four labels and
           fifty-four prices is the right amount of control and the wrong amount of work: almost
           everybody wants one answer for the whole chart, and the handful who want dPOC on the
           left want it for dPOC only. So these two decide it for everything, and a level's own
           grid overrides them - see the position control on each level row. */
        /* THE LEFT END, and this one has been round the houses. Tried at the right, against the
           scale, on the strength of the pairing it makes with the price tag - and seen on a real
           chart it was wrong: "the label daily POC is on the right side now, it is not like it was
           before when it was correct". The price axis and its tags are already there; the left end
           of a level line is empty on every chart, which is why it is where the tag goes.
           THEN THE COLUMN (21i..21m: the tag rode the dash's left tip, which stands at a fixed
           share of the plot) - and panning slid the tags along the chart, because the tip is a
           place on the SCREEN, not on the bars. Then LAST CANDLE (21y: "they should stay glued
           to the last candle positions so they don't move with me") shipped, and 21z.3 anchored
           it to the dash tip so it could not detach.
           BACK TO THE LEFT END (21z.37, owner: the labels "like daily POC... don't sit on the
           upper left edge of the dashed line... they got glitched again"). The reading he wants
           is the classic one: the name at the level's OWN START, above the line - a table of
           levels down the left edge, not plates glued to wherever the newest candle is. */
        labelSide: pick('Name tags sit at the', 'Left end', MARKER_LABEL_SIDES,
          'Where on the chart the tag is attached to. The line stops where its tag starts either '
          + 'way, so the two never overprint. Left end puts the tag on the line\'s start cap, '
          + 'above the dash. Last candle glues the tag to the newest bar - it pans with it and '
          + 'docks at the frame when the candle sinks under the axis. Right end docks it against '
          + 'the price axis.'),
        labelAlign: pick('Name tags sit', 'Above the line', MARKER_LABEL_ALIGNS,
          'Above and below clear the line so it runs unbroken past the text; on the line puts the '
          + 'tag astride it, which is tighter and reads better when levels are far apart.'),
        /* THE MARKER VALUE AREA'S OWN PERCENTAGE.
         *
         * It used to read `va.vaPerc`, which is the FOOTPRINT's - the per-bar value area that
         * dims the cluster rows. So changing how a single bar is shaded silently moved yesterday's
         * VAH, and there was no way to set one without setting the other. They are different
         * measurements over different windows that happen to share a name.
         *
         * It is also the one number in this feature that cannot be derived. Every open, high and
         * low we compute matches the reference terminal to the cent, and the POC matches to a
         * tenth once the profile is measured on the instrument's own grid - but the value-area
         * EDGES depend on a percentage each tool picks for itself, and a band an eighth of a
         * percent wider walks to a different row. So it is a control, with the market-profile
         * canon as its default and the reason to move it written down. */
        /* MEASURED, 60, and this is the number the whole feature turns on.
         *
         * 2026-08-24: the reference terminal's own window was captured (tools/capture-exo.ps1)
         * while it drew BTCUSD Bybit, and its markers read pdVAH 77,093 - the PREVIOUS day, so a
         * completed number that cannot move while it is being compared. Its own tape for that day
         * (C:/Exocharts/dao/raw/bybit/BTCUSD/20260823.exo) run through valueAreaOf gives:
         *
         *     60%  ->  77,092      68%  ->  77,179
         *
         * eighty-six dollars apart, and 60 is the one that lands. Its store agrees: four of his
         * twenty-five chart instances carry `VAPerc` 60 and the rest the shipped 68, so the chart
         * he compares against is one of the four - the percentage is per chart there, not global.
         *
         * The same 60 reproduces the DEVELOPING day in the same capture to the dollar, POC and
         * both edges at once: dPOC 76,991 / dVAH 77,383 / dVAL 76,859 against 76,991 / 77,381 /
         * 76,859 here. Gate: `npm run verify:va`.
         *
         * This replaces two earlier readings, and why they were wrong is the useful part. 68 was
         * kept as "the market-profile convention" - it is the convention, and it is not what this
         * install is set to. 45 came from a day whose tape had a nine-hour hole in it, which is
         * the measurement this feature now refuses to make. Neither was taken against a level
         * that had stopped moving. */
        vaPercent: num('Value area percentage', 60, 20, 95, 0.5,
          'How much of the period’s volume the value area holds. 60 is what Exocharts is set '
          + 'to on the chart these levels are measured against - matched on a '
          + 'completed day, POC and both edges at once. 68 is the market-profile convention and '
          + 'sits about eighty dollars higher at the upper edge; the lower edge barely moves, '
          + 'because a heavy row pins it.'),
        /* OFF, and the reason is worth writing down because it was briefly ON.
         *
         * The market-profile canon compares the PAIR of rows beyond each edge and takes the
         * bigger pair whole. It is implemented and offered. It is not the default, because the
         * default is whatever matches the terminal this is measured against, and one row at a
         * time is what does: 77,578.0 against a screenshot's 77,579, and 75,875.0 against its
         * 75,873.
         *
         * It was switched on for a while on the strength of numbers read out loud rather than
         * captured - and those turned out to disagree with the screenshot on a COMPLETED day's
         * VAH, which cannot move. A value that cannot have changed and did is the tell that the
         * two readings are not the same moment, and nothing should be tuned to them. */
        vaPairs: bool('Grow the value area two rows at a time', false,
          'The market-profile method compares the pair of rows above the value area against the '
          + 'pair below and takes the bigger pair whole. One row at a time is the default here '
          + 'because it is what matches Exocharts level for level.'),
        priceSide: pick('Price tags sit at the', 'Right end', MARKER_LABEL_SIDES),
        priceAlign: pick('Price tags sit', 'Below the line', MARKER_LABEL_ALIGNS,
          'Below by default, so a level showing both its name and its price puts one above the '
          + 'line and one under it instead of stacking them.'),
        /* OFF: the chart already draws its own last-price line and axis pill; the markers
           module drawing a second one put a white dashed stranger on every chart ("remove the
           white line") - it stays available for anyone who wants the marker-styled one. */
        lastPrice: bool('Show Last price', false),
        lastPriceColor: color('Last price colour', C.ink),
        lastPriceLine: bool('Show line', true),
        lastPriceDashed: bool('Dashed', true),
        lastPriceExtendLeft: bool('Extend left', true),
        lastPriceChartLabel: bool('Show Last Price Chart Label', false),
        lastPriceChartLabelBordered: bool('Chart label bordered', false),
        lastPriceAxisLabel: bool('Show Last Price Axis Label', true),
        lastPriceAxisLabelBordered: bool('Axis label bordered', false),
        lastPriceDecimals: pick('Price label decimals', 'Auto', ['Auto', '0', '1', '2', '3', '4', '5', '6', '8'],
          'Auto keeps the venue tick precision, whole numbers on five-figure symbols (BTCUSD 80,955). A number forces that many decimals on the axis, the last-price tag, the crosshair and every price label.'),
        /* THE ROW SIZE EACH FAMILY IS MEASURED ON, in multiples of the instrument's own tick.
         *
         * This is the reference's own reading of its Daily / Weekly / Monthly Tick, and it was
         * two things wrong here. It multiplied the CHART's row height, so "2" meant a dollar on
         * an install whose instrument ticks at fifty cents and twenty dollars on a ten-dollar
         * chart. And it was applied as a ROUNDING after the profile had already been built on the
         * chart's grid - which cannot recover precision, only move a POC off the row it was
         * measured on. Measured against the reference terminal, the day POC came out $210 out on
         * a ten-dollar chart and matches to a tenth on the instrument's grid.
         *
         * Off, at 1, 5 and 10: the day is worth measuring as finely as the data allows, and a
         * month POC quoted to the dollar is a number nobody uses and two orders of magnitude more
         * cells to fetch.
         *
         * DO NOT READ THE REFERENCE'S OWN THREE AS TICK COUNTS AND COPY THEM ACROSS. Its store
         * says `markers_d_multiplier` 2 / `markers_w_multiplier` 4 / `markers_m_multiplier` 10,
         * and 2 of Bybit BTCUSD's real 0.1 tick would be twenty-cent rows - but its markers were
         * captured drawing DOLLAR rows on that instrument (2026-08-23 VAH lands within a dollar
         * on $1 rows and eight out on $0.50 ones, `npm run verify:va`). Its multiplier is over a
         * tick of its own metadata's choosing, not the exchange's. Ours multiplies the finest
         * grid the dataset can serve, which on that instrument is the archive's $1 - so 1 here
         * and 2 there are the same rows, and copying the 2 across would have doubled them. */
        dailyTickSync: bool('Measure day levels on the chart’s row height', false,
          'Off measures them on the instrument’s own grid instead, at the multiple below - '
          + 'which is finer, and does not move when you change how the chart is drawn.'),
        dailyTick: num('Day row size, in instrument ticks', 1, 1, 1000, 1),
        /* NOTHING TO SWITCH: our point of control IS the single heaviest row.
         *
         * The reference offers this because its own POC is the centre of the value area, and ours
         * is not - valueAreaOf picks the heaviest row and walks outward from it, which is what
         * matched the reference terminal to a tenth when it was measured against a screenshot.
         * So both sides of this switch return the same price, on every day tested, by
         * construction. It was a control that could not move a line, with help text describing a
         * smoothing that does not exist here.
         *
         * Shown and explained rather than deleted: somebody who knows the reference will look for
         * it, and "it is already what you are asking for" is the useful answer. */
        dailyRawPoc: disBool('Use Raw POC (day)', false,
          'Already in force: this point of control is the single heaviest row, not the centre of '
          + 'the value area, so there is no smoothing to switch off.'),
        weeklyTickSync: bool('Measure week levels on the chart’s row height', false),
        weeklyTick: num('Week row size, in instrument ticks', 5, 1, 1000, 1),
        weeklyRawPoc: disBool('Use Raw POC (week)', false,
          'Already in force - see the day.'),
        monthlyTickSync: bool('Measure month levels on the chart’s row height', false),
        monthlyTick: num('Month row size, in instrument ticks', 10, 1, 1000, 1),
        monthlyRawPoc: disBool('Use Raw POC (month)', false,
          'Already in force - see the day.'),
      },
    },

    /* WHAT IS ON THE CHART THE FIRST TIME SOMEBODY SWITCHES THIS ON.
     *
     * All six periods used to ship enabled, which is seventeen lines and eight tag columns the
     * moment the master switch is ticked - a wall, not a feature. Somebody arriving from
     * TradingView, where a horizontal line is something you draw one at a time, reads that as
     * noise and switches the whole thing back off.
     *
     * Today and yesterday ship on; the week and the month ship off with their levels chosen and
     * waiting, one switch away on their own page or through the swing preset. Nine lines, which
     * is exactly what the reference terminal draws on the owner's own chart: dOpen dHigh dLow
     * dPOC dVAH dVAL, and pdOpen pdVAH pdVAL. */
    mrkDay: periodGroup('Developing day', 'd', C.day, ['open', 'high', 'low', 'poc', 'vah', 'val']),
    mrkPrevDay: periodGroup('Previous day', 'pd', C.prevDay, ['open', 'high', 'low', 'vah', 'val']),
    mrkWeek: periodGroup('Developing week', 'w', C.week, ['high', 'low', 'vah', 'val'], false),
    mrkPrevWeek: periodGroup('Previous week', 'pw', C.prevWeek, ['open', 'high', 'low'], false),
    mrkMonth: periodGroup('Developing month', 'm', C.month, ['open'], false),
    mrkPrevMonth: periodGroup('Previous month', 'pm', C.prevMonth, ['open', 'high', 'low'], false),
  };
}

/* =============================================================== BIG TRADES */

/**
 * Three separate renderers, as the reference has them, because they answer different questions:
 *
 *   Limit  (passive)  - one large fill against a resting order: someone was WAITING there.
 *   Market (aggressive) - consecutive same-side fills merged into the order that caused them:
 *                         someone CROSSED the spread, and this was the true size of that order.
 *   Live              - the same thing on the streaming tape, drawn as a flow beside the last bar.
 *
 * All three are computed from trade-level data, which the venue archives publish and this project
 * ingests, so none of this is decorative.
 */
function bigTradeGroups() {
  return {
    btLimit: {
      title: 'Big Trades: Limit (passive)',
      fields: {
        show: bool('Show Big Trades (From Limit)', false),
        shape: pick('Shape', 'Circle', BT_SHAPES),
        minRadius: num('Circle Min. radius', 2, 1, 40, 1),
        maxRadius: num('Circle Max. radius', 25, 2, 100, 1),
        hardCap: num('Hard cap', 35, 2, 200, 1),
        sensitivity: num('Primary Auto-Filter Sensitivity', 5, 0, 100, 1,
          'Keep the top N% of the day by size. 0 keeps every print above the dollar filters. '
          + 'Measured over the whole day, so zooming never changes which prints qualify.'),
        sizeBasis: pick('Size scale', 'Day', BT_SIZE_BASIS,
          'What the biggest circle means. Day and Fixed hold still while you zoom; Visible '
          + 'rescales every mark whenever the view moves.'),
        sizeMinUsd: num('Smallest circle at (USD)', 0, 0, 1e9, 1000,
          'Fixed scale only.'),
        sizeMaxUsd: num('Largest circle at (USD)', 2000000, 1000, 1e9, 1000,
          'Fixed scale only. Anything above this draws at the hard cap.'),
        sizeKey: bool('Show size key', false,
          'Three reference circles in the corner, stating what a size is worth.'),
        fillOpacity: num('Fill opacity', 28, 0, 100, 1,
          'The Rekt recipe: a wash inside a solid outline. The outline never fades, so a marker '
          + 'cannot be turned invisible by accident.'),
        sorting: pick('Same Level Sorting', 'Last On Top', BT_SORTING),
        filterBelow: num('Hide orders less than (USD)', 0, 0, 1e9, 1000),
        filterAbove: num('Hide orders greater than (USD)', 0, 0, 1e9, 1000),
        look3d: bool('Enable 3D Look', false),
        body: bool('Body: Buy, Sell', true),
        bodyBuy: color('Body buy', C.buy),
        bodySell: color('Body sell', C.sell),
        border: bool('Border: Buy, Sell, Width', true),
        borderBuy: color('Border buy', C.buyHi),
        borderSell: color('Border sell', C.sellHi),
        borderWidth: num('Border width', 1, 1, 8, 1),
        showText: bool('Text: Buy, Sell, Max. Size', true),
        textBuy: color('Text buy', C.ink),
        textSell: color('Text sell', C.ink),
        textMaxSize: num('Text max size', 50, 6, 200, 1),
        labelContent: pick('Label shows', 'Size + Price', BT_LABEL_CONTENT),
        labelPlace: pick('Label position', 'Left', BT_LABEL_PLACE,
          'Where the caption sits beside its circle. The circle itself never moves.'),
        shortNumbers: bool('Short numbers', true),
        boxBehindText: bool('Box behind text', true),
        backgroundColor: color('Label background color', '#111111'),
        hideTextBelowRadius: num('Hide text if Radius less than', 15, 0, 100, 1),
        smartOverlap: bool('Declutter labels', true,
          'Drop a caption that would print on top of one already drawn. It hides captions only - a '
          + 'circle is never moved off the price it happened at.'),
        smartOverlapDistance: num('Label spacing', 3, 0, 40, 1),
        textPadding: num('Text Padding', 20, 0, 200, 1),
        behindCandles: bool('Behind Candles', false),
        nudgePx: num('Vertical nudge (px)', 0, -100, 100, 1,
          'Zero draws every print exactly on its own price, which is the point of the marker. '
          + 'Anything else moves it off, in pixels that do not change with zoom.'),
        splitHorizontally: num('Split horizontally Buy-Sell', 0, 0, 40, 1,
          'Pixels apart for a buy and a sell at the same instant, so they read as two marks.'),
      },
    },

    btMarket: {
      title: 'Big Trades: Market (reconstructed)',
      fields: {
        show: bool('Show Big Trades (Reconstructed Market)', false),
        shape: pick('Shape', 'Circle', BT_SHAPES),
        minRadius: num('Circle Min. radius', 3, 1, 40, 1),
        /* The Rekt markers' presence: these were 10/15 with near-black bodies, and the owner's
           report was simply "I can't see them". */
        maxRadius: num('Circle Max. radius', 22, 2, 100, 1),
        hardCap: num('Hard cap', 30, 2, 200, 1),
        sensitivity: num('Primary Auto-Filter Sensitivity', 10, 0, 100, 1,
          'Keep the top N% of the day by size. 0 keeps every print above the dollar filters. '
          + 'Measured over the whole day, so zooming never changes which prints qualify.'),
        mergeWindowMs: num('Merge window (ms)', 100, 1, 5000, 10,
          'Consecutive same-side fills inside this window are treated as one aggressive order.'),
        sizeBasis: pick('Size scale', 'Day', BT_SIZE_BASIS,
          'What the biggest circle means. Day and Fixed hold still while you zoom; Visible '
          + 'rescales every mark whenever the view moves.'),
        sizeMinUsd: num('Smallest circle at (USD)', 0, 0, 1e9, 1000,
          'Fixed scale only.'),
        sizeMaxUsd: num('Largest circle at (USD)', 2000000, 1000, 1e9, 1000,
          'Fixed scale only. Anything above this draws at the hard cap.'),
        sizeKey: bool('Show size key', false,
          'Three reference circles in the corner, stating what a size is worth.'),
        fillOpacity: num('Fill opacity', 28, 0, 100, 1,
          'The Rekt recipe: a wash inside a solid outline. The outline never fades, so a marker '
          + 'cannot be turned invisible by accident.'),
        sorting: pick('Same Level Sorting', 'Last On Top', BT_SORTING),
        filterBelow: num('Hide orders less than (USD)', 100000, 0, 1e9, 1000),
        filterAbove: num('Hide orders greater than (USD)', 0, 0, 1e9, 1000),
        look3d: bool('Enable 3D Look', false),
        body: bool('Body: Buy, Sell', true),
        /* The side colours, like Rekt - the dark washes (#1a2b24/#2b1c1b) were invisible on the
           dark ground, which defeats a marker whose entire job is to be seen. */
        bodyBuy: color('Body buy', C.buy),
        bodySell: color('Body sell', C.sell),
        border: bool('Border: Buy, Sell, Width', true),
        borderBuy: color('Border buy', C.buyHi),
        borderSell: color('Border sell', C.sellHi),
        borderWidth: num('Border width', 1, 1, 8, 1),
        showText: bool('Text: Buy, Sell, Max. Size', true),
        textBuy: color('Text buy', C.ink),
        textSell: color('Text sell', C.ink),
        textMaxSize: num('Text max size', 50, 6, 200, 1),
        labelContent: pick('Label shows', 'Size + Price', BT_LABEL_CONTENT),
        labelPlace: pick('Label position', 'Left', BT_LABEL_PLACE,
          'Where the caption sits beside its circle. The circle itself never moves.'),
        shortNumbers: bool('Short numbers', true),
        boxBehindText: bool('Box behind text', true),
        backgroundColor: color('Label background color', '#111111'),
        hideTextBelowRadius: num('Hide text if Radius less than', 12, 0, 100, 1),
        smartOverlap: bool('Declutter labels', true,
          'Drop a caption that would print on top of one already drawn. It hides captions only - a '
          + 'circle is never moved off the price it happened at.'),
        smartOverlapDistance: num('Label spacing', 3, 0, 40, 1),
        textPadding: num('Text Padding', 20, 0, 200, 1),
        behindCandles: bool('Behind Candles', false),
        nudgePx: num('Vertical nudge (px)', 0, -100, 100, 1,
          'Zero draws every print exactly on its own price, which is the point of the marker. '
          + 'Anything else moves it off, in pixels that do not change with zoom.'),
        splitHorizontally: num('Split horizontally Sell-Buy', 0, 0, 40, 1,
          'Pixels apart for a buy and a sell at the same instant, so they read as two marks.'),
      },
    },

    btLive: {
      title: 'Big Trades: Live I',
      fields: {
        show: bool('Show Big Trades (real-time)', false,
          'Reads the same live tape the forming bar is built from.'),
        mergeFills: bool('Merge consecutive fills into one order', true,
          'One aggressive order arrives as a run of fills. Off draws every fill separately, which '
          + 'is the raw tape rather than the orders in it.'),
        mergeWindowMs: num('Merge window (ms)', 100, 1, 5000, 10,
          'Consecutive same-side fills inside this window are treated as one aggressive order.'),
        minRadius: num('Circle Min. radius', 2, 1, 40, 1),
        maxRadius: num('Circle Max. radius', 30, 2, 100, 1),
        hardCap: num('Hard cap', 50, 2, 200, 1),
        /* FIXED here, with a floor under it - which the archive panels do not need and this one
           does. The flow has no day to measure against, only the few seconds in its buffer: on a
           relative scale the largest print of a quiet minute is drawn at the maximum radius, so a
           $3,000 trade came out the size of a $2M sweep. Absolute dollars are the only scale that
           means anything over a window that short, and the floor keeps the panel about big
           trades, which is what the panel is called. */
        sizeBasis: pick('Size scale', 'Fixed (USD)', BT_SIZE_BASIS,
          'Day and Visible both mean the few seconds in the live buffer here, which is too short '
          + 'a window to normalise against. Fixed states the dollars outright.'),
        sizeMinUsd: num('Smallest circle at (USD)', 0, 0, 1e9, 1000, 'Fixed scale only.'),
        sizeMaxUsd: num('Largest circle at (USD)', 2000000, 1000, 1e9, 1000, 'Fixed scale only.'),
        fillOpacity: num('Fill opacity', 28, 0, 100, 1,
          'The Rekt recipe: a wash inside a solid outline. The outline never fades, so a marker '
          + 'cannot be turned invisible by accident.'),
        filterBelow: num('Hide orders less than (USD)', 50000, 0, 1e9, 1000),
        filterAbove: num('Hide orders greater than (USD)', 0, 0, 1e9, 1000),
        look3d: bool('Enable 3D Look', false),
        body: bool('Body: Buy, Sell', true),
        bodyBuy: color('Body buy', C.buy),
        bodySell: color('Body sell', C.sell),
        border: bool('Border: Buy, Sell, Width', true),
        borderBuy: color('Border buy', C.buyHi),
        borderSell: color('Border sell', C.sellHi),
        borderWidth: num('Border width', 1, 1, 8, 1),
        line: bool('Line: Buy, Sell, Width', true),
        lineBuy: color('Line buy', C.buyHi),
        lineSell: color('Line sell', C.sellHi),
        lineWidth: num('Line width', 1, 1, 8, 1),
        showText: bool('Text: Buy, Sell, Max. size', true),
        textBuy: color('Text buy', C.ink),
        textSell: color('Text sell', C.ink),
        textMaxSize: num('Text max size', 70, 6, 200, 1),
        shortNumbers: bool('Short numbers', true),
        boxBehindText: bool('Box behind text', true),
        backgroundColor: color('Label background color', '#111111'),
        hideTextBelowRadius: num('Hide text if Radius less than', 20, 0, 100, 1),
        smartOverlap: bool('Declutter labels', true,
          'Drop a caption that would print on top of one already drawn. It hides captions only - a '
          + 'circle is never moved off the price it happened at.'),
        smartOverlapDistance: num('Label spacing', 3, 0, 40, 1),
        textPadding: num('Text Padding', 30, 0, 200, 1),
      },
    },

    btFlow: {
      title: 'Big Trades: Live II',
      fields: {
        behindCpr: bool('Behind CPR', false),
        keepOffCandles: bool('Keep the flow off the candles', true,
          'A print in the flow is placed by how long ago it arrived, not by when it happened. '
          + 'On, the flow is confined to the empty space after the newest bar - which the chart '
          + 'widens to hold it - so a bubble can never be read as a trade at the time it sits '
          + 'over. Off lets the flow march back across the candles.'),
        timeFlow: bool('Time Flow', true),
        flowSpeed: num('Speed (Steps/s)', 50, 1, 240, 1),
        stepSpacing: num('Step Spacing', 1, 0, 40, 1),
        flowDirection: pick('Flow Direction', 'Right To Left', FLOW_DIRECTIONS),
        anchorToLast: bool('Anchor to the last', true),
        anchorPaddingLeft: num('Padding left', 50, 0, 600, 5),
        drawWindowWidth: num('Draw Window Width', 500, 40, 2000, 10),
        drawWindowPaddingRight: num('Draw Window Padding Right (no-anchor)', 50, 0, 600, 5),
      },
    },
  };
}

/* ====================================================================== CPR */

/**
 * CPR is the right-hand composite profile. It answers "where is the volume in the period I care
 * about", independent of the bar interval on the chart.
 *
 * Its periods over traded volume - visible range, session, day, week, month - are computed from
 * the same cells the footprint uses. Live DOM is a different animal: it needs a streaming order
 * book, which this project does not yet subscribe to, so those rows are shown, explained and
 * disabled rather than left to look functional.
 */
const DOM_NOTE =
  'Live DOM streams the Bybit order book over SSE. Other venues fall back to traded volume, ' +
  'because only the Bybit book is subscribed.';

function cprGroups() {
  return {
    cprSrc: {
      title: 'CPR data source',
      fields: {
        useChartDataSource: bool('Use Data Source settings from chart', false),
        filterSmall: bool('Filter small trades', false,
          'Trade filters change how bars are aggregated, so they apply to the CPR only when it is ' +
          'rebuilt from the tape, not to precomputed cells.'),
        filterLarge: bool('Filter large trades', false, 'Same constraint as the small-trade filter.'),
        syntheticVolume: bool('Use Synthetic volume', false,
          'Inverse contracts: divide size by price so the profile reads in base coin, not USD contracts.'),
        reconstructMarketOrders: bool('Reconstruct market orders', false,
          'Merges consecutive same-side fills before they are binned, so one order counts once.'),
        useChartAggrPairs: bool('Use same Aggr. Data pairs from chart', false,
          'Aggregated pairs do not apply to DOM, which is per venue by definition.'),
        useChartSession: bool('Use chart Session', true),
        onlySession: disPick('CPR use only selected session', 'All sessions', MARKER_SESSIONS,
          'Needs more than one session split. The session model has a single session, so every '
          + 'level already belongs to it - sessions 2 to 4 do not exist until a split is '
          + 'configured.'),
      },
    },

    cprSettings: {
      title: 'CPR settings',
      fields: {
        /* ON by default, with CPL, because that is the chart the owner actually opens - his own
           reference terminal runs both composite columns and a volume pane, and a new chart that
           arrives without them is one he has to dress every time. */
        show: bool('Show CPR', true),
        /* THE TRADED PROFILE, NOT THE LIVE BOOK, and this is a reversal.
           It was defaulted to Live DOM on the argument that the column exists to BE the order
           book moving. The owner asked for "the CPR that we had before, the old one" - the
           visible-range traded profile this shipped with. A live book is a different instrument
           from a composite of what traded, and the one he reads is the second. Live DOM is one
           pick away for anyone who wants the first. */
        period: pick('Profile period', 'Visible range', CPR_PERIODS,
          'Traded-volume periods come from the chart cells; Live DOM streams the book.'),
        domBarType: pick('DOM bar type', 'DOM Single', DOM_BAR_TYPES),
        /* OFF by default: the column belongs to the chart's price axis.
         *
         * Own-scale makes the ladder readable at any zoom by giving the column its own vertical
         * range - and that is exactly what makes it feel detached: it does not shrink when you
         * zoom out, its rows do not line up with the candles beside them, and a level cannot be
         * read against the price it would actually fill at. On the chart's own scale the book is
         * WHERE IT IS: zoom out and it compresses toward the touch, because that is the truth
         * about a book - the resting orders sit within a fraction of a per cent of price. */
        domOwnScale: bool('DOM uses its own price scale', false,
          'Off, rows sit at the chart price: the ladder lines up with the candles, shrinks as you '
          + 'zoom out and grows as you zoom in, which is what a book overlay is for. On, the '
          + 'loaded depth fills the column height instead - readable at any zoom, but detached '
          + 'from the axis beside it, so it prints its own top and bottom price.'),
        domAccumulate: bool('Accumulate DOM', false,
          'On, each row shows the depth UP TO that price - the curve a taker eats through - rather ' +
          'than the size resting at that one level.'),
        domBid: bool('DOM profile bid, color / gradient', true),
        domBidColor: color('DOM bid colour', C.vwap),
        domBidGradient: color('DOM bid gradient', '#a8c6ff'),
        domAsk: bool('DOM profile ask, color / gradient', true),
        domAskColor: color('DOM ask colour', C.sell),
        domAskGradient: color('DOM ask gradient', '#f2a3a0'),
        domRotateGradient: bool('DOM profile Rotate gradient', false, 'Gradient runs down the row instead of along it.'),
        domTipGradient: bool('DOM profile Tip gradient', false, 'Fades the far end of each row instead of the near one.'),
        domRangeTicks: num('DOM Range (ticks per side)', 10000, 1, 100000, 10,
          'Levels further than this from the spread are dropped before binning.'),
        domShortNumbers: bool('DOM Short numbers', false, 'Applies to the CPR text in every period, DOM included.'),
        textType: pick('Text type', 'Text Single', CPR_TEXT_TYPES),
        /* WHITE NUMBERS, because the column is not where the side is read.
           The figures were tinted green and red by delta, next to candles that are already green
           and red and clusters that are already green and red - three objects saying the same
           thing in the same two colours, and the numbers were the least legible of them. The
           BARS carry the side; the text carries the size. White reads at every row height and
           against every bar colour, and one switch here turns the tinting back on. */
        overrideTextColor: bool('Override Text color', true),
        clusterFilter: bool('Enable Cluster Filter', false),
        filterBy: pick('Filter By', 'Volume', ['Volume', 'Delta', 'Trades']),
        filterThreshold: num('Filter Threshold (USD)', 0, 0, 1e9, 100),
        colorVolume: color('Colour: Volume', C.vwap),
        colorDeltaPos: color('Colour: Delta +', C.buy),
        colorDeltaNeg: color('Colour: Delta -', C.sell),
        filterTextColor: bool('Filter Text Color', true),
        textColorVolume: color('Text colour: Volume', C.ink),
        textColorDeltaPos: color('Text colour: Delta +', C.buyHi),
        textColorDeltaNeg: color('Text colour: Delta -', C.sellHi),
        tickSync: bool('Tick (sync with chart)', true),
        tickMultiplier: num('Tick multiplier', 1, 1, 1000, 1, 'Used when Tick is not synced with the chart.'),
        removeClusterMargin: bool('Remove cluster margin', false),
      },
    },

    cprVaPoc: {
      title: 'CPR VA, POC',
      fields: {
        pocFill: bool('POC fill', false),
        pocBorder: bool('POC border', false),
        pocBorderColor: color('POC border colour', C.buyHi),
        pocBorderWidth: num('POC border width', 1, 1, 8, 1),
        rawPoc: bool('Use Raw POC for CPR', false),
        pocTextCustomColor: bool('POC text custom color', false),
        pocTextColor: color('POC text colour', C.poc),
        showVa: bool('Show VA', false),
        vaLine: bool('VA Line', false),
        vaLineColor: color('VA line colour', C.va),
        outsideVaOpacity: num('Outside VA opacity %', 70, 1, 100, 1),
        vaPerc: num('VA %', 68, 1, 100, 1),
      },
    },

    cprDisplay: {
      title: 'CPR display',
      fields: {
        showOhlcCandle: bool('Show OHLC candle', false, 'Draws the period candle beside the profile.'),
        /* OFF since 21b: the edge line was a grey hairline between the profile and the candles,
           and the owner read it as dirt - "there shouldn't be a line, just the candles". The
           profile's own rows ARE its edge. Anyone who wants the line back can still find the
           switch; installs holding the old default are walked to OFF by a one-shot in app.js. */
        showEdgeLine: bool('Show edge line', false),
        background: bool('Background color', false),
        backgroundColor: color('Background colour', '#10151d'),
        themeOverride: bool('Theme override', true, 'Let the chart theme own the CPR background.'),
        flipSide: bool('Flip side', true),
        /* NINETY, the width the CPL already takes. At fifty the column was too narrow for the
           figures it prints, so they ran out of their own gutter and over the candles beside it -
           "make it more to the left side and not inside of the candles". Drag the seam to change
           it; this is only where a chart starts. */
        width: num('Indicator width', 90, 10, 400, 5),
      },
    },
  };
}

/* ====================================================================== CPL */

/**
 * CPL - the composite profile on the left.
 *
 * The mirror of the CPR, and pointed at a different question. The CPR watches what is happening
 * now; the CPL is where a FINISHED period gets parked so you can trade against it - yesterday's
 * profile, last week's, the one from the day the range broke. `periodsBack` is 1 by default for
 * exactly that reason: 1 is the period BEFORE this one.
 */
function cplGroup() {
  return {
    cpl: {
      title: 'CPL (composite profile left)',
      fields: {
        show: bool('Show CPL', true),        // with CPR - see the note on cprSettings.show
        period: pick('CPL period', 'Day', ['Visible range', 'Day', 'Week', 'Month']),
        periodsBack: num('Periods back', 1, 0, 60, 1,
          '0 is the period in progress; 1 is the one before it, which is the usual reference.'),
        width: num('Indicator width', 90, 20, 400, 5),
        textType: pick('Text type', 'None', CPR_TEXT_TYPES),
        shortNumbers: bool('Short numbers', true),
        /* WHITE, as its own setting (owner, 2026-10-03: the CPL was yellow, it must be white, the
           POC stays yellow). This default used to be C.vwap, which dressed the whole column in
           the VWAP gold so it read as one wide POC. The POC colour below is a separate field and
           is deliberately not moved; changing one must never change the other. */
        color: color('Profile colour', '#ffffff'),
        colorDeltaPos: color('Delta + colour', C.buy),
        colorDeltaNeg: color('Delta - colour', C.sell),
        textColor: color('Text colour', C.ink),
        pocFill: bool('POC fill', true),
        // His install runs CPL_pocBorder true and CPL_VALine false, uniformly across all 25 of his
        // chart tabs, while the RIGHT profile has the border off (CPR_pocBorder false). The two
        // sides are deliberately not symmetric: the left one parks a finished period you trade
        // against, so its POC is outlined and its VA lines stay out of the way.
        pocBorder: bool('POC border', true),
        pocColor: color('POC colour', '#fff978'),
        rawPoc: bool('Use Raw POC', false),
        showVa: bool('Show VA', true),
        vaLine: bool('VA lines', false),
        vaLineColor: color('VA line colour', C.va),
        outsideVaOpacity: num('Outside VA opacity %', 55, 1, 100, 1),
        vaPerc: num('VA %', 68, 1, 100, 1),
        showOhlcCandle: bool('Show period OHLC candle', false),
        /* OFF since 21b, for the same reason the CPR's is: a grey line standing between the
           profile and the bars read as an artifact, not as a feature. See the cprDisplay note. */
        showEdgeLine: bool('Show edge line', false),
        removeClusterMargin: bool('Remove row margin', false),
      },
    },
  };
}

/* ================================================================== CLUSTER */

export const CLUSTER_CALC_MODES = ['Volume based', 'Delta based'];
export const CLUSTER_FILTER_BY = ['Volume', 'Delta', 'Trades'];

/**
 * The cluster page.
 *
 * Two ideas here are worth naming because the words are not obvious. CALCULATION MODE decides what
 * a cell's shade means - how much traded there, or how one-sided it was. And the FILTER is not a
 * hide switch: it re-colours the cells that clear a threshold so the size that matters separates
 * itself from the noise, which is the whole reason to look at a footprint rather than a candle.
 */
function clusterGroup() {
  return {
    cluster: {
      title: 'Cluster',
      fields: {
        calcMode: pick('Calculation mode', 'Volume based', CLUSTER_CALC_MODES,
          'Volume based shades a cell by how much traded there; Delta based shades it by how ' +
          'one-sided that trade was.'),
        /* The manual's "Volume cluster shade calculation", which had no control here at all - the
           renderer was reading the BAR WIDTH setting for it. One number was driving both how long
           a profile bar is drawn and how hot a cell is shaded, so neither could be set without
           moving the other, and the pair the reference ships as two controls behaved as one. */
        shadeCalc: pick('Cluster shade calculation', 'Adaptive',
          ['Adaptive', 'Current rotation', 'Fixed volume'],
          'Adaptive shades a cell against the candles around it, so heat is comparable across the '
          + 'screen. Current rotation shades it against its own candle, so every candle shows its '
          + 'own hot level.'),
        adaptiveMemory: num('Adaptive memory (candles back)', 50, 1, 1000, 5,
          'How many bars the adaptive scale looks back over. Short memory makes a quiet stretch ' +
          'look busy; long memory makes a busy one look flat.'),
        tintSteps: num('Delta tint steps', 20, 2, 100, 1,
          'Quantises the shade into bands. Continuous shading reads as a gradient; bands read as ' +
          'levels, which is easier to compare across bars.'),
        tintStopPct: num('Delta tint stop %', 95, 10, 100, 1),
        /* Off is the reference's documented model - "the lower the volume, the more the colour
           tends towards a white" - a solid ramp, not a transparency fade. On survives for anyone
           who prefers tinted shadows. */
        fadeToOpacity: bool('Fade to opacity', false,
          'On, weight is carried by transparency. Off, it is carried by the colour itself.'),
        /* The reference's recipe - "the lower the volume, the more the colour tends towards a
           white" - is written for a WHITE chart. Shipped as a constant on a dark one it inverts
           the instrument: every traded level paints a near-white slab and the footprint becomes a
           bright block on a dark pane. On, the low end starts at whatever ground is set and climbs
           toward the side colour, which is the same recipe on either theme. */
        autoLowColor: bool('Low colour follows the chart background', true,
          'On, a quiet cell starts at the chart background and the heat climbs from there. Off, '
          + 'it starts at the Low colour below.'),
        colorLow: color('Delta cluster color Low', '#e8e8e8'),
        /* The manual's "Volume cluster color" - one base colour, singular, against the delta
           cluster's signed pair. It had no control here, and the renderer shaded the volume
           cluster by the sign of the delta instead, which made it a copy of Delta Cluster. */
        volumeColor: color('Volume cluster color', '#7d9bf0',
          'Total volume at a price has no side, so the volume cluster shades one hue by how much '
          + 'traded. The signed pair below belongs to the delta modes.'),
        /* 21z.49: the volume-cluster blue and the signed pair soften with the whole chart -
           #3452d8/#3f74ee both read "too blue" at full heat. Same hues, lighter steps. */
        colorHighNeg: color('Delta cluster color High-', '#e2857f'),
        colorHighPos: color('Delta cluster color High+', '#4fc08d'),
        filterEnable: bool('Enable Cluster Filter', false),
        filterBy: pick('Filter By', 'Volume', CLUSTER_FILTER_BY),
        filterThreshold: num('Filter Threshold (USD)', 500, 0, 1e9, 100),
        filterColorVolume: color('Filter color: Volume', '#7d9bf0'),
        filterColorNeg: color('Filter color: Delta -', '#ef4444'),
        filterColorPos: color('Filter color: Delta +', '#22c55e'),
        /* ON, in white. His words: "make the numbers in the delta clusters white instead of red
           or green."
           
           Off, the ink is chosen per cell - white on most, near-black on the hot ones, and the
           SIDE COLOUR on the modes that leave their cells unpainted, where colour is the only
           thing saying which side a figure belongs to. That last rule is where the red and the
           green come from: measured, 16 of the 32 cluster/text pairings printed side-coloured
           digits. On a footprint the side is already carried by POSITION - bid left of the split,
           ask right of it - so the colour is a second telling of something the layout says, and
           a column of alternating red and green digits is harder to read than a column of white
           ones.
           
           The imbalance marks keep their pair. That colour is the MARK, not the number's side,
           and flattening it would delete the feature. */
        overrideTextColor: bool('Override Cluster Text color', true,
          'One colour for every cluster number instead of a per-cell choice between light, dark '
          + 'and the side colours. Imbalance marks keep their own pair.'),
        textColor: color('Cluster text color', '#ffffff',
          'The heat ramp stops where this colour still clears 3:1 on the hottest cell, so a '
          + 'forced ink can never be a number you cannot read.'),
        /* Boxed Cluster: the native cell treatment. The border is the level's own colour at
           low weight rather than a neutral rule - a grey grid drawn over coloured cells reads as
           a table someone laid on top of the data instead of as the data's own shape. */
        boxBorderColor: color('Boxed cell border', C.bg),
        boxBorderOpacity: num('Boxed cell border strength %', 45, 0, 100, 5),
        removeMargin: bool('Remove cluster margin', false,
          'Off leaves a hairline between rows so they read as separate levels.'),
      },
    },
  };
}

/* ============================================================== APPEARANCE */

/**
 * One switch for the whole look. It lives in the settings tree like everything else, so it is
 * saved, deep-linkable and auditable rather than a special case hidden in a menu.
 */
function appearanceGroup() {
  return {
    appearance: {
      title: 'Appearance',
      fields: {
        minCellPx: num('Auto-fit: minimum cluster height', 3, 1, 40, 1,
          'How small a footprint cell may get before the auto-fit stops widening the view. Low ' +
          'values give a dense 200-300 bar working view; high values give ' +
          'fewer, fatter bars with readable numbers at all times.'),
        chromeTheme: pick('Theme', 'Dark', CHROME_THEME_NAMES,
          'Sets the application chrome only. Buy, sell, POC and VWAP are deliberately left alone: ' +
          'a theme that repaints what buy means is a theme that gets someone hurt. Windows and ' +
          'Windows Classic also change the shape of controls - square corners, system type, inset ' +
          'fields, the dotted focus rectangle - not just their colour.'),
        /* The INTERFACE type, which is a different question from the chart's.
         *
         * chart.font already governs the figures inside the plot - cells, axis, cluster numbers.
         * Nothing governed the chrome, so the toolbar, the settings tree and every dialog were
         * locked at one size on every display. On a 4K panel that is small and on a laptop it is
         * tight, and neither is a preference anyone should have to accept. */
        uiScale: pick('Interface text size', 'Default', ['Compact', 'Default', 'Large', 'Larger'],
          'Scales the type and the control heights across the whole interface. The chart’s own '
          + 'figures are set separately, under Chart › Font.'),
        uiFont: pick('Interface font', 'Plex', ['Plex', 'Inter', 'System', 'Condensed', 'Monospace'],
          'The face used by the toolbar, dialogs and settings. Plex is the product’s own - IBM '
          + 'Plex Sans, chosen for its figures; System hands the chrome back to the operating '
          + 'system.'),
        theme: pick('Appearance', 'TradingView',
          ['TradingView', 'TradingView Light', 'Familiar', 'Own identity', 'Win32'],
          'TradingView is what this tool ships as: flat chrome on a blue-black ground, one blue ' +
          'accent, green and red candles. Familiar matches Exocharts - near-black ' +
          'ground, condensed type. Win32 is a white ground with boxed cluster cells on one ' +
          'cream-to-amber ramp. Layout is the same in all of them.'),
      },
    },
  };
}

/** Everything this half owns, ready to spread into the settings tree. */
export function exoGroups() {
  return { ...tpoGroups(), ...markerGroups(), ...bigTradeGroups(), ...cprGroups(), ...cplGroup(), ...clusterGroup(), ...appearanceGroup() };
}

/* ============================================================ dialog layout */

/**
 * One period panel's rows: enable, the nine levels with their two colours, then the shared rows.
 *
 * `gate` marks every row that only means something while the period is switched on. The dialog
 * dims those and refuses their clicks, so ticking pdHigh on a period whose master switch is off -
 * and then hunting the chart for a line that was never going to be drawn - is not a thing that can
 * happen here. The layout declares the dependency; nothing has to remember it.
 *
 * @param {string} g       settings group id: mrkDay, mrkPrevDay, ...
 * @param {string} prefix  level prefix as it appears on the chart: d, pd, w, pw, m, pm
 * @param {string} title   the period in words, for the master row
 * @param {string[]} order the reference's own level order for this panel
 */
function periodRows(g, prefix, title, head, order, tickRows) {
  const byKey = Object.fromEntries(MARKER_LEVELS.map((l) => [l.key, l.tag]));
  const gate = `${g}.enable`;
  const rows = [
    { row: [gate, `${g}.color`], label: `Show ${title}`,
      help: 'The switch for this whole period, and the colour every one of its levels starts from.' },
    { path: `${g}.extendLeft`, gate, label: 'Give this period the whole width',
      tip: 'On, this period draws edge to edge. Off, it starts where every other line starts - '
        + 'see Where the lines start on the Markers page, which answers it for all six at once.' },
    { head: `${head} - levels`, gate, columns: ['on', 'line', 'ink', 'tag', 'price'] },
  ];
  for (const key of order) {
    rows.push({
      row: [`${g}.${key}`, `${g}.${key}Line`, `${g}.${key}Label`,
        `${g}.${key}LabelPos`, `${g}.${key}PricePos`],
      label: `${prefix}${byKey[key]}`,
      gloss: MARKER_LEVEL_GLOSS[key],
      tip: MARKER_LEVEL_HELP[key],
      gate,
    });
  }
  rows.push(
    { head: 'Lines and labels', gate },
    { row: [`${g}.lines`, `${g}.dashed`], label: 'Show Lines / Dashed', gate },
    { row: [`${g}.labels`, `${g}.labelsBordered`], label: 'Show Labels / Bordered', gate },
    { row: [`${g}.prices`, `${g}.pricesBordered`], label: 'Show Prices / Bordered', gate },
    { head: tickRows.head },
    { note: 'These decide the row size this period’s POC and value area are measured on, '
      + 'and they are shared with the other half of the pair. Finer rows put the POC closer to '
      + 'where it really is and cost more to fetch.' },
    tickRows.sync,
    { path: tickRows.tick, gate: tickRows.sync, gateWhenOn: true },
    tickRows.rawPoc,
  );
  return rows;
}

const DAY_TICKS = { head: 'Precision - shared by Day and Prev. day, and by the whole chart', name: 'Daily', sync: 'mrk.dailyTickSync', tick: 'mrk.dailyTick', rawPoc: 'mrk.dailyRawPoc' };
const WEEK_TICKS = { head: 'Precision - shared by Week and Prev. week', name: 'Weekly', sync: 'mrk.weeklyTickSync', tick: 'mrk.weeklyTick', rawPoc: 'mrk.weeklyRawPoc' };
const MONTH_TICKS = { head: 'Precision - shared by Month and Prev. month', name: 'Monthly', sync: 'mrk.monthlyTickSync', tick: 'mrk.monthlyTick', rawPoc: 'mrk.monthlyRawPoc' };

/* The reference orders the levels slightly differently per panel; kept, because a trader scanning
 * for pdVAH looks in the place it has always been. */
const ORDER_A = ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val'];
const ORDER_B = ['open', 'high', 'low', 'eq', 'close', 'vwap', 'poc', 'vah', 'val'];

/** The six period panels, named the way a chart names them, in the order a trader reads them. */
export const MARKER_PERIODS = [
  { id: 'mrkDay', page: 'Day', title: 'today', head: 'Today', prefix: 'd', order: ORDER_A, ticks: 'DAY' },
  { id: 'mrkPrevDay', page: 'Prev. day', title: 'yesterday', head: 'Yesterday', prefix: 'pd', order: ORDER_B, ticks: 'DAY' },
  { id: 'mrkWeek', page: 'Week', title: 'this week', head: 'This week', prefix: 'w', order: ORDER_B, ticks: 'WEEK' },
  { id: 'mrkPrevWeek', page: 'Prev. week', title: 'last week', head: 'Last week', prefix: 'pw', order: ORDER_B, ticks: 'WEEK' },
  { id: 'mrkMonth', page: 'Month', title: 'this month', head: 'This month', prefix: 'm', order: ORDER_B, ticks: 'MONTH' },
  { id: 'mrkPrevMonth', page: 'Prev. month', title: 'last month', head: 'Last month', prefix: 'pm', order: ORDER_A, ticks: 'MONTH' },
];

const TICKS_BY_ID = { DAY: DAY_TICKS, WEEK: WEEK_TICKS, MONTH: MONTH_TICKS };

const ALL_LEVEL_KEYS = MARKER_LEVELS.map((l) => l.key);

/**
 * Named starting points, because fifty-four checkboxes is not a starting point.
 *
 * Six periods times nine levels is the whole reason this feature reads as work rather than as a
 * feature: everything is possible and nothing is suggested. Somebody who has only ever dragged a
 * horizontal line onto a TradingView chart opens that panel, cannot tell dEQ from dVAH, ticks
 * nothing, and never comes back.
 *
 * So each preset is a complete, opinionated answer to one real question - what should be on my
 * chart if I day-trade / if I swing / if I only care about value - written out level by level
 * rather than left to accumulate from whatever was on before. Applying one is total: every period
 * and every level it does not name is switched OFF, so the chart after the click is the chart the
 * preset describes and not a merge with the last person's experiment.
 *
 * `none` is the exception and the escape hatch: it clears every level and leaves the periods
 * alone, which is what somebody wants when they intend to build their own set by hand.
 */
const PRESET_SETS = {
  intraday: {
    label: 'Day trading - today and yesterday',
    periods: {
      mrkDay: ['open', 'high', 'low', 'poc', 'vah', 'val'],
      mrkPrevDay: ['open', 'high', 'low', 'close', 'poc', 'vah', 'val'],
    },
  },
  swing: {
    label: 'Swing - week and month',
    periods: {
      mrkWeek: ['open', 'high', 'low', 'poc'],
      mrkPrevWeek: ['open', 'high', 'low', 'close', 'poc'],
      mrkMonth: ['open', 'high', 'low'],
      mrkPrevMonth: ['open', 'high', 'low', 'close'],
    },
  },
  value: {
    label: 'Value areas only - POC, VAH, VAL',
    periods: {
      mrkDay: ['poc', 'vah', 'val'],
      mrkPrevDay: ['poc', 'vah', 'val'],
      mrkWeek: ['poc', 'vah', 'val'],
    },
  },
  all: {
    label: 'Everything on',
    periods: Object.fromEntries(MARKER_PERIODS.map((p) => [p.id, ALL_LEVEL_KEYS])),
  },
  none: { label: 'Clear every level', periods: {}, keepPeriods: true, keepShow: true },
};

/** The presets a menu or a panel can offer: id and the words on the button. */
export const MARKER_PRESETS = Object.entries(PRESET_SETS).map(([id, p]) => ({ id, label: p.label }));

/* WHERE EVERY LINE STARTS, answered once for all six periods.
 *
 * Each period owns a switch for this, and it has to: somebody who wants last month to stop
 * where last month stopped should be able to say so. But the setting people actually reach for
 * is the one that applies to all of them, and reaching it meant opening six pages and finding
 * the same row on each. Miss one and the chart shows the failure mode this feature has: today
 * starting mid-screen, yesterday further left, the week further still - a staircase of six left
 * edges where the eye wants one column of tags against one edge.
 *
 * Two buttons, and the per-period switches still say what each period is doing. */
const SPAN_SETS = {
  column: { label: 'One column, part way across', on: false, start: 'The same point on every line' },
  full: { label: 'Every line spans the whole chart', on: true },
  period: { label: 'Each line starts where its period began', on: false, start: 'Where each period began' },
};

/** The line-span choices a panel can offer: id and the words on the button. */
export const MARKER_SPANS = Object.entries(SPAN_SETS).map(([id, s]) => ({ id, label: s.label }));

/** A span choice as settings paths, the same shape a preset takes. */
export function markerSpanValues(id) {
  const set = SPAN_SETS[id];
  if (!set) return null;
  const out = {};
  for (const p of MARKER_PERIODS) out[`${p.id}.extendLeft`] = set.on;
  if (set.start) out['mrk.lineStart'] = set.start;
  return out;
}

/**
 * EVERY BUTTON THE MARKER PAGES CARRY, answered in one place.
 *
 * The two dialogs that render these pages - the settings browser and the indicator window -
 * each had their own copy of "if the action starts with mrkPreset". A third kind of button
 * therefore meant remembering to add it twice, and the one that gets forgotten is a control
 * that renders, depresses and does nothing through whichever door was missed.
 *
 * @returns {Record<string, boolean>|null} settings path -> value, or null for an action that is
 *   not one of these - which the caller passes on to its host.
 */
/**
 * PUT EVERY TAG BACK, which is a thing that has to be reachable without a migration.
 *
 * A level can carry its own position - one of six - and a stray click on one of the little
 * position grids leaves that level pointing somewhere else for good. There are a hundred and
 * eight of those grids and nothing says which have been touched, so "the labels are on the right
 * and now on the left, can you reset it" is a question the panel should be able to answer itself.
 *
 * Total: the chart-wide answer goes back to the shipped one and every override goes back to
 * Default, which means "follow the chart".
 */
export function markerTagReset() {
  const out = {
    'mrk.labelSide': 'Left end',
    'mrk.labelAlign': 'On the line',
    'mrk.priceSide': 'Right end',
    'mrk.priceAlign': 'Below the line',
  };
  for (const p of MARKER_PERIODS) {
    for (const key of ALL_LEVEL_KEYS) {
      out[`${p.id}.${key}LabelPos`] = 'Default';
      out[`${p.id}.${key}PricePos`] = 'Default';
    }
  }
  return out;
}

/**
 * A PERIOD'S COLOUR, applied to the levels that were still following it.
 *
 * The swatch beside "Show today" did nothing at all. Every one of the nine levels carries its own
 * line colour and its own label colour, all nine initialised to the period colour, and the
 * renderer reads the level's copy first - so the period colour was a control that could never
 * change a pixel. Nine levels times two colours times six periods is a hundred and eight swatches
 * with a dead one sitting above each set of them.
 *
 * It is a DEFAULT, so it behaves like one: levels still holding the old period colour follow the
 * new one, and a level somebody has coloured by hand keeps what they chose. That is the rule
 * everywhere else in this tree, and it is the one a reader assumes without being told.
 *
 * PREV IS PASSED IN, not read back. The colour control PREVIEWS while the picker is open - it
 * writes the tree and repaints so a colour can be judged against the chart - so by the time the
 * commit lands, the old value is long gone from the field. The caller captures it when the
 * control is built, which is the last moment it is still true.
 *
 * @param {object} S     the settings tree
 * @param {string} group a marker period group id
 * @param {string} next  the colour being committed
 * @param {string} prev  what the period colour was before the picker opened
 * @returns {Record<string, string>|null} settings path -> colour, or null when it does not apply
 */
export function markerColorFollowers(S, group, next, prev) {
  if (!/^mrk(Day|PrevDay|Week|PrevWeek|Month|PrevMonth)$/.test(group || '')) return null;
  const g = S && S[group];
  if (!g || !g.fields || !prev || prev === next) return null;
  const out = {};
  for (const key of ALL_LEVEL_KEYS) {
    for (const suffix of ['Line', 'Label']) {
      const f = g.fields[`${key}${suffix}`];
      if (f && f.value === prev) out[`${group}.${key}${suffix}`] = next;
    }
  }
  return Object.keys(out).length ? out : null;
}

export function markerActionValues(action) {
  const a = String(action || '');
  if (a.startsWith('mrkPreset:')) return markerPresetValues(a.slice('mrkPreset:'.length));
  if (a.startsWith('mrkSpan:')) return markerSpanValues(a.slice('mrkSpan:'.length));
  if (a === 'mrkTagsReset') return markerTagReset();
  return null;
}

/**
 * A preset as a flat map of settings path -> value, so the caller writes it through whatever door
 * it already owns and nothing here needs to know how settings are stored or saved.
 *
 * @returns {Record<string, boolean>|null} null for an id that does not exist
 */
/**
 * ONE KNOB FOR THE SIZE OF THE MARKS, because that is the sentence people say.
 *
 * The precise controls are three numbers per panel - minimum radius, maximum radius, hard cap -
 * and they are the right controls to HAVE and the wrong ones to reach for when the marks are
 * simply too small to see. Each preset writes all three, on both archive panels and the live one,
 * so "bigger circles" is one click and still lands on numbers anybody can inspect afterwards.
 *
 * @returns {Record<string, number>|null} null for an id that does not exist
 */
export function bigTradeSizeValues(id) {
  const SETS = {
    btSmall: { min: 2, max: 12, cap: 18, liveMax: 16, liveCap: 24 },
    btMedium: { min: 3, max: 22, cap: 30, liveMax: 30, liveCap: 50 },
    btLarge: { min: 4, max: 34, cap: 46, liveMax: 44, liveCap: 70 },
  };
  const set = SETS[id];
  if (!set) return null;
  return {
    'btLimit.minRadius': set.min, 'btLimit.maxRadius': set.max, 'btLimit.hardCap': set.cap,
    'btMarket.minRadius': set.min, 'btMarket.maxRadius': set.max, 'btMarket.hardCap': set.cap,
    'btLive.minRadius': set.min, 'btLive.maxRadius': set.liveMax, 'btLive.hardCap': set.liveCap,
  };
}

export function markerPresetValues(id) {
  const preset = PRESET_SETS[id];
  if (!preset) return null;
  const out = {};
  if (!preset.keepShow) out['markers.show'] = true;
  for (const p of MARKER_PERIODS) {
    const on = preset.periods[p.id] || [];
    if (!preset.keepPeriods) out[`${p.id}.enable`] = on.length > 0;
    for (const key of ALL_LEVEL_KEYS) out[`${p.id}.${key}`] = on.includes(key);
  }
  return out;
}

/**
 * The Auto-Markers pages, built once and used by BOTH doors - the settings browser's tab and the
 * indicator window the gear opens. Two hand-maintained copies of a nine-level panel is two copies
 * that drift, and the one that drifts is always the one the user happened to open.
 *
 * The order is deliberately not the reference's. Theirs opens on "Mrk. Data Source", a page
 * holding one checkbox about syncing a data source - which is the least useful thing in the
 * feature and the first thing a newcomer meets. The switch, the presets and the look come first
 * here; the plumbing is the last page, where plumbing belongs.
 */
export function markerPages() {
  const pages = [
    { id: 'mrkSettings', label: 'Markers', rows: [
      { path: 'markers.show', label: 'Show auto-markers on the chart',
        help: 'The master switch. Everything on the other pages draws only while this is on.' },
      { note: 'Auto-markers draw the levels each period leaves behind - its open, its high and '
        + 'low, where most of its volume traded - and keep redrawing them as new periods form. '
        + 'They are the horizontal lines you would otherwise draw by hand every morning.' },

      { head: 'Start from a preset' },
      { note: 'A preset switches whole periods and their levels on or off in one go. Everything '
        + 'it sets stays editable on the pages below.' },
      { button: 'Day trading - today and yesterday', action: 'mrkPreset:intraday' },
      { button: 'Swing - week and month', action: 'mrkPreset:swing' },
      { button: 'Value areas only - POC, VAH, VAL', action: 'mrkPreset:value' },
      { button: 'Everything on', action: 'mrkPreset:all' },
      { button: 'Clear every level', action: 'mrkPreset:none' },

      { head: 'Where the lines start' },
      { note: 'One column keeps every tag on the same vertical. Whole chart gives the widest reading; period start places each tag where its period began, which steps them down the screen.' },
      { button: 'One column, part way across', action: 'mrkSpan:column' },
      { button: 'Every line spans the whole chart', action: 'mrkSpan:full' },
      { button: 'Each line starts where its period began', action: 'mrkSpan:period' },
      'mrk.lineStart',

      { head: 'How they are drawn' },
      'mrk.lineStyle',
      'mrk.fontSize',
      'mrk.roundedBorders',
      'mrk.rendering',
      { head: 'Where the tags sit' },
      { note: 'Every level follows these until you give it its own answer - the little grid on '
        + 'each level row, where a hollow cell means "following this" and a solid one means '
        + '"set here". Clicking a level’s lit cell hands it back.' },
      'mrk.labelSide',
      'mrk.labelAlign',
      { note: 'Puts every level back to following the two settings above, clearing any position set on an individual level.' },
      { button: 'Put every tag back where it started', action: 'mrkTagsReset' },

      { head: 'Price tags' },
      { note: 'A level’s price is drawn on the chart only while that period’s Show Prices is on, which is off by default - the number already sits on the scale beside its line. These two settings place it when you do want it on the chart.' },
      'mrk.priceSide',
      'mrk.priceAlign',
    ] },

    { id: 'mrkLast', label: 'Last price', rows: [
      { note: 'The chart already draws its own last-price line and axis tag. This is the '
        + 'marker-styled one, off by default so the two do not sit on top of each other.' },
      { row: ['mrk.lastPrice', 'mrk.lastPriceColor'], label: 'Show Last price' },
      { row: ['mrk.lastPriceLine', 'mrk.lastPriceDashed'], label: 'Show line / Dashed', gate: 'mrk.lastPrice' },
      { path: 'mrk.lastPriceExtendLeft', gate: 'mrk.lastPrice' },
      { row: ['mrk.lastPriceChartLabel', 'mrk.lastPriceChartLabelBordered'], label: 'Show Last Price Chart Label / Bordered', gate: 'mrk.lastPrice' },
      { row: ['mrk.lastPriceAxisLabel', 'mrk.lastPriceAxisLabelBordered'], label: 'Show Last Price Axis Label / Bordered', gate: 'mrk.lastPrice' },
      { path: 'mrk.lastPriceDecimals', label: 'Price label decimals' },
    ] },
  ];

  for (const p of MARKER_PERIODS) {
    pages.push({ id: p.id, label: p.page, rows: periodRows(p.id, p.prefix, p.title, p.head, p.order, TICKS_BY_ID[p.ticks]) });
  }

  pages.push({ id: 'mrkSource', label: 'Session, source', star: true, rows: [
    { head: 'Data source' },
    { note: 'Markers read the chart’s own symbol, venue and tick unless this is turned on.' },
    'mrk.syncDataSource',

    { head: 'Session' },
    { note: 'A day has to start somewhere, and where it starts decides what "yesterday’s high" '
      + 'is. These are the CHART’s - the same boundary session CVD, the TPO splits and the grid’s '
      + 'day lines are cut on - so a level here and a profile there can never disagree about '
      + 'which day they are describing.' },
    /* The reference puts a "Manage Sessions" button here that navigates to another panel. In an
       indicator window there is no other panel to navigate to, and the button did nothing at all:
       it called an action only the settings browser answers. The two controls it was a doorway to
       are two rows, so they are two rows. */
    'data.session',
    'data.chartTimezone',
    'mrk.useChartSession',
    'mrk.onlySession',
  ] });

  return pages;
}

export const EXO_TABS = [
  { id: 'cpr', label: 'CPR' },
  { id: 'big', label: 'Big Trades' },
  { id: 'markers', label: 'Auto-Markers' },
  { id: 'tpo', label: 'TPO' },
];

export const EXO_PAGES = {
  cpl: [
    { id: 'cplData', label: 'CPL Data Source', star: true, rows: [
      { infoSource: true },
      { note: 'The CPL reads the same bars as the chart, but its period is independent.' },
      'cpl.show',
      'cpl.period',
      'cpl.periodsBack',
    ] },
    { id: 'cplSettings', label: 'CPL Settings', rows: [
      { head: 'The column' },
      'cpl.width',
      { head: 'The numbers in it' },
      'cpl.textType',
      'cpl.shortNumbers',
      { row: ['cpl.color', 'cpl.colorDeltaPos', 'cpl.colorDeltaNeg'], label: 'Color: Volume, Delta +/-' },
      'cpl.textColor',
      { head: 'Edges and rows' },
      'cpl.showEdgeLine',
      'cpl.removeClusterMargin',
      'cpl.showOhlcCandle',
    ] },
    { id: 'cplVaPoc', label: 'VA, POC', rows: [
      { head: 'The point of control' },
      { row: ['cpl.pocFill', 'cpl.pocColor'], label: 'POC fill' },
      'cpl.pocBorder',
      'cpl.rawPoc',
      { head: 'The value area' },
      'cpl.showVa',
      { row: ['cpl.vaLine', 'cpl.vaLineColor'], label: 'VA lines' },
      'cpl.outsideVaOpacity',
      'cpl.vaPerc',
    ] },
  ],

  tpo: [
    { id: 'tpoSettings', label: 'TPO Settings', rows: [
      { head: 'The profile' },
      { path: 'tpo.show', label: 'Enable TPO (Time Price Opportunity)' },
      'tpo.chartMode',
      'tpoSet.ticksPerBarMult',
      'tpoSet.widthMultiplier',
      { path: 'tpo.periodMinutes', label: 'TPO period (minutes)' },
      'tpoSet.lookBackSessions',
      { head: 'Type sizes' },
      'tpoSet.fontLabels',
      'tpoSet.fontInfoLabels',
      'tpoSet.fontRangeText',
      { head: 'Marks on the profile' },
      { row: ['tpoSet.openArrow', 'tpoSet.openArrowCluster', 'tpoSet.openArrowColor'], label: 'Open Arrow, Cluster' },
      { row: ['tpoSet.closeArrow', 'tpoSet.closeArrowCluster', 'tpoSet.closeArrowColor'], label: 'Close Arrow, Cluster' },
      { row: ['tpoSet.showProfileCandle', 'tpoSet.profileCandleColor'], label: 'Show Profile Candle' },
      'tpoSet.leftPadding',
      'tpoSet.showTicksMultTop',
      'tpoSet.showWidthMultChart',
    ] },

    { id: 'tpoBlocks', label: 'Blocks, Letters', rows: [
      { head: 'The blocks' },
      'tpoBlocks.showLetters',
      { row: ['tpoBlocks.expandBlocks', 'tpoBlocks.expandLetters'], label: 'Expand Blocks, Letters' },
      'tpoBlocks.colorMode',
      'tpoBlocks.profileOpacity',
      { row: ['tpoBlocks.useMonoColor', 'tpoBlocks.monoColor', 'tpoBlocks.outsideVaColor'], label: 'TPO Mono color, outside VA color' },
      { head: 'The letters' },
      'tpoBlocks.letterColorMode',
      { row: ['tpoBlocks.letterVaColor', 'tpoBlocks.letterOutsideVaColor'], label: 'TPO Lettr VA, Outside VA Color' },
      'tpoBlocks.letterOpacity',
      'tpoBlocks.minFontForLetters',
      'tpoBlocks.letterWidthRatio',
      'tpoBlocks.letterHeightRatio',
      { head: 'Fading' },
      'tpoBlocks.clusterFading',
      'tpoBlocks.fadingMode',
      'tpoBlocks.fadingAlgo',
      'tpoBlocks.fadingMax',
      { head: 'The heat map' },
      { row: ['tpoBlocks.heat1', 'tpoBlocks.heat2'], label: 'TPO HeatMap colors 1-2' },
      { row: ['tpoBlocks.heat34', 'tpoBlocks.heat3', 'tpoBlocks.heat4'], label: 'TPO HeatMap colors 3-4' },
      'tpoBlocks.heatInterpolation',
      'tpoBlocks.continuousHeatMap',
    ] },

    { id: 'tpoSession', label: 'Session Split', rows: [
      { path: 'tpo.splitBy', label: 'Session Split Mode' },
      'tpoSess.showSessionNames',
      { head: 'SESSION 1 - UTC:' },
      { note: 'Using colors from TPO Settings' },
      { head: 'SESSION 2:' },
      { row: ['tpoSess.s2Override', 'tpoSess.s2Color'], label: 'Override TPO, outside VA color' },
      { head: 'SESSION 3:' },
      { row: ['tpoSess.s3Override', 'tpoSess.s3Color'], label: 'Override TPO, outside VA color' },
      { head: 'SESSION 4:' },
      { row: ['tpoSess.s4Override', 'tpoSess.s4Color'], label: 'Override TPO, outside VA color' },
    ] },

    { id: 'tpoVa', label: 'Value Area', rows: [
      { head: 'The value area' },
      'tpoVa.showVa',
      'tpoVa.useVolumeForVa',
      { path: 'tpo.vaPerc', label: 'TPO VA %' },
      { head: 'Its lines and shading' },
      'tpoVa.showVaLines',
      { row: ['tpoVa.vaLineColor', 'tpoVa.vaLineWidth'], label: 'VA Line Color, Width' },
      'tpoVa.showVaArea',
      'tpoVa.showVaRangeText',
      'tpoVa.vaFillUntilNext',
      'tpoVa.vaNakedExtend',
    ] },

    { id: 'tpoPoc', label: 'POC', rows: [
      { head: 'Time POC' },
      'tpoPoc.timePoc',
      { row: ['tpoPoc.timePocRay', 'tpoPoc.timePocColor'], label: 'Time POC Ray' },
      { row: ['tpoPoc.timePocRayAutoWidth', 'tpoPoc.timePocRayWidth'], label: 'Time POC Ray auto-width' },
      { row: ['tpoPoc.timePocLetterColor', 'tpoPoc.timePocLetterColorValue'], label: 'Time POC TPO Letter custom color' },
      'tpoPoc.timePocPrice',
      'tpoPoc.timePocPrefix',
      { head: 'Volume POC' },
      'tpoPoc.volumePoc',
      { row: ['tpoPoc.volumePocRay', 'tpoPoc.volumePocColor'], label: 'Volume POC Ray' },
      { row: ['tpoPoc.volumePocRayAutoWidth', 'tpoPoc.volumePocRayWidth'], label: 'Volume POC Ray auto-width' },
      { row: ['tpoPoc.volumePocLetterColor', 'tpoPoc.volumePocLetterColorValue'], label: 'Volume POC TPO Letter custom color' },
      'tpoPoc.volumePocPrice',
      'tpoPoc.volumePocPrefix',
      { head: 'Rays and axis labels' },
      'tpoPoc.raysNakedToAxis',
      'tpoPoc.timePocAxisLabel',
      'tpoPoc.volumePocAxisLabel',
    ] },

    { id: 'tpoSingle', label: 'Single Print', rows: [
      { row: ['tpoSingle.show', 'tpoSingle.color'], label: 'Single Print' },
      'tpoSingle.minRows',
      'tpoSingle.onlyFirstRange',
      { row: ['tpoSingle.showRangeText', 'tpoSingle.rangeTextColor', 'tpoSingle.rangeTextSize'], label: 'Show SP range text' },
      'tpoSingle.autoWidth',
      'tpoSingle.nakedExtend',
    ] },

    { id: 'tpoTails', label: 'Buy Tail, Sell Tail', rows: [
      { head: 'Sell tail' },
      'tpoTails.sellTail',
      'tpoTails.stMinRows',
      { row: ['tpoTails.stRange', 'tpoTails.stRangeColor', 'tpoTails.stRangeTextSize'], label: 'ST Price range' },
      'tpoTails.stAutoWidth',
      'tpoTails.stPrefix',
      'tpoTails.stNakedExtend',
      { head: 'Buy tail' },
      'tpoTails.buyTail',
      'tpoTails.btMinRows',
      { row: ['tpoTails.btRange', 'tpoTails.btRangeColor', 'tpoTails.btRangeTextSize'], label: 'BT Price range' },
      'tpoTails.btAutoWidth',
      'tpoTails.btPrefix',
      'tpoTails.btNakedExtend',
    ] },

    { id: 'tpoPoor', label: 'Poor High, Poor Low', rows: [
      { head: 'Poor high' },
      { row: ['tpoPoor.poorHigh', 'tpoPoor.poorHighColor'], label: 'Poor High' },
      'tpoPoor.phMinBlocks',
      { row: ['tpoPoor.phRange', 'tpoPoor.phRangeColor', 'tpoPoor.phRangeTextSize'], label: 'PH Price range' },
      'tpoPoor.phAutoWidth',
      'tpoPoor.phPrefix',
      'tpoPoor.phNakedExtend',
      { head: 'Poor low' },
      { row: ['tpoPoor.poorLow', 'tpoPoor.poorLowColor'], label: 'Poor Low' },
      'tpoPoor.plMinBlocks',
      { row: ['tpoPoor.plRange', 'tpoPoor.plRangeColor', 'tpoPoor.plRangeTextSize'], label: 'PL Price range' },
      'tpoPoor.plAutoWidth',
      'tpoPoor.plPrefix',
      'tpoPoor.plNakedExtend',
    ] },

    { id: 'tpoIb', label: 'Initial Balance, Stats', rows: [
      { head: 'The initial balance' },
      { row: ['tpoIb.show', 'tpoIb.color'], label: 'Initial Balance' },
      'tpoIb.candles',
      'tpoIb.showLines',
      'tpoIb.showArea',
      'tpoIb.rangeText',
      'tpoIb.fillUntilNext',
      'tpoIb.nakedExtend',
      { head: 'The statistics column' },
      { row: ['tpoIb.priceStats', 'tpoIb.priceStatsColor'], label: 'Price statistics (left col.)' },
      'tpoIb.priceStatsFormat',
      'tpoIb.priceStatsShort',
    ] },

    { id: 'tpoVp', label: 'Volume Profile', rows: [
      { head: 'Where it sits' },
      'tpoVp.show',
      'tpoVp.overlay',
      'tpoVp.flipSide',
      'tpoVp.stickRight',
      'tpoVp.opacity',
      { head: 'What it draws' },
      'tpoVp.type',
      { row: ['tpoVp.vaHollow', 'tpoVp.vaHollowColor'], label: 'VA Hollow' },
      { row: ['tpoVp.outsideVaHollow', 'tpoVp.outsideVaHollowColor'], label: 'Outside VA Hollow' },
      { row: ['tpoVp.showPoc', 'tpoVp.pocColor'], label: 'Show VP POC' },
      { head: 'The numbers on it' },
      'tpoVp.textType',
      'tpoVp.autoFontSize',
      { row: ['tpoVp.overrideTextColor', 'tpoVp.textColor'], label: 'Override Text Color: Volume, Delta +/-' },
      'tpoVp.shortNumbers',
      'tpoVp.textOppositeSide',
      { head: 'The delta overlay' },
      'tpoVp.deltaOverlay',
      'tpoVp.deltaOverlayType',
      { row: ['tpoVp.deltaOverlayNeg', 'tpoVp.deltaOverlayPos'], label: 'Delta Overlay color -, +' },
      'tpoVp.fadeOverlay',
      'tpoVp.maxWidth',
    ] },

    { id: 'tpoMp', label: 'MP Statistics', rows: [
      { head: 'The strip' },
      'tpoMp.show',
      'tpoMp.shortNumbers',
      'tpoMp.opacity',
      { head: 'Block 1' },
      'tpoMp.b1Prefix',
      'tpoMp.b1Type',
      { row: ['tpoMp.b1Override', 'tpoMp.b1Color'], label: 'Override color' },
      { head: 'Block 2' },
      'tpoMp.b2Type',
      'tpoMp.b2Prefix',
      { row: ['tpoMp.b2Override', 'tpoMp.b2Color'], label: 'Override color' },
      { head: 'Block 3' },
      'tpoMp.b3Type',
      'tpoMp.b3Prefix',
      { row: ['tpoMp.b3Override', 'tpoMp.b3Color'], label: 'Override color' },
      { head: 'Block 4' },
      'tpoMp.b4Type',
      'tpoMp.b4Prefix',
      { row: ['tpoMp.b4Override', 'tpoMp.b4Color'], label: 'Override color' },
    ] },

    { id: 'tpoMp2', label: 'MP Statistics 2', rows: [
      { head: 'The strip' },
      'tpoMp2.show',
      'tpoMp2.shortNumbers',
      'tpoMp2.opacity',
      { head: 'Block 1' },
      'tpoMp2.b1Prefix',
      'tpoMp2.b1Type',
      { row: ['tpoMp2.b1Override', 'tpoMp2.b1Color'], label: 'Override color' },
      { head: 'Block 2' },
      'tpoMp2.b2Prefix',
      'tpoMp2.b2Type',
      { row: ['tpoMp2.b2Override', 'tpoMp2.b2Color'], label: 'Override color' },
      { head: 'Block 3' },
      'tpoMp2.b3Prefix',
      'tpoMp2.b3Type',
      { row: ['tpoMp2.b3Override', 'tpoMp2.b3Color'], label: 'Override color' },
      { head: 'Block 4' },
      'tpoMp2.b4Prefix',
      'tpoMp2.b4Type',
      { row: ['tpoMp2.b4Override', 'tpoMp2.b4Color'], label: 'Override color' },
    ] },
  ],

  markers: markerPages(),

  big: [
    { id: 'btLimit', label: 'Big Trades: Limit', rows: [
      { head: 'Limit Orders (passive):' },
      'btLimit.show',
      'btLimit.shape',
      'btLimit.minRadius',
      { row: ['btLimit.maxRadius', 'btLimit.hardCap'], label: 'Circle Max. radius, Hard cap.' },
      'btLimit.sensitivity',
      { head: 'Size' },
      'btLimit.sizeBasis',
      { row: ['btLimit.sizeMinUsd', 'btLimit.sizeMaxUsd'], label: 'Fixed scale: smallest, largest (USD)' },
      'btLimit.sizeKey',
      { note: 'Day and Fixed hold their size while you zoom. Visible rescales with the view.' },
      { head: 'Order' },
      'btLimit.sorting',
      'btLimit.filterBelow',
      'btLimit.filterAbove',
      'btLimit.look3d',
      { row: ['btLimit.body', 'btLimit.bodyBuy', 'btLimit.bodySell'], label: 'Body: Buy, Sell' },
      { row: ['btLimit.border', 'btLimit.borderBuy', 'btLimit.borderSell', 'btLimit.borderWidth'], label: 'Border: Buy, Sell, Width' },
      { row: ['btLimit.showText', 'btLimit.textBuy', 'btLimit.textSell', 'btLimit.textMaxSize'], label: 'Text: Buy, Sell, Max. Size' },
      'btLimit.labelContent',
      'btLimit.labelPlace',
      'btLimit.hideTextBelowRadius',
      { row: ['btLimit.smartOverlap', 'btLimit.smartOverlapDistance'], label: 'Declutter labels, spacing' },
      'btLimit.textPadding',
      { head: 'Placement' },
      'btLimit.behindCandles',
      'btLimit.nudgePx',
      'btLimit.splitHorizontally',
      { note: 'A print is drawn on its own price and its own time. Both of these move it off.' },
      { button: 'Reset to defaults From Limit (passive)', action: 'resetGroup:btLimit' },
    ] },

    { id: 'btMarket', label: 'Big Trades: Market', rows: [
      { head: 'Reconstructed Market Orders (aggressive):' },
      'btMarket.show',
      'btMarket.shape',
      'btMarket.minRadius',
      { row: ['btMarket.maxRadius', 'btMarket.hardCap'], label: 'Circle Max. radius, Hard cap.' },
      'btMarket.sensitivity',
      'btMarket.mergeWindowMs',
      { head: 'Size' },
      'btMarket.sizeBasis',
      { row: ['btMarket.sizeMinUsd', 'btMarket.sizeMaxUsd'], label: 'Fixed scale: smallest, largest (USD)' },
      'btMarket.sizeKey',
      { note: 'Day and Fixed hold their size while you zoom. Visible rescales with the view.' },
      { head: 'Order' },
      'btMarket.sorting',
      'btMarket.filterBelow',
      'btMarket.filterAbove',
      'btMarket.look3d',
      { row: ['btMarket.body', 'btMarket.bodyBuy', 'btMarket.bodySell'], label: 'Body: Buy, Sell' },
      { row: ['btMarket.border', 'btMarket.borderBuy', 'btMarket.borderSell', 'btMarket.borderWidth'], label: 'Border: Buy, Sell, Width' },
      { row: ['btMarket.showText', 'btMarket.textBuy', 'btMarket.textSell', 'btMarket.textMaxSize'], label: 'Text: Buy, Sell, Max. Size' },
      'btMarket.labelContent',
      'btMarket.labelPlace',
      'btMarket.hideTextBelowRadius',
      { row: ['btMarket.smartOverlap', 'btMarket.smartOverlapDistance'], label: 'Declutter labels, spacing' },
      'btMarket.textPadding',
      { head: 'Placement' },
      'btMarket.behindCandles',
      'btMarket.nudgePx',
      'btMarket.splitHorizontally',
      { note: 'A print is drawn on its own price and its own time. Both of these move it off.' },
      { button: 'Reset to defaults Reconstructed Market', action: 'resetGroup:btMarket' },
    ] },

    { id: 'btLive', label: 'Big Trades: Live I', rows: [
      { head: 'Live Trades:' },
      { note: 'Live: By Market or From Limit order types depends on Chart to Data Source config.' },
      'btLive.show',
      { row: ['btLive.mergeFills', 'btLive.mergeWindowMs'], label: 'Merge fills into orders, window' },
      'btLive.minRadius',
      { row: ['btLive.maxRadius', 'btLive.hardCap'], label: 'Circle Max. radius, Hard cap.' },
      'btLive.sizeBasis',
      { row: ['btLive.sizeMinUsd', 'btLive.sizeMaxUsd'], label: 'Fixed scale: smallest, largest (USD)' },
      'btLive.filterBelow',
      'btLive.filterAbove',
      { note: '0 to disable filter' },
      'btLive.look3d',
      { row: ['btLive.body', 'btLive.bodyBuy', 'btLive.bodySell'], label: 'Body: Buy, Sell' },
      { row: ['btLive.border', 'btLive.borderBuy', 'btLive.borderSell', 'btLive.borderWidth'], label: 'Border: Buy, Sell, Width' },
      { row: ['btLive.line', 'btLive.lineBuy', 'btLive.lineSell', 'btLive.lineWidth'], label: 'Line: Buy, Sell, Width' },
      { row: ['btLive.showText', 'btLive.textBuy', 'btLive.textSell', 'btLive.textMaxSize'], label: 'Text: Buy, Sell, Max. size' },
      'btLive.hideTextBelowRadius',
      { row: ['btLive.smartOverlap', 'btLive.smartOverlapDistance'], label: 'Declutter labels, spacing' },
      'btLive.textPadding',
    ] },

    { id: 'btFlow', label: 'Big Trades: Live II', rows: [
      { head: 'Live Trades:' },
      'btFlow.behindCpr',
      'btFlow.keepOffCandles',
      { row: ['btFlow.timeFlow', 'btFlow.flowSpeed'], label: 'Time Flow, Speed (Steps/s)' },
      'btFlow.stepSpacing',
      'btFlow.flowDirection',
      { row: ['btFlow.anchorToLast', 'btFlow.anchorPaddingLeft'], label: 'Anchor to the last, padding left' },
      'btFlow.drawWindowWidth',
      'btFlow.drawWindowPaddingRight',
      { button: 'Reset to defaults Live', action: 'resetGroup:btLive' },
    ] },

    /* Not in the reference's Big Trades tab, but time & sales is the same question asked as a list
       rather than as circles, and this is where a hand goes looking for it. */
    { id: 'btTape', label: 'Tape', rows: [
      { head: 'Time & sales:' },
      'tape.show',
      'tape.width',
      'tape.rows',
      'tape.minSize',
      'tape.highlightLarge',
      'tape.showTime',
    ] },
  ],

  cpr: [
    { id: 'cprData', label: 'CPR Data Source', star: true, rows: [
      { infoSource: true },
      'cprSrc.useChartDataSource',
      'cprSrc.filterSmall',
      'cprSrc.filterLarge',
      'cprSrc.syntheticVolume',
      'cprSrc.reconstructMarketOrders',
    ] },

    { id: 'cprAggr', label: 'CPR Aggr. Data', star: true, rows: [
      { note: 'Aggr. Data pairs do not work for DOM.' },
      'cprSrc.useChartAggrPairs',
    ] },

    { id: 'cprSession', label: 'CPR Session', star: true, rows: [
      'cprSrc.useChartSession',
      'cprSrc.onlySession',
      { button: 'Manage Sessions', action: 'manageSessions' },
      { info: 'Session range:\nUTC [All sessions]\nExchange Timezone (CPR): UTC +0\nstart of Yearly, Weekly, Daily candles' },
    ] },

    { id: 'cprSettings', label: 'CPR Settings', rows: [
      'cprSettings.show',
      'cprSettings.period',

      { head: 'The live book' },
      { note: 'The column can draw a period profile or the resting order book. These rows are the book: what it accumulates, and how a side is painted.' },
      'cprSettings.domBarType',
      'cprSettings.domAccumulate',
      { row: ['cprSettings.domBid', 'cprSettings.domBidColor', 'cprSettings.domBidGradient'], label: 'DOM profile bid, color / gradient' },
      { row: ['cprSettings.domAsk', 'cprSettings.domAskColor', 'cprSettings.domAskGradient'], label: 'DOM profile ask, color / gradient' },
      'cprSettings.domRotateGradient',
      'cprSettings.domTipGradient',

      { head: 'The numbers on it' },
      'cprSettings.textType',
      'cprSettings.overrideTextColor',

      { head: 'The size filter' },
      'cprSettings.clusterFilter',
      'cprSettings.filterBy',
      'cprSettings.filterThreshold',
      { row: ['cprSettings.colorVolume', 'cprSettings.colorDeltaPos', 'cprSettings.colorDeltaNeg'], label: 'Color: Volume, Delta +/-' },
      'cprSettings.filterTextColor',
      { row: ['cprSettings.textColorVolume', 'cprSettings.textColorDeltaPos', 'cprSettings.textColorDeltaNeg'], label: 'Text Color: Volume, Delta +/-' },
      { head: 'Range and rows' },
      'cprSettings.domShortNumbers',
      'cprSettings.domRangeTicks',
      'cprSettings.tickSync',
      'cprSettings.tickMultiplier',
      'cprSettings.removeClusterMargin',
    ] },

    { id: 'cprVaPoc', label: 'VA, POC', rows: [
      { head: 'The point of control' },
      'cprVaPoc.pocFill',
      { row: ['cprVaPoc.pocBorder', 'cprVaPoc.pocBorderColor'], label: 'POC border' },
      'cprVaPoc.pocBorderWidth',
      'cprVaPoc.rawPoc',
      { row: ['cprVaPoc.pocTextCustomColor', 'cprVaPoc.pocTextColor'], label: 'POC text custom color' },
      'cprVaPoc.showVa',
      { row: ['cprVaPoc.vaLine', 'cprVaPoc.vaLineColor'], label: 'VA Line' },
      'cprVaPoc.outsideVaOpacity',
      'cprVaPoc.vaPerc',
    ] },

    { id: 'cprDisplay', label: 'Settings', rows: [
      'cprDisplay.showOhlcCandle',
      'cprDisplay.showEdgeLine',
      { row: ['cprDisplay.background', 'cprDisplay.backgroundColor', 'cprDisplay.themeOverride'], label: 'Background color' },
      'cprDisplay.flipSide',
      'cprDisplay.width',
    ] },
  ],
};

/** Deep links: #settings/tpoPoor opens the panel that owns that group, not just the tab. */
export const EXO_GROUP_TO_PAGE = {
  cpl: ['cpl', 'cplData'],
  tpoSet: ['tpo', 'tpoSettings'],
  tpoBlocks: ['tpo', 'tpoBlocks'],
  tpoSess: ['tpo', 'tpoSession'],
  tpoVa: ['tpo', 'tpoVa'],
  tpoPoc: ['tpo', 'tpoPoc'],
  tpoSingle: ['tpo', 'tpoSingle'],
  tpoTails: ['tpo', 'tpoTails'],
  tpoPoor: ['tpo', 'tpoPoor'],
  tpoIb: ['tpo', 'tpoIb'],
  tpoVp: ['tpo', 'tpoVp'],
  tpoMp: ['tpo', 'tpoMp'],
  tpoMp2: ['tpo', 'tpoMp2'],
  mrk: ['markers', 'mrkSettings'],
  mrkDay: ['markers', 'mrkDay'],
  mrkPrevDay: ['markers', 'mrkPrevDay'],
  mrkWeek: ['markers', 'mrkWeek'],
  mrkPrevWeek: ['markers', 'mrkPrevWeek'],
  mrkMonth: ['markers', 'mrkMonth'],
  mrkPrevMonth: ['markers', 'mrkPrevMonth'],
  btLimit: ['big', 'btLimit'],
  btMarket: ['big', 'btMarket'],
  btLive: ['big', 'btLive'],
  btFlow: ['big', 'btFlow'],
  cprSrc: ['cpr', 'cprData'],
  cprSettings: ['cpr', 'cprSettings'],
  cprVaPoc: ['cpr', 'cprVaPoc'],
  cprDisplay: ['cpr', 'cprDisplay'],
};
