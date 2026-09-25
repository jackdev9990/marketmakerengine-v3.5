/* Settings dialog LAYOUT: tabs -> pages -> ordered rows.
 *
 * Transcribed row for row from the reference tool's own dialogs, so a user moving across finds
 * every control in the place their hands already expect. Storage is unchanged - each row points at
 * a `group.key` in the settings tree - so the layout can mirror someone else's information
 * architecture without the data model having to.
 *
 * A row is either:
 *   'group.key'                       one control, label comes from the field
 *   { path, label }                   override the label
 *   { row: [p1, p2, ...], label }     several controls on one line (colour pairs, triples)
 *   { note: 'text' }                  explanatory copy, as the reference has under several rows
 *   { head: 'text' }                  a red/emphasised heading line
 */

import { EXO_PAGES, EXO_GROUP_TO_PAGE } from './settings-exo.js';

export const TABS = [
  { id: 'chart', label: 'Chart Settings' },
  { id: 'cpl', label: 'CPL' },
  { id: 'cpr', label: 'CPR' },
  { id: 'big', label: 'Big Trades' },
  { id: 'markers', label: 'Auto-Markers' },
  { id: 'tpo', label: 'TPO' },
];

export const PAGES = {
  chart: [
    { id: 'dataSource', label: 'Data Source', star: true, rows: [
      { head: 'Which prints count' },
      'data.filterSmallTrades',
      'data.excludeSmallerOrEqual',
      'data.filterLargeTrades',
      'data.excludeLargerOrEqual',
      'data.reconstructMarketOrders',
      { note: 'When enabled, multiple fills against resting limit orders are combined into a single market order, capturing the true size and direction of each aggressive order.' },
      { head: 'What volume means here' },
      'data.syntheticVolume',
      'data.syntheticMode',
      { note: 'Volume * Price: linear contracts (volume as USDT).  Volume / Price: inverse contracts (volume as base coin).' },
      { head: 'The instrument' },
      'data.contractSize',
      'data.overrideTickSize',
      'data.timeCandleOpensWithPrevClose',
      'data.enableOiData',
    ] },

    { id: 'aggr', label: 'Aggr. Data', star: true, rows: [
      'data.aggregateVenues',
      { note: 'Combine several venues into one chart. Each venue keeps its own units; sizes are normalised before merging.' },
      'oi.source',
    ] },

    { id: 'session', label: 'Session', star: true, rows: [
      'data.session',
      { note: 'Sets the day boundary used by session CVD, TPO splits and session markers.' },
      'data.chartTimezone',
    ] },

    { id: 'chart', label: 'Chart', rows: [
      { head: 'The chart' },
      'chart.showMainChart',
      'colors.background',
      { head: 'Pointer and crosshair' },
      'grid.inverseScrollZoom',
      'grid.showCrosshair',
      'grid.snapCrosshair',
      { head: 'Panes and spacing' },
      'chart.indicatorLabelFontSize',
      'chart.indicatorBorderWidth',
      'chart.lastCandlePaddingRight',
      'chart.fastModeRatio',
      'chart.yPaddingAutoScale',
      'chart.showToolsToolbar',
    ] },

    { id: 'timeMarkers', label: 'Time Markers, Labels', rows: [
      'markers.sessionLabelFontSize',
      'grid.showSessionMarks',
      'colors.sessionMarker',
      'markers.utcDayLabel',
      'colors.dayMarker',
      'markers.dashStyle',
    ] },

    { id: 'font', label: 'Font / Text', rows: [
      'chart.shortNumbers',
      'fpbs.hideZeros',
      'chart.font',
      'chart.minClusterHeightForText',
      'chart.clusterMaxFontSize',
      'chart.clusterMergeText',
      'chart.clusterMinFontSize',
    ] },

    /* Row for row from the reference tool's Cluster page. */
    /* HEADINGS, because twenty-four controls in one list is a wall.
     *
     * Nothing here moved: the order was already grouped by whoever wrote it - what a cell shows,
     * how long its bar is, how it is shaded, the filter, the geometry - and a reader had no way
     * to see that. Five words make the same list answerable. This page is the one somebody opens
     * first and it was the flattest in the window. */
    { id: 'cluster', label: 'Cluster', rows: [
      { head: 'What a cell shows' },
      'chart.clusterMode',
      'chart.textMode',
      { row: ['cluster.overrideTextColor', 'cluster.textColor'], label: 'Override Cluster Text color' },
      'cluster.calcMode',

      { head: 'How long a bar is' },
      'chart.barWidthMode',
      'chart.barWidthSensitivity',
      { note: 'Bar width sets the length of a profile bar. Shade calculation below sets the heat of a cluster cell. They are separate settings.' },

      { head: 'How a cell is shaded' },
      'cluster.shadeCalc',
      'cluster.adaptiveMemory',
      'cluster.tintSteps',
      'cluster.tintStopPct',
      'cluster.fadeToOpacity',
      'cluster.autoLowColor',
      /* The low end of the ramp is the ground while that switch is on, so the colour under it is
         a control with nothing to do until somebody turns the following off. */
      { path: 'cluster.colorLow', gate: 'cluster.autoLowColor', gateWhenOn: true },
      'cluster.volumeColor',
      { row: ['cluster.colorHighNeg', 'cluster.colorHighPos'], label: 'Delta cluster color High-, High+' },

      { head: 'The size filter' },
      'cluster.filterEnable',
      /* Everything under the switch is dead while it is off, and the panel should say so rather
         than let somebody set a threshold and watch nothing happen. */
      { path: 'cluster.filterBy', gate: 'cluster.filterEnable' },
      { path: 'cluster.filterThreshold', gate: 'cluster.filterEnable' },
      { row: ['cluster.filterColorVolume', 'cluster.filterColorNeg', 'cluster.filterColorPos'],
        label: 'Filter color: Volume, Delta +/-', gate: 'cluster.filterEnable' },
      { note: 'The filter re-colours the cells that clear the threshold rather than hiding the rest, so size separates itself from noise without losing the shape.' },

      { head: 'Shape and spacing' },
      'chart.showZeroClusters',
      'cluster.removeMargin',
      'cluster.boxBorderColor',
      'cluster.boxBorderOpacity',
      'chart.scaleClusterByLowerBound',
      { note: 'Scale by lower bound off places the cluster base at the middle of the tick, on places it at the increment base - more accurate for wide ticks.' },
    ] },

    { id: 'candle', label: 'Candle', rows: [
      'chart.candleMode',
      { row: ['colors.candleUp', 'colors.candleDown'], label: 'Candle colour up, down' },
      'chart.candleBorderWidth',
      'chart.candleBodyOpacity',
      'chart.directionCandleThick',
      'chart.directionCandleWidth',
    ] },

    /* The statistics strip's own page: rows in and out (Volume, Delta, CVD, POC, the extremes),
       the label its chip wears, and the grading controls. It was reachable only through search,
       which for the one pane people customise most read as "you cannot change it". */
    { id: 'fpbs', label: 'FPBS', rows: [
      { head: 'The strip' },
      'fpbs.show',
      'fpbs.label',
      'fpbs.rowHeight',
      'fpbs.hideZeros',
      'fpbs.legendLeft',
      { head: 'Figures' },
      'fpbs.minTextWidth',
      'fpbs.minTextBarW',
      { head: 'Colour grading' },
      'fpbs.colorGradeSteps',
      'fpbs.colorGradeStopPct',
    ] },

    { id: 'info', label: 'Info', rows: [
      { head: 'The line above the chart' },
      'chart.topInfoFontSize',
      'chart.showTopInfoOhlc',
      'chart.showTopInfoVolDelta',
      'chart.showTopInfoClusterType',
      'chart.showBottomInfo',
      { head: 'The watermark' },
      'chart.showWatermark',
      'chart.watermarkShort',
      'chart.watermarkSize',
      'chart.watermarkOpacity',
      { head: 'Diagnostics' },
      'grid.showMemoryUsage',
    ] },

    { id: 'axis', label: 'Axis', rows: [
      { head: 'The grid' },
      'grid.showXGrid',
      'grid.showYGrid',
      'colors.grid',
      { head: 'The scales' },
      'grid.priceAxisFontSize',
      'grid.timeAxisFontSize',
      'grid.priceAxisWidth',
      { head: 'Pointer and zoom' },
      'grid.zoomToCursor',
      { note: 'When off, axis zoom centres on the axis mid-point instead of the mouse.' },
      'grid.showMouseCoordinate',
      'grid.mouseZoomSensitivity',
    ] },

    { id: 'poc', label: 'POC', rows: [
      { head: 'The point of control' },
      'va.rawPoc',
      { note: 'Raw POC always uses the Tick * 1 highest-volume node.' },
      'va.pocFill',
      'va.pocBorder',
      { row: ['colors.pocFill', 'colors.poc'], label: 'POC fill colour / border colour' },
      'va.pocBorderWidth',
      'va.pocBorderFullSpan',
      { head: 'Naked points of control' },
      { note: 'A point of control price has not traded back to. The look-back is how far into the past it searches; the look-forward is how far a ray may run before something stops it.' },
      'va.showNakedPoc',
      /* Four numbers that describe a ray nobody has asked for until the switch above is on. */
      { path: 'va.nakedPocOpacity', gate: 'va.showNakedPoc' },
      { path: 'va.nakedPocWidth', gate: 'va.showNakedPoc' },
      { path: 'va.nakedPocLookBack', gate: 'va.showNakedPoc' },
      { path: 'va.nakedPocLookForward', gate: 'va.showNakedPoc' },
    ] },

    { id: 'imbalance', label: 'Imbalance', rows: [
      { head: 'What counts as an imbalance' },
      'va.imbalancePerc',
      { row: ['colors.imbSell', 'colors.imbBuy'], label: 'Imbalance text, bid / ask' },
      { note: 'The boxes are the plate behind an imbalanced side, so they draw only while Cluster text is set to Imbalance. The percentage above and the stack rules below are read in every mode.' },
      'va.showImbalanceBoxes',
      'va.imbalanceIgnoreZeros',
      { head: 'Stacked imbalances' },
      { note: 'One imbalance is a cell; a stack is consecutive imbalanced cells on the same side, which is what makes it a wall rather than a print.' },
      'va.showStackedImbalances',
      'va.minStack',
      'va.minImbalanceVol',
    ] },

    { id: 'valueArea', label: 'Value Area', rows: [
      'va.showVa',
      'va.vaLines',
      'va.outsideVaOpacity',
      'va.vaPerc',
    ] },

    { id: 'volume', label: 'Volume', rows: [
      { head: 'The pane' },
      'dbars.show',
      'dbars.mode',
      'dbars.height',
      { row: ['colors.volUp', 'colors.volDown'], label: 'Volume colour up, down' },
      { head: 'Cumulative delta' },
      'dbars.showCvdLine',
      'dbars.cvdType',
      'dbars.fillSides',
      'dbars.fillOpacity',
    ] },

    { id: 'ofa', label: 'OFA', rows: [
      { note: 'Readings taken off the footprint itself. These work from aggregated cells rather '
        + 'than the raw tape, so they can measure how much traded at a level and which side was '
        + 'aggressive, but not the order-by-order sequence.' },
      { head: 'Absorption' },
      'ofa.showAbsorption',
      'ofa.volumeMultiple',
      'ofa.sideRatio',
      { note: 'Absorption is heavy one-sided aggression into a level where the bar then closes on '
        + 'the wrong side for the aggressor - someone sold them everything they wanted.' },
      { head: 'Icebergs' },
      'ofa.showIcebergs',
      'ofa.icebergMinBars',
      { head: 'Exhaustion' },
      'ofa.showExhaustion',
      'ofa.thinFraction',
      'ofa.trendBars',
      { head: 'The marks' },
      'ofa.markSize',
    ] },

    { id: 'rekt', label: 'Rekt', rows: [
      { head: 'Crypto futures show REKT (liquidations).' },
      'rekt.show',
      'rekt.mapToLastPrice',
      { row: ['colors.rektLong', 'colors.rektShort'], label: 'Rekt colour, long / short' },
      'rekt.circleAutoSize',
      'rekt.maxCircleRadius',
      'rekt.sizeKey',
      'rekt.hideOrdersLessThan',
      'rekt.showOrderVolumeAndPrice',
      'rekt.boxBehindText',
      { note: 'Bybit publishes no liquidation archive, so these read only from the day the live feed starts being recorded.' },
      { note: 'Long liquidations are market sells. Short liquidations are market buys.' },
    ] },

    { id: 'timer', label: 'Timer', rows: [
      'chart.showTimer',
      'chart.pulseBeforeCloseSec',
    ] },

    { id: 'liquidity', label: 'Order book heatmap', rows: [
      'liq.show',
      { note: 'The Bybit ladder, summed into price bins every few seconds and drawn against time: a resting order becomes a horizontal line ending where it was filled or pulled. Bin size and recorded depth are set on the server; these settings control the colour.' },
      { row: ['liq.showTopPct', 'liq.hotTopPct'], label: 'Show the biggest, full colour at' },
      'liq.scheme',
      'liq.opacity',
    ] },
  ],

  /* CPR, Big Trades, Auto-Markers and TPO are declared in settings-exo.js alongside their own
     fields - 32 panels, 390 rows - so this file and that one could be written at the same time. */
  ...EXO_PAGES,
};

