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
      'data.filterSmallTrades',
      'data.excludeSmallerOrEqual',
      'data.filterLargeTrades',
      'data.excludeLargerOrEqual',
      'data.reconstructMarketOrders',
      { note: 'When enabled, multiple fills against resting limit orders are combined into a single market order, capturing the true size and direction of each aggressive order.' },
      'data.syntheticVolume',
      'data.syntheticMode',
      { note: 'Volume * Price: linear contracts (volume as USDT).  Volume / Price: inverse contracts (volume as base coin).' },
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
      'chart.showMainChart',
      'colors.background',
      'grid.inverseScrollZoom',
      'grid.showCrosshair',
      'grid.snapCrosshair',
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
    ] },

    { id: 'cluster', label: 'Cluster', rows: [
      'chart.clusterMode',
      'chart.textMode',
      'chart.barWidthMode',
      'chart.barWidthSensitivity',
      'fpbs.colorGradeSteps',
      'fpbs.colorGradeStopPct',
      { row: ['colors.buy', 'colors.sell'], label: 'Delta cluster colour, sell / buy' },
      'chart.showZeroClusters',
      'chart.scaleClusterByLowerBound',
      { note: 'Scale by lower bound OFF places the cluster base at the middle of the tick; ON places it at the increment base, which is more accurate for wide ticks.' },
    ] },

    { id: 'candle', label: 'Candle', rows: [
      'chart.candleMode',
      { row: ['colors.candleUp', 'colors.candleDown'], label: 'Candle colour up, down' },
      'chart.candleBorderWidth',
      'chart.candleBodyOpacity',
      'chart.directionCandleThick',
    ] },

    { id: 'info', label: 'Info', rows: [
      'chart.topInfoFontSize',
      'chart.showTopInfoOhlc',
      'chart.showTopInfoVolDelta',
      'chart.showTopInfoClusterType',
      'chart.showBottomInfo',
      'grid.showMemoryUsage',
    ] },

    { id: 'axis', label: 'Axis', rows: [
      'grid.showXGrid',
      'grid.showYGrid',
      'colors.grid',
      'grid.priceAxisFontSize',
      'grid.timeAxisFontSize',
      'grid.priceAxisWidth',
      'grid.zoomToCursor',
      { note: 'When off, axis zoom centres on the axis mid-point instead of the mouse.' },
      'grid.showMouseCoordinate',
      'grid.mouseZoomSensitivity',
    ] },

    { id: 'poc', label: 'POC', rows: [
      'va.rawPoc',
      { note: 'Raw POC always uses the Tick * 1 highest-volume node.' },
      'va.pocFill',
      'va.pocBorder',
      { row: ['colors.pocFill', 'colors.poc'], label: 'POC fill colour / border colour' },
      'va.pocBorderWidth',
      'va.pocBorderFullSpan',
      'va.showNakedPoc',
      'va.nakedPocOpacity',
      'va.nakedPocWidth',
      'va.nakedPocLookBack',
      'va.nakedPocLookForward',
    ] },

    { id: 'imbalance', label: 'Imbalance', rows: [
      'va.imbalancePerc',
      { row: ['colors.imbSell', 'colors.imbBuy'], label: 'Imbalance text, bid / ask' },
      'va.showImbalanceBoxes',
      'va.imbalanceIgnoreZeros',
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
      'dbars.show',
      'dbars.mode',
      'dbars.height',
      { row: ['colors.volUp', 'colors.volDown'], label: 'Volume colour up, down' },
      'dbars.showCvdLine',
      'dbars.cvdType',
      'dbars.fillSides',
      'dbars.fillOpacity',
    ] },

    { id: 'rekt', label: 'Rekt', rows: [
      { head: 'Crypto futures show REKT (liquidations).' },
      'rekt.show',
      'rekt.mapToLastPrice',
      { row: ['colors.rektLong', 'colors.rektShort'], label: 'Rekt colour, long / short' },
      'rekt.circleAutoSize',
      'rekt.maxCircleRadius',
      'rekt.hideOrdersLessThan',
      'rekt.showOrderVolumeAndPrice',
      'rekt.boxBehindText',
      { note: 'Bybit publishes no liquidation archive. The live feed can be recorded forward from the day it is switched on, which is why these are inert until that recorder exists.' },
      { note: 'Long liquidations are market SELL orders. Short liquidations are market BUY orders.' },
    ] },

    { id: 'timer', label: 'Timer', rows: [
      'chart.showTimer',
      'chart.pulseBeforeCloseSec',
    ] },
  ],

  cpl: [
    { id: 'cplData', label: 'CPL Data Source', star: true, rows: [
      'profile.cplUseChartDataSource',
      'data.filterSmallTrades',
      'data.filterLargeTrades',
      'data.syntheticVolume',
    ] },
    { id: 'cplSession', label: 'CPL Session', star: true, rows: ['profile.cplPeriod', 'profile.cplPeriodsBack'] },
    { id: 'cplSettings', label: 'CPL Settings', rows: [
      'profile.flipSide', 'profile.mode', 'profile.widthPct', 'profile.showValues',
    ] },
    { id: 'cplVaPoc', label: 'VA, POC', rows: ['profile.showPoc', 'profile.showVaRays', 'va.vaPerc'] },
  ],

  cpr: [
    { id: 'cprData', label: 'CPR Data Source', star: true, rows: [
      'profile.show', 'profile.source',
      { note: 'Live DOM builds the right-hand profile from the resting order book instead of traded volume.' },
      'profile.domRangeTicks', 'profile.domAccumulate',
    ] },
    { id: 'cprSettings', label: 'CPR Settings', rows: [
      'profile.mode', 'profile.widthPct', 'profile.showValues', 'profile.flipSide',
    ] },
    { id: 'cprVaPoc', label: 'VA, POC', rows: ['profile.showPoc', 'profile.showVaRays'] },
  ],

  big: [
    { id: 'bigMain', label: 'Big Trades', rows: [
      'tape.show', 'tape.minSize', 'tape.highlightLarge', 'tape.rows', 'tape.width', 'tape.showTime',
    ] },
  ],

  markers: [
    { id: 'markersMain', label: 'Markers', rows: [
      'markers.show', 'markers.showLabels', 'markers.showPrices', 'markers.extendLeft', 'markers.dailyTick',
    ] },
    { id: 'markersDay', label: 'Day', rows: [
      'markers.dayOpen', 'markers.dayHigh', 'markers.dayLow', 'markers.dayPoc', 'markers.dayVah', 'markers.dayVal',
    ] },
    { id: 'markersPeriods', label: 'Previous / Week', rows: ['markers.prevDay', 'markers.week', 'markers.prevWeek'] },
  ],

  tpo: [
    { id: 'tpoMain', label: 'TPO Settings', rows: [
      'tpo.show', 'tpo.periodMinutes', 'tpo.splitBy', 'tpo.vaPerc', 'tpo.widthMultiplier',
    ] },
    { id: 'tpoDisplay', label: 'Display', rows: [
      'tpo.showLetters', 'tpo.minBarHeightForLetters', 'tpo.showInitialBalance', 'tpo.ibCandles',
      'tpo.showSinglePrints', 'tpo.showPoorHighLow',
    ] },
  ],
};

/** Which tab a legacy group id belongs to, so old openSettings('va') calls still land somewhere. */
export const GROUP_TO_PAGE = {
  chart: ['chart', 'cluster'],
  va: ['chart', 'imbalance'],
  fpbs: ['chart', 'font'],
  dbars: ['chart', 'volume'],
  oi: ['chart', 'aggr'],
  nlns: ['chart', 'aggr'],
  vwap: ['chart', 'chart'],
  profile: ['cpr', 'cprData'],
  tpo: ['tpo', 'tpoMain'],
  markers: ['markers', 'markersMain'],
  grid: ['chart', 'axis'],
  data: ['chart', 'dataSource'],
  tape: ['big', 'bigMain'],
  colors: ['chart', 'cluster'],
  volume: ['chart', 'volume'],
  rekt: ['chart', 'rekt'],
};
