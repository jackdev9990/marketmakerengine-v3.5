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

export const CLUSTER_MODES = [
  'Void',
  'Volume Profile',
  'Delta Profile',
  'Bid-Ask Profile',
  'Volume Cluster',
  'Delta Cluster',
  'Delta Ladder',
  'Delta Ladder Profile',
];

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

export const TEXT_MODES = ['None', 'Volume', 'Delta', 'Bid-Ask', 'Imbalance'];

export const TIMEFRAMES = [
  { label: '1m', minutes: 1 },
  { label: '3m', minutes: 3 },
  { label: '5m', minutes: 5 },
  { label: '15m', minutes: 15 },
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
  { label: '2h', minutes: 120 },
  { label: '4h', minutes: 240 },
  { label: '6h', minutes: 360 },
  { label: '12h', minutes: 720 },
  { label: '1d', minutes: 1440 },
];

export const VWAP_ANCHORS = [
  'Session',
  'UTC+00',
  'Chart day',
  'Chart Week',
  'Chart Month',
  'Visible Range',
  'Full data',
];

/** Session day boundaries as an offset in hours from UTC midnight. */
export const SESSIONS = {
  'Default UTC': 0,
  Crypto: 0,
  'Tokyo TSE': 0,
  'Hong Kong HKEX': 2,
  'London LSE': 7,
  'NASDAQ USA': 13.5,
  'CME USA': 13.5,
};

export const FPBS_ROW_TYPES = ['Volume', 'Delta', 'CVD', 'POC', 'High-Low', 'Time', 'Trades'];

/** field kinds the dialog knows how to render */
const bool = (label, value, help) => ({ kind: 'bool', label, value, help });
/** A control that exists in Exocharts but cannot act on precomputed bars. Shown, explained, and
 *  disabled - which is more useful than hiding it or leaving it silently inert. */
const blocked = (label, value, why) => ({ kind: 'bool', label, value, help: why, disabled: true });
const blockedNum = (label, value, why) => ({ kind: 'num', label, value, min: 0, help: why, disabled: true });
const num = (label, value, min, max, step, help) => ({ kind: 'num', label, value, min, max, step, help });
const pick = (label, value, options, help) => ({ kind: 'pick', label, value, options, help });
const color = (label, value) => ({ kind: 'color', label, value });