/** Which tab a legacy group id belongs to, so old openSettings('va') calls still land somewhere. */
export const GROUP_TO_PAGE = {
  chart: ['chart', 'cluster'],
  /* The gear on the footprint opens the cluster page, not a dump of the cluster group: the page
     carries the chart.* rows that belong with them - the mode, the text, the bar width. */
  cluster: ['chart', 'cluster'],
  va: ['chart', 'imbalance'],
  fpbs: ['chart', 'fpbs'],
  /* Aliases for the toolbar mode menus' amber Settings entries, so each lands on ITS page
     rather than the tab's first. */
  clusterMenu: ['chart', 'cluster'],
  candleMenu: ['chart', 'candle'],
  textMenu: ['chart', 'font'],
  dbars: ['chart', 'volume'],
  ofa: ['chart', 'ofa'],
  oi: ['chart', 'aggr'],
  nl: ['chart', 'aggr'],
  ns: ['chart', 'aggr'],
  vwap: ['chart', 'chart'],
  profile: ['cpr', 'cprSettings'],
  tpo: ['tpo', 'tpoSettings'],
  markers: ['markers', 'mrkSettings'],
  grid: ['chart', 'axis'],
  data: ['chart', 'dataSource'],
  tape: ['big', 'btTape'],
  colors: ['chart', 'cluster'],
  volume: ['chart', 'volume'],
  rekt: ['chart', 'rekt'],
  liq: ['chart', 'liquidity'],
  ...EXO_GROUP_TO_PAGE,
};