export function defaults() {
  return {
    chart: {
      title: 'Chart settings',
      fields: {
        showMainChart: bool('Show main chart', true),
        clusterMode: pick('Cluster type', 'Delta Ladder Profile', CLUSTER_MODES, 'OWNER: chartType'),
        candleMode: pick('Candle type', 'Bordered Candle', CANDLE_MODES),
        textMode: pick('Cluster text', 'Bid-Ask', TEXT_MODES, 'OWNER: textType'),
        tickSize: num('Tick size', 10, 0.0001, 100000, 0.0001, 'Snaps to the finest grid stored for this symbol'),
        timeframe: pick('Timeframe', '15m', TIMEFRAMES.map((t) => t.label)),
        barWidthMode: pick('Bar width calculation', 'Adaptive', ['Adaptive', 'Current rotation', 'Fixed volume']),
        barWidthSensitivity: num('Bar width sensitivity', 3, 1, 20, 1, 'Higher = less sensitive'),
        fastMode: bool('Fast mode', true, 'Drops cluster text when bars get dense'),
        fastModeRatio: num('Fast mode ratio', 40, 5, 200, 5),
        showZeroClusters: bool('Show zero clusters', false),
        shortNumbers: bool('Short numbers', true, '1.2k instead of 1,234'),
        scaleClusterByLowerBound: bool('Scale clusters by lower bound', false),
        directionCandleThick: bool('Direction candle thick', false),
      },
    },

    va: {
      title: 'VA / POC / Imbalance',
      fields: {
        showVa: bool('Show value area', true),
        vaPerc: num('VA %', 68, 1, 100, 1, 'OWNER: VAPerc = 68'),
        vaLines: bool('Show VA lines', false),
        outsideVaOpacity: num('Outside VA opacity', 100, 1, 100, 1),
        showPoc: bool('Show POC', true),
        pocFill: bool('POC fill', false),
        pocBorder: bool('POC border', true, 'OWNER: pocBorder = true'),
        pocBorderWidth: num('POC border width', 1, 1, 5, 1, 'OWNER: 1'),
        pocBorderFullSpan: bool('POC border full width', true),
        rawPoc: bool('Use raw POC', false, 'OWNER: false'),
        showNakedPoc: bool('Show naked POC lines', false),
        nakedPocLookBack: num('Naked POC look back', 10000, 100, 100000, 100),
        nakedPocLookForward: num('Naked POC look forward', 400, 10, 5000, 10),
        imbalancePerc: num('Imbalance %', 250, 100, 2000, 10, 'OWNER: 250 = 2.5x. 250-400 recommended'),
        showImbalanceBoxes: bool('Show imbalance boxes', true, 'OWNER: imbalanceBox = true'),
        imbalanceIgnoreZeros: bool('Imbalance ignore zeros', false, 'OWNER: false'),
        showStackedImbalances: bool('Show stacked imbalances', false, 'OWNER: false'),
        minStack: num('Stacked imbalance min count', 3, 2, 20, 1, 'OWNER: minStack = 3, undocumented publicly'),
        minImbalanceVol: num('Stacked imbalance min volume', 1, 0, 1e9, 1),
      },
    },

    fpbs: {
      title: 'FPBS (Footprint bar statistics)',
      fields: {
        show: bool('Show FPBS', true),
        rowHeight: num('Row height', 20, 8, 50, 1, 'Manual: min 8, max 50'),
        hideZeros: bool('Hide zeros', false),
        legendLeft: bool('Legend on the left', false),
        showTitleBackground: bool('Show title background', true),
        colorGradeSteps: num('Color grade steps', 20, 2, 100, 1),
        colorGradeStopPct: num('Color grade stop %', 90, 10, 100, 1),
        rows: {
          kind: 'rows',
          label: 'Rows',
          value: ['Volume', 'Delta', 'CVD'],
          options: FPBS_ROW_TYPES,
        },
      },
    },

    dbars: {
      title: 'DBars (Delta bars)',
      fields: {
        show: bool('Show delta bars', true),
        mode: pick('Mode', 'CVD', ['CVD', 'Histogram']),
        cvdType: pick('CVD type', 'Session', ['Session', 'Visible range', 'Full data']),
        cvdFullHeight: bool('CVD full height', false),
        showCvdLine: bool('Show CVD line', true),
        cvdLineWidth: num('CVD line width', 2, 1, 10, 1),
        fillSides: bool('Fill sides', true),
        fillOpacity: num('Side fill opacity', 35, 1, 100, 1),
        showDeltaDivergence: bool('Show delta divergence', true),
        height: num('Indicator height', 120, 30, 300, 5),
      },
    },

    oi: {
      title: 'OI (Open interest)',
      fields: {
        show: bool('Show open interest', true),
        source: pick('Source', 'binance-cm', ['binance-cm', 'binance-um'], 'Bybit publishes no OI archive'),
        textType: pick('Text', 'None', ['None', 'OI Close', 'OI Delta', 'OI Delta %']),
        candles: bool('Draw as candles', false),
        height: num('Indicator height', 110, 30, 300, 5),
        zigZag: bool('Zig-Zag', false),
        zigZagMinPct: num('ZigZag leg minimum %', 0.5, 0.01, 100, 0.01),
      },
    },

    nlns: {
      title: 'NL / NS (Net long - short)',
      fields: {
        show: bool('Show NL / NS', true),
        height: num('Indicator height', 90, 30, 300, 5),
        showPricePushingSide: bool('Show price pushing side', true),
        fillOpacity: num('Side fill opacity', 40, 1, 100, 1),
      },
    },

    vwap: {
      title: 'VWAP',
      fields: {
        show: bool('Show VWAP', true),
        anchor: pick('Anchor', 'UTC+00', VWAP_ANCHORS, 'OWNER: VWAP UTC+00'),
        lineWidth: num('Line width', 2, 1, 10, 1),
        showNaked: bool('Show naked VWAP', false),
        stDev1: bool('StDev 1', false),
        stDev1Mult: num('StDev 1 multiplier', 1, 0.1, 10, 0.1),
        stDev2: bool('StDev 2', false),
        stDev2Mult: num('StDev 2 multiplier', 2, 0.1, 10, 0.1),
        stDev3: bool('StDev 3', false),
        stDev3Mult: num('StDev 3 multiplier', 3, 0.1, 10, 0.1),
        fillBands: bool('Fill bands', true),
      },
    },

    profile: {
      title: 'Volume profile (right)',
      fields: {
        show: bool('Show profile', true),
        mode: pick('Type', 'Bid-Ask Profile', ['Volume Profile', 'Delta Profile', 'Bid-Ask Profile']),
        widthPct: num('Profile max width %', 14, 5, 60, 1),
        showValues: bool('Show values', false),
        showPoc: bool('Show POC', true),
        showVaRays: bool('Show VA rays', true),
        flipSide: bool('Flip side', false),
      },
    },

    tpo: {
      title: 'TPO (Time price opportunity)',
      fields: {
        show: bool('Show TPO', false),
        periodMinutes: num('Period (minutes)', 30, 1, 1440, 1),
        splitBy: pick('Split by', 'Session', ['Session', 'UTC+00', 'Week', 'Month']),
        vaPerc: num('TPO VA %', 70, 1, 100, 1, 'OWNER: TPO_VAPerc = 70, separate from footprint VA'),
        showLetters: bool('Show letters', true),
        minBarHeightForLetters: num('Min bar height to show letters', 6, 1, 100, 1),
        showInitialBalance: bool('Show initial balance', true),
        ibCandles: num('No. of first candles for IB', 2, 1, 48, 1),
        showSinglePrints: bool('Show single prints', true),
        showPoorHighLow: bool('Show poor high / low', true),
        widthMultiplier: num('Width multiplier', 1, 1, 10, 1),
      },
    },

    markers: {
      title: 'Auto-Markers',
      fields: {
        show: bool('Show markers', false),
        dayOpen: bool('Day open (dOpen)', true),
        dayHigh: bool('Day high (dHigh)', true),
        dayLow: bool('Day low (dLow)', true),
        dayPoc: bool('Day POC (dPOC)', true),
        dayVah: bool('Day VAH (dVAH)', true),
        dayVal: bool('Day VAL (dVAL)', true),
        prevDay: bool('Previous day', true),
        week: bool('Week levels', true),
        prevWeek: bool('Previous week (pw)', true),
        extendLeft: bool('Extend left', false),
        showLabels: bool('Show labels', true),
        showPrices: bool('Show prices', true),
        dailyTick: num('Daily tick multiplier', 2, 1, 100, 1),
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

    grid: {
      title: 'Grid, cursor, scale',
      fields: {
        showXGrid: bool('Show X grid', true),
        showYGrid: bool('Show Y grid', true),
        showCrosshair: bool('Show crosshair', true),
        snapCrosshair: bool('Snap crosshair', true),
        autoPriceScale: bool('Auto price scale', true),
        lockToLast: bool('Lock to last', true),
        centerLockToLast: bool('Center lock to last', false),
        zoomToCursor: bool('Zoom to cursor', true),
        inverseScrollZoom: bool('Inverse scroll zoom', false),
        mouseZoomSensitivity: num('Mouse zoom sensitivity', 12, 1, 50, 1),
        showSessionMarks: bool('Show session marks', true),
        showMemoryUsage: bool('Show memory usage', false),
      },
    },

    data: {
      title: 'Data source',
      fields: {
        live: bool('Live updates', true,
          'Streams the forming bar from the exchange when the selected date is today (Bybit only)'),
        syntheticVolume: bool('Use synthetic volume', false,
          'Inverse contracts: divide size by price to show base coin instead of USD contracts'),
        session: pick('Session', 'Default UTC', Object.keys(SESSIONS),
          'Sets the day boundary used by session CVD and TPO splits'),
        filterSmallTrades: blocked('Filter small trades', false,
          'Trade filters change how bars are AGGREGATED, so they cannot be applied to precomputed ' +
          'bars. Re-run the backfill with the filter to use this.'),
        excludeSmallerOrEqual: blockedNum('Exclude trades <=', 0, 'Requires a re-aggregation pass'),
        filterLargeTrades: blocked('Filter large trades', false, 'Requires a re-aggregation pass'),
        excludeLargerOrEqual: blockedNum('Exclude trades >=', 0, 'Requires a re-aggregation pass'),
      },
    },
  };
}

const KEY = 'orderflow.settings.v3';

/** Merge stored values over defaults so a schema addition never breaks a saved config. */
export function loadSettings() {
  const base = defaults();
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    saved = null;
  }
  if (saved) {
    for (const [group, g] of Object.entries(base)) {
      const sg = saved[group];
      if (!sg) continue;
      for (const key of Object.keys(g.fields)) {
        if (sg[key] !== undefined) g.fields[key].value = sg[key];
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
export function v(tree, path) {
  const [g, k] = path.split('.');
  return tree[g]?.fields[k]?.value;
}

export function setV(tree, path, value) {
  const [g, k] = path.split('.');
  if (tree[g]?.fields[k]) tree[g].fields[k].value = value;
}
