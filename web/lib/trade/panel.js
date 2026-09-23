/* THE TRADE COLUMN.
 *
 * A docked column on the right of the chart, the same furniture the order book uses: an aside
 * with a drag handle on its left edge and a width that survives a reload. It is deliberately not
 * a floating window - an order ticket is something you sit in front of while you watch the tape,
 * not something you consult and dismiss, and a window that covers the chart you are trading off
 * is worse than no window.
 *
 * THREE MODES - paper, testnet, mainnet - and FOUR STATES. Paper is the default and it reaches
 * `ready` immediately: no wallet, no signature, no exchange account, a balance in this browser
 * filled against the live tape. The two live modes walk the states:
 *
 *   blocked    the region check said no. Nothing else renders; the charts carry on as normal.
 *   connect    no wallet. A list of the wallets this browser actually has, and nothing else.
 *   enable     a wallet, but no agent approved on this network. One button, one signature.
 *   ready      the ticket, the position and the ledger.
 *
 * The SAME ticket and the SAME ledger drive all three, through a broker that either signs and
 * posts to Hyperliquid or keeps the balance here. A paper mode built as a separate screen would
 * drift from the live one within a week, and then the practice stops being practice.
 *
 * The state machine is deliberately explicit rather than a pile of hidden elements: a trading
 * surface that shows a live-looking form while it is not actually connected is how somebody
 * presses buy on nothing.
 *
 * WHAT THIS FILE DOES NOT DO: sign anything, hold a key, or talk to the exchange. It composes
 * modules that do, and every one of them refuses to act before the gate clears.
 */
import { createTicket } from './ticket.js';
import { createLedger } from './ledger.js';
import { openAccounts, closeAccounts, syncAccounts } from './accounts.js';
import { pulse, armHapticClose } from '../haptics.js';
import { createBroker } from './broker.js';
import { assetInfo, approveAgent, listAgents } from './exchange.js';
import { getOrCreateAgent, loadAgent, clearAgent, getAgentAddress } from './agent.js';
import { hlCoinFor, paperCoinFor, guessSzDecimals, resetSymbolMemo } from './symbol.js';
import { setLines } from './lines.js';
import * as wallet from './wallet.js';
import { geoVerdict, blockedText, resetGate } from './gate.js';
import {
  getMode, setMode, isPaper, armMainnet, mainnetArmed, modeLabel, modeBlurb, webBase, isTestnet,
} from './env.js';
import { fmtUsd, fmtSize, fmtPx } from './format.js';
import { PAPER_START_BALANCE } from './paper.js';
import { showMenuAt } from '../menu.js';
import { askConfirm, notice } from '../ask.js';
import { toast, resolveToast, clearToasts, dismissToast } from './toast.js';
import { preloadFillSound, playFillChime } from './sound.js';
import { setPositionContext } from '../position-draw.js';
import { PHONE } from '../device.js';

const MIN_W = 260;
const KEY_W = 'orderflow.trade.panelWidth.v1';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

let panel = null;
let onViewportResize = null;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
/* ON A PHONE THE PANEL IS NEARLY THE SCREEN (21h, the trade door reaching mobile): a 260px
   docked column on a 390px handset leaves a 130px chart, which is not a chart. Phone width is
   the viewport minus a finger's margin each side - the panel reads as a sheet over the tape,
   closed with its own X. A stored desktop width arrives here too wide and the clamp seats it. */
const maxW = () => (PHONE
  ? Math.max(MIN_W, innerWidth - 12)
  : Math.max(MIN_W, Math.round(innerWidth * 0.5)));

function applyWidth(w) {
  const width = clamp(Math.round(w), MIN_W, maxW());
  panel.el.style.width = `${width}px`;
  return width;
}

/** Open the column, or re-point the one already open at a new instrument. */
export function openTradePanel(api) {
  if (panel) {
    panel.api = api;
    repoint();
    return;
  }
  const stage = document.querySelector('.stage');
  if (!stage) return;

  const root = el('aside', 'tradepanel');
  root.id = 'tradepanel';
  const handle = el('div', 'tradepanel-grip');
  handle.title = 'Drag to resize the trade column';
  const body = el('div', 'tradepanel-body');
  root.append(handle, body);

  /* ON A PHONE THE COLUMN IS A SHEET OVER THE CHART (21l, the trade door reading like TradingView's
   * own app). A docked column that REPLACES the tape is the one thing a phone must not do - the
   * chart is the surface you are trading OFF, and the ticket is a tool over it. So the phone gets
   * the reference's grammar: a floating pill at the thumb (visible whenever trading is on and the
   * sheet is away), and the ticket in a bottom sheet that slides over the dimmed chart, drags
   * down to dismiss, and carries the accounts tables as its second tab. Desktop keeps the docked
   * column: there it stands beside the chart and covers nothing. */
  let sheet = null;
  let pill = null;
  if (PHONE) {
    root.classList.add('in-sheet');
    const back = el('div', 'tsheet-back');
    const wrap = el('div', 'tsheet');
    const grab = el('div', 'tsheet-grab');
    grab.title = 'Drag down to close';
    const tabs = el('div', 'tsheet-tabs');
    /* Tabs are labels over the armed switch (the mtab-x build) - a phone taps them, a keyboard
       never has to. */
    const tabTrade = el('label', 'tsheet-tab on', 'Trade');
    const tabBook = el('label', 'tsheet-tab', 'Positions');
    tabTrade.setAttribute('role', 'button');
    tabBook.setAttribute('role', 'button');
    const paneTrade = el('div', 'tsheet-pane on');
    const paneBook = el('div', 'tsheet-pane tsheet-book');
    tabs.append(tabTrade, tabBook);
    wrap.append(grab, tabs, paneTrade, paneBook);
    paneTrade.appendChild(root);
    document.body.append(back, wrap);

    /* THE TOOLBAR at the thumb is the reference's Sell/Buy bar: two side doors with the market
     * between them. The doors PRESELECT the ticket's side on the way up - the sheet that slides
     * in is already the order they meant; the middle chip opens the sheet without touching the
     * side. It hides while the sheet is open - one trade door at a time, never two. */
    pill = el('div', 'tpill');
    pill.hidden = true;
    pill.setAttribute('role', 'toolbar');
    pill.setAttribute('aria-label', 'Trading');
    /* THE TAP TALKS BACK (21z.4): the doors and the chip are LABELS over armHapticClose's hidden
       switch - the close-icon contract every phone surface here uses. It only works on real
       <label> elements (button[for] is inert and would swallow the click), so they are labels with
       role=button, the mtab-x build: iOS fires its native selection tick on the touch, Android
       pulses(18) off the same change. */
    const pillSell = el('label', 'tpill-side sell', 'Sell');
    pillSell.setAttribute('role', 'button');
    pillSell.setAttribute('aria-label', 'Open the ticket to sell');
    armHapticClose(pillSell, () => openTradeSheet({ side: 'sell' }));
    const pillBuy = el('label', 'tpill-side buy', 'Buy');
    pillBuy.setAttribute('role', 'button');
    pillBuy.setAttribute('aria-label', 'Open the ticket to buy');
    armHapticClose(pillBuy, () => openTradeSheet({ side: 'buy' }));
    const pillMid = el('label', 'tpill-mid');
    pillMid.title = 'Open the trading ticket';
    pillMid.setAttribute('role', 'button');
    armHapticClose(pillMid, () => openTradeSheet());
    pill.append(pillSell, pillMid, pillBuy);
    document.body.appendChild(pill);

    sheet = { wrap, back, grab, tabTrade, tabBook, paneTrade, paneBook, open: false, tab: 'trade' };
    armHapticClose(tabTrade, () => showSheetTab('trade'));
    armHapticClose(tabBook, () => showSheetTab('book'));
    /* The dim itself stays a plain click-away: an outside tap is silent on the reference too. */
    back.addEventListener('click', () => closeTradeSheet());
    sheetDrag(grab, wrap);
  } else {
    /* Outermost on the right, past the book and the tape, so the three right-hand columns keep one
       order however they are switched on. */
    stage.appendChild(root);
  }

  panel = {
    el: root, handle, body, api,
    sheet, pill,
    mode: getMode(),
    broker: null,
    coin: null,
    asset: null,
    agent: null,
    agentAddress: null,
    verdict: null,
    /* Paper is playable the instant the panel exists - boot() only confirms it. Starting at
       'connect' made the first paint flash the wallet pitch under a PAPER badge. */
    state: isPaper() ? 'ready' : 'connect',
    ticket: null,
    ledger: null,
    unsubs: [],
    marksTimer: null,
    width: 0,
  };
  mountBroker();

  /* The desktop column's width is a workspace decision - stored, dragged, restored. The sheet has
     no width to store: it is the screen's own width, and the grip is hidden. */
  if (!PHONE) {
    let stored = NaN;
    try { stored = Number(localStorage.getItem(KEY_W)); } catch { /* private mode: the default */ }
    panel.width = applyWidth(Number.isFinite(stored) && stored > 0 ? stored : 320);

    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      const startX = e.clientX;
      const startW = panel.el.getBoundingClientRect().width;
      document.body.classList.add('resizing-col');
      const move = (ev) => { panel.width = applyWidth(startW + (startX - ev.clientX)); };
      const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', up);
        document.body.classList.remove('resizing-col');
        try { localStorage.setItem(KEY_W, String(panel.width)); } catch { /* session only */ }
        panel.api.resized?.();
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', up);
    });

    onViewportResize = () => { if (panel) applyWidth(panel.el.getBoundingClientRect().width); };
    addEventListener('resize', onViewportResize);
  } else {
    /* Escape puts the sheet away no matter what has focus inside it - the same grammar every
       other sheet on the phone answers to. */
    panel.onSheetKey = (e) => { if (e.key === 'Escape') closeTradeSheet(); };
    addEventListener('keydown', panel.onSheetKey);
  }

  /* Ask the browser's wallets to announce themselves NOW, so the connect list is populated by the
     time the panel has finished painting rather than a frame after the first click. Skipped in
     paper, which has no use for a wallet at all. */
  if (!isPaper()) wallet.startDiscovery();
  panel.unsubs.push(wallet.onChange(() => { if (panel) onWalletChanged(); }));
  panel.unsubs.push(wallet.onList(() => { if (panel && panel.state === 'connect') paint(); }));

  paint();
  boot();
  mountAccounts();
  /* The first Trade press SHOWS the sheet - a door that opens onto nothing reads as broken. After
     this first look the pill at the thumb carries the reopen, exactly like the reference. */
  if (PHONE) openTradeSheet();
}

/* THE ACCOUNTS PANEL ALONG THE BOTTOM - the reference's own home for the tables. It opens with
 * the trade column and closes with it, and it reads from the same broker, so paper and live say
 * the same thing in the same place. */
function mountAccounts() {
  if (panel.api.get?.('trade.accounts') === false) { closeAccounts(); return; }
  openAccounts({
    account: () => panel?.broker.state || null,
    canTrade,
    coin: () => panel?.coin || null,
    exchangeName: () => (isPaper() ? 'Paper' : 'Hyperliquid'),
    accountName: () => {
      if (isPaper()) return 'Practice';
      const s = wallet.connected();
      return s ? wallet.shortAddress(s.address) : 'Not connected';
    },
    close: (pos) => void closeFromDock(pos),
    cancel: (order) => void cancelFromDock(order),
    status,
    closed: () => {
      setV_tradeAccounts(false);
    },
    resized: () => panel?.api.resized?.(),
  });
}

/* The row verbs. They live here rather than in the dock because the dock is a TABLE - it renders
 * what the broker holds and knows nothing about how an order is sent. */
async function closeFromDock(pos) {
  if (!panel || !canTrade()) return;
  status(`Closing ${pos.coin}...`, 'pending');
  try {
    const res = await panel.broker.close({ coin: pos.coin, positionSize: pos.szi, fraction: 1 });
    const bad = (res?.response?.data?.statuses || []).find((x) => x?.error);
    status(bad ? bad.error : `Closed ${pos.coin}`, bad ? 'error' : 'ok');
  } catch (err) {
    status(err?.message || 'Close failed', 'error');
  }
}

async function cancelFromDock(order) {
  if (!panel || !canTrade()) return;
  try {
    const res = await panel.broker.cancel({ coin: order.coin, oid: order.oid });
    const bad = (res?.response?.data?.statuses || []).find((x) => typeof x === 'object' && x?.error);
    status(bad ? bad.error : 'Order cancelled', bad ? 'error' : 'ok');
  } catch (err) {
    status(err?.message || 'Cancel failed', 'error');
  }
}

/* The dock's own close button turns the SETTING off, so it stays closed across a reload the same
   way every other panel in this product does. */
function setV_tradeAccounts(on) {
  panel?.api.set?.('trade.accounts', on);
  if (!on) closeAccounts();
  panel?.api.resized?.();
}

/* THE BROKER for the current mode, and the one subscription that redraws everything below the
 * header when the account changes. Re-mounted when the mode changes, because paper and live are
 * different accounts and nothing about one should survive into the other. */
function mountBroker() {
  panel.brokerOff?.();
  panel.broker?.destroy?.();
  panel.broker = createBroker(panel.mode);
  /* THE BACKLOG BASELINE IS TAKEN HERE, at mount, not at the first fill event. Taking it on the
     first event meant the first fill of a fresh account was swallowed as though it were history -
     no chime, no notification - and the account somebody has just started practising on is
     exactly where the first fill matters most. */
  panel.lastFill = fillKey((panel.broker.state.fills || [])[0]);
  panel.brokerOff = panel.broker.subscribe(() => {
    if (!panel) return;
    if (!isPaper()) refreshAgentState();
    panel.ledger?.render();
    panel.ticket?.render();
    paintAccountBar();
    syncAccounts();
    pushLines();
    watchFills();
  });
  startPricePump();
}

/* PAPER NEEDS PRICES AND HAS NO ACCOUNT FEED TO GET THEM FROM.
 *
 * Two sources, and neither costs a new connection to the exchange:
 *   - the CHART's own last print for the market on screen, which is the tape this site already
 *     streams. It is the right price to fill against precisely because it is the one the person
 *     is looking at: a fill lands where the cluster says it landed.
 *   - this box's cached mark list for every other coin, so a position in a market the chart is
 *     not showing still prices. Polled slowly; it is a readout, not a fill.
 *
 * The live modes get all of this on the account feed already, so the pump is a no-op there. */
function startPricePump() {
  clearInterval(panel.marksTimer);
  panel.marksTimer = null;
  if (!isPaper()) return;

  const pumpChart = () => syncChartPrice();
  const pumpMarks = async () => {
    if (!panel) return;
    try {
      const res = await fetch('/api/hl/marks', { cache: 'no-store' });
      if (!res.ok) return;
      const j = await res.json();
      if (!panel || !j?.marks) return;
      /* The chart's own price wins for the coin on screen - it is fresher than a ten second
         cache, and it is what the person can see. */
      const marks = { ...j.marks };
      if (panel.coin) delete marks[panel.coin];
      panel.broker.setPrices(marks);
    } catch { /* the panel keeps the prices it has */ }
  };

  pumpMarks();
  panel.marksTimer = setInterval(() => { pumpMarks(); }, 15_000);
  /* The chart price is pushed on every frame the chart draws, which is what `repaint` already
     signals - but a quiet market draws no frames, so a slow tick backs it up. */
  panel.chartTimer = setInterval(pumpChart, 1000);
  pumpChart();
}

/**
 * Push the chart's current price into the broker NOW.
 *
 * The pump runs on a timer, and between the panel opening and its first tick there was a window
 * where the ticket armed - it reads the chart directly - while the paper book still had no price
 * for the market and refused the order with "no live price for this market yet". A button that
 * looks ready and then refuses is worse than a button that waits, so the ticket calls this
 * immediately before it sends, and the window closes.
 */
function syncChartPrice() {
  if (!panel?.coin) return;
  const px = Number(panel.api.price?.());
  if (Number.isFinite(px) && px > 0) panel.broker.setPrices?.({ [panel.coin]: px });
}

/** Can this panel actually send an order right now? */
function canTrade() {
  if (!panel) return false;
  if (isPaper()) return true;
  return !!panel.agent && panel.state === 'ready';
}

/* THE CHART'S COPY of what the account is holding. Pushed rather than pulled: the draw loop runs
 * sixty times a second and must not reach into a panel that may not exist, so the panel hands the
 * layer a flat record whenever the account changes and the chart just draws whatever is there.
 * The symbol travels WITH it, so a frame drawn for a different instrument renders nothing. */
function pushLines() {
  if (!panel) return;
  const symbol = panel.api.symbol?.() || null;
  if (!symbol || !panel.coin || panel.state !== 'ready') { setLines(null); return; }
  const acct = panel.broker.state;
  /* The position drawing tool sizes against the REAL account when one is connected: its balance,
     and the ceiling this instrument actually allows. Without a panel it falls back to their
     tool's own 1,000 at no leverage cap, which is what a chart with no account can honestly say. */
  setPositionContext({
    unit: panel.coin,
    maxLeverage: panel.asset?.maxLeverage || 0,
    accountSize: acct.equity > 0 ? acct.equity : 0,
  });
  setLines({
    symbol,
    coin: panel.coin,
    dp: panel.asset?.szDecimals ?? 1,
    position: acct.positions.find((p) => p.coin === panel.coin) || null,
    orders: acct.openOrders.filter((o) => o.coin === panel.coin),
    /* What the ticket is BUILDING, so the level appears on the chart as it is typed and can be
       dragged from there. One source of truth, read by both surfaces. */
    draft: panel.draft || panel.ticket?.draft?.() || null,
  });
  panel.api.repaint?.();
}

/** Close it. Safe to call when nothing is open. */
export function closeTradePanel() {
  if (!panel) return;
  setLines(null);
  for (const off of panel.unsubs) { try { off(); } catch { /* already gone */ } }
  panel.ticket?.destroy();
  panel.ledger?.destroy();
  closeAccounts();
  panel.broker?.destroy?.();
  panel.sheet?.wrap?.remove();
  panel.sheet?.back?.remove();
  panel.pill?.remove();
  if (panel.onSheetKey) removeEventListener('keydown', panel.onSheetKey);
  panel.el.remove();
  if (onViewportResize) { removeEventListener('resize', onViewportResize); onViewportResize = null; }
  panel = null;
}

export const tradePanelOpen = () => !!panel;

/* ------------------------------------------------------- the phone sheet + pill
 *
 * The sheet is the phone's whole trade surface and the pill is its handle. OPEN is a class pair
 * (sheet + backdrop) rather than display toggles, so the slide-up is the element's own transition
 * and a drag-down can hand the same transform its starting point. The pill hides while the sheet
 * is open - one trade door at a time, never two. */

export const tradeSheetOpen = () => !!panel?.sheet?.open;

export function openTradeSheet(opts) {
  const s = panel?.sheet;
  if (!s) return;
  /* A SIDE ARRIVING WITH THE OPEN is an instruction: the toolbar's Sell/Buy preselect the
     ticket's direction, so the sheet that slides up is already the order they meant. */
  if (opts?.side) panel.ticket?.setSide?.(opts.side === 'sell' ? 'sell' : 'buy');
  if (s.open) return;
  s.open = true;
  sheetPaint();
}

export function closeTradeSheet() {
  const s = panel?.sheet;
  if (!s || !s.open) return;
  s.open = false;
  /* A drag that half-moved the sheet leaves its inline transform behind; clear it so the class
     transition is the only motion the close performs. */
  s.wrap.style.transform = '';
  sheetPaint();
}

function showSheetTab(tab) {
  const s = panel?.sheet;
  if (!s) return;
  s.tab = tab;
  s.tabTrade.classList.toggle('on', tab === 'trade');
  s.tabBook.classList.toggle('on', tab === 'book');
  s.paneTrade.classList.toggle('on', tab === 'trade');
  s.paneBook.classList.toggle('on', tab === 'book');
}

function sheetPaint() {
  const s = panel?.sheet;
  if (!s) return;
  s.wrap.classList.toggle('open', s.open);
  s.back.classList.toggle('open', s.open);
  /* The pill lives on the panel, not on the sheet record - the sheet is built before panel is
     assigned, and the pill's lifetime is the panel's. */
  if (panel?.pill) panel.pill.hidden = s.open;
  paintPill();
}

/* DRAG DOWN TO DISMISS. The grabber tracks the hand 1:1; past 90px of travel the sheet finishes
   the close on its own, short of that it springs back. The backdrop stays until the class says
   otherwise, so a flick never flashes an undimmed frame. */
function sheetDrag(grab, wrap) {
  grab.addEventListener('pointerdown', (e) => {
    if (!panel?.sheet?.open) return;
    e.preventDefault();
    grab.setPointerCapture(e.pointerId);
    const y0 = e.clientY;
    let dy = 0;
    const move = (ev) => {
      dy = Math.max(0, ev.clientY - y0);
      wrap.style.transition = 'none';
      wrap.style.transform = `translateY(${dy}px)`;
    };
    const up = () => {
      grab.removeEventListener('pointermove', move);
      grab.removeEventListener('pointerup', up);
      grab.removeEventListener('pointercancel', up);
      wrap.style.transition = '';
      if (dy > 90) { pulse(18); closeTradeSheet(); }   /* the latch tick - Android; an iOS drag cannot tick */
      else wrap.style.transform = '';
    };
    grab.addEventListener('pointermove', move);
    grab.addEventListener('pointerup', up);
    grab.addEventListener('pointercancel', up);
  });
}

/* THE TOOLBAR'S MIDDLE reads like the reference's trading chip: the market, and - the moment
 * there is a position - its live PnL in the market's own colours. Rebuilt with the account
 * feed, so the number moves with the tape without its own timer. The Sell/Buy flanks are
 * built once at mount; only the middle is repainted. */
function paintPill() {
  const mid = panel?.pill?.querySelector?.('.tpill-mid');
  if (!mid) return;
  const coin = panel.coin || panel.api?.symbol?.() || 'Trade';
  const a = panel.broker?.state;
  const pos = (a?.positions || []).find((x) => x.coin === panel.coin && Number(x.szi) !== 0);
  const pnl = pos ? Number(pos.unrealizedPnl) || 0 : 0;
  /* The armed haptic box is a child too - a repaint must re-mount it or the chip goes silent. */
  const box = mid.querySelector('.haptic-switch');
  mid.textContent = '';
  if (box) mid.append(box);
  mid.append(el('span', 'tpill-coin', coin));
  if (pos) mid.append(el('span', `tpill-pnl ${pnl >= 0 ? 'up' : 'down'}`, fmtUsd(pnl, { sign: true })));
}

/** The chart changed instrument. Re-resolve the coin and tell the ticket. */
export function syncTradePanel() { if (panel) repoint(); }

/**
 * Put a price into the ticket. The chart's draggable levels land here, which is what makes the
 * chart and the form one surface: `kind` is 'limit', 'tp' or 'sl'.
 */
export function tradePanelSetPrice(px, kind = 'limit') {
  /* A level dragged ON THE CHART is an instruction aimed at the ticket: on a phone the sheet comes
     with it, so the field the hand is filling is never hidden behind a closed sheet. */
  if (PHONE && panel?.sheet && !panel.sheet.open) { showSheetTab('trade'); openTradeSheet(); }
  panel?.ticket?.setPrice(px, kind);
}

/** Cancel a resting order from its line's own x on the chart. */
export async function tradePanelCancelOrder(oid) {
  if (!panel || !canTrade()) return;
  const order = (panel.broker.state.openOrders || []).find((o) => o.oid === oid);
  if (!order) return;
  await cancelFromDock(order);
}

/**
 * Move a resting order to where its line was dropped. The exchange is told ONCE, here, on the way
 * up - never on every frame of the drag.
 */
export async function tradePanelMoveOrder(oid, price) {
  if (!panel || !canTrade()) return;
  const order = (panel.broker.state.openOrders || []).find((o) => o.oid === oid);
  if (!order) return;
  status(`Moving ${order.coin} order to ${price.toFixed(2)}...`, 'pending');
  try {
    const res = await panel.broker.modify({ coin: order.coin, order, limitPx: price });
    const bad = (res?.response?.data?.statuses || []).find((x) => x?.error);
    status(bad ? bad.error : 'Order moved', bad ? 'error' : 'ok');
  } catch (err) {
    status(err?.message || 'Could not move the order', 'error');
    /* The account feed still holds the old price, and the next frame draws from it - so a refused
       move puts the line back where the exchange still has it rather than leaving it where the
       hand let go. */
    pushLines();
  }
}

/* ------------------------------------------------------------------- boot */

async function boot() {
  /* A STORED LIVE MODE MUST NOT SURVIVE THE SWITCH BEING TURNED OFF. Somebody who tried testnet,
     then turned live trading off, must come back to a practice account rather than to a connect
     button they can no longer get past. */
  if (!isPaper() && panel.api.get?.('trade.live') !== true) {
    setMode('paper');
    panel.mode = 'paper';
    mountBroker();
  }

  /* PAPER SKIPS ALL OF IT. No region check, because nothing is being routed anywhere; no wallet,
     because there is nothing to sign; no agent, because there is no exchange. It is ready the
     moment the coin resolves, which is the entire point of it existing. */
  if (isPaper()) {
    panel.state = 'ready';
    await repoint();
    if (!panel) return;
    paint();
    return;
  }

  /* The verdict first: a blocked region should never see a connect button, let alone a form. */
  panel.verdict = await geoVerdict();
  if (!panel) return;
  if (!panel.verdict?.allowed) { panel.state = 'blocked'; paint(); return; }

  await repoint();
  if (!panel) return;

  /* A wallet already authorised on this browser reconnects with no popup. */
  const session = await wallet.restore().catch(() => null);
  if (!panel) return;
  if (session) await onWalletChanged();
  else paint();
}

/** Resolve the chart's instrument to a Hyperliquid coin and load what we need to render it. */
async function repoint() {
  const symbol = panel.api.symbol?.() || '';
  /* PAPER TAKES WHATEVER IS ON SCREEN; live needs a market the exchange actually lists. */
  const coin = isPaper()
    ? await paperCoinFor(symbol).catch(() => null)
    : await hlCoinFor(symbol).catch(() => null);
  if (!panel) return;
  panel.coin = coin;
  panel.asset = null;
  if (coin) {
    try { panel.asset = await assetInfo(coin); } catch { panel.asset = null; }
    if (!panel.asset && isPaper()) {
      /* The exchange does not list it, and in practice that does not matter - but the size still
         has to round to something sensible and the liquidation price still has to be computed
         against a real maximum leverage, so both are derived rather than left undefined. */
      panel.asset = {
        szDecimals: guessSzDecimals(Number(panel.api.price?.())),
        maxLeverage: 20,
        onlyIsolated: false,
        assetIndex: -1,
        offExchange: true,
      };
    }
    /* The paper book needs the asset's own precision and maximum leverage: without them a size
       rounds to the wrong lot and the liquidation price is computed against a guess. */
    if (panel.asset) panel.broker.setMeta?.(coin, panel.asset);
  }
  if (!panel) return;
  paintHeader();
  panel.ticket?.sync();
  panel.ledger?.render();
  pushLines();
}

/* --------------------------------------------------------------- the wallet */

async function onWalletChanged() {
  const session = wallet.connected();
  if (!session) {
    panel.agent = null;
    panel.agentAddress = null;
    panel.approvedAt = 0;
    await panel.broker.detach?.();
    panel.state = 'connect';
    paint();
    return;
  }
  panel.agentAddress = await getAgentAddress(session.address).catch(() => null);
  panel.agent = await loadAgent(session.address).catch(() => null);
  panel.broker.setAgent?.(panel.agent);
  await panel.broker.attach?.(session.address);
  refreshAgentState();
  paint();
}

/**
 * Is the local agent key actually approved on the exchange, right now?
 *
 * webData2 reports ONE agent - the newest - so a device whose own key is not the newest would be
 * told it is not enabled when it is. The account feed's answer is the fast path; a mismatch asks
 * the exchange for the full list before believing it.
 */
function refreshAgentState() {
  if (!panel) return;
  const session = wallet.connected();
  if (!session || !panel.agentAddress) { setState(session ? 'enable' : 'connect'); return; }
  const acct = panel.broker.state;
  const mine = panel.agentAddress.toLowerCase();
  const reported = acct.agent?.address?.toLowerCase() || null;
  const live = reported === mine && (!acct.agent.validUntil || acct.agent.validUntil > Date.now());
  if (live) { setState(panel.agent ? 'ready' : 'enable'); return; }
  if (!acct.ready) return;               // nothing has arrived yet; do not accuse anyone
  /* AN APPROVAL THE EXCHANGE HAS NOT CAUGHT UP WITH IS STILL AN APPROVAL. Hyperliquid accepted
     the signature seconds ago; webData2 and extraAgents both take a moment to report it. Without
     this grace the panel throws the user back to "enable trading" the instant after they enabled
     it, which reads as the approval having failed - and invites a second signature for an agent
     that is already approved. */
  if (panel.approvedAt && Date.now() - panel.approvedAt < 60_000 && panel.agent) {
    setState('ready');
    return;
  }
  if (panel.agentChecking) return;
  panel.agentChecking = true;
  listAgents(session.address).then((rows) => {
    if (!panel) return;
    panel.agentChecking = false;
    if (rows === null) return;           // could not ask; leave the state alone
    const hit = rows.find((a) => a.address === mine && (!a.validUntil || a.validUntil > Date.now()));
    setState(hit && panel.agent ? 'ready' : 'enable');
  }).catch(() => { if (panel) panel.agentChecking = false; });
}

function setState(next) {
  if (!panel || panel.state === next) return;
  panel.state = next;
  paint();
  pushLines();
}

/* -------------------------------------------------------------- the header */

function paintHeader() {
  if (!panel?.head) return;
  const { coinEl, netEl, walletEl } = panel.head;
  const symbol = panel.api.symbol?.() || '';
  coinEl.textContent = panel.coin || symbol;
  coinEl.classList.toggle('is-untradable', !panel.coin);
  coinEl.title = panel.coin
    ? `${isPaper() ? 'Practising on' : 'Trading'} the ${panel.coin} perpetual`
    : `${symbol} is not listed as a Hyperliquid perpetual`;
  netEl.textContent = modeLabel();
  netEl.title = modeBlurb();
  netEl.classList.toggle('is-live', getMode() === 'mainnet');
  netEl.classList.toggle('is-paper', isPaper());
  const session = wallet.connected();
  if (isPaper()) {
    /* In paper the same slot carries the practice balance's own verb: start again. */
    walletEl.textContent = 'Reset';
    walletEl.title = 'Start the practice account over';
    walletEl.hidden = false;
  } else {
    walletEl.textContent = session ? wallet.shortAddress(session.address) : '';
    walletEl.title = 'Wallet and agent';
    walletEl.hidden = !session;
  }
  paintPill();
}

function paintAccountBar() {
  if (!panel?.acctBar) return;
  const a = panel.broker.state;
  const bar = panel.acctBar;
  bar.textContent = '';
  if (panel.state !== 'ready') { bar.hidden = true; return; }
  bar.hidden = false;
  const stat = (label, value, cls) => {
    const s = el('div', 'tp-stat');
    s.append(el('span', 'tp-statlab', label), el('span', `tp-statval${cls ? ` ${cls}` : ''}`, value));
    return s;
  };
  const pnl = (a.positions || []).reduce((sum, p) => sum + (Number(p.unrealizedPnl) || 0), 0);
  bar.append(
    stat('Equity', a.ready ? fmtUsd(a.equity) : '-'),
    stat('Available', a.ready ? fmtUsd(a.withdrawable) : '-'),
    stat('Unrealised', a.ready ? fmtUsd(pnl, { sign: true }) : '-', pnl > 0 ? 'up' : pnl < 0 ? 'down' : ''),
  );
  paintPill();
}

/* ----------------------------------------------------------------- painting */

function paint() {
  if (!panel) return;
  const body = panel.body;
  body.textContent = '';
  panel.ticket?.destroy();
  panel.ledger?.destroy();
  panel.ticket = null;
  panel.ledger = null;

  /* Header and status strip are constant furniture - they are rebuilt with the body so there is
     exactly one construction path, and the panel cannot end up with a stale header. */
  const head = el('header', 'tp-head');
  const coinEl = el('span', 'tp-coin');
  const netEl = el('button', 'tag tp-net');
  netEl.title = 'Paper, testnet or mainnet';
  netEl.addEventListener('click', switchMode);
  const walletEl = el('button', 'ctl tp-wallet');
  walletEl.title = 'Wallet and agent';
  walletEl.addEventListener('click', () => (isPaper() ? resetPaper() : openWalletMenu()));
  /* On the phone the X puts the SHEET away - trading itself stays on, and the pill at the thumb
     carries the reopen. Turning trading OFF is the hub's Trade switch, which is how the reference
     splits it too. The phone X is a label over the armed switch (the msheet-close build) so the
     touch ticks on an iPhone; the desktop column keeps a real button - a keyboard surface wants a
     real button, and a mouse click never ticks anyway. */
  let close;
  if (PHONE) {
    close = el('label', 'ctl icon tp-x', '×');
    close.setAttribute('role', 'button');
    close.setAttribute('aria-label', 'Close the trade sheet');
    close.title = 'Close the trade sheet';
    armHapticClose(close, closeTradeSheet);
  } else {
    close = el('button', 'ctl icon tp-x', '×');
    close.type = 'button';
    close.title = 'Close the trade column';
    close.addEventListener('click', () => panel.api.closed?.());
  }
  head.append(coinEl, netEl, el('span', 'spacer'), walletEl, close);
  body.appendChild(head);
  panel.head = { coinEl, netEl, walletEl };

  const acctBar = el('div', 'tp-acct');
  acctBar.hidden = true;
  body.appendChild(acctBar);
  panel.acctBar = acctBar;

  /* Messages live in the toasts at the bottom right now rather than in a strip inside the panel
     - see status(). It is where he has been reading these for months, and it is not the place a
     person stops looking the moment they press a button and turn to the chart. Nothing is built
     here any more, and the repaint that used to destroy a receipt one line after writing it
     cannot reach a toast. */

  const main = el('div', 'tp-main');
  body.appendChild(main);

  if (panel.state === 'blocked') paintBlocked(main);
  else if (panel.state === 'connect') paintConnect(main);
  else if (panel.state === 'enable') paintEnable(main);
  else paintReady(main);

  paintHeader();
  paintAccountBar();
  paintPill();
}

function paintBlocked(host) {
  const box = el('div', 'tp-note');
  box.append(
    el('h3', null, 'Trading is off here'),
    el('p', null, blockedText(panel.verdict?.reason)),
    el('p', 'tp-dim', 'Every chart, tape and liquidation view on this site is unaffected.'),
  );
  host.appendChild(box);
}

function paintConnect(host) {
  const box = el('div', 'tp-connect');
  box.append(el('h3', null, 'Connect a wallet'));
  box.append(el('p', 'tp-dim', 'Your Hyperliquid account, traded from this chart. The site never holds your funds and cannot withdraw them.'));

  const wallets = wallet.list();
  if (!wallets.length) {
    box.append(el('p', 'tp-dim', 'No wallet extension found in this browser. On a phone, open liquiditycharts.xyz inside your wallet app browser.'));
  }
  const list = el('div', 'tp-wallets');
  for (const w of wallets) {
    const b = el('button', 'btn tp-walletbtn');
    if (w.info.icon) {
      const img = el('img', 'tp-walleticon');
      img.src = w.info.icon;
      img.alt = '';
      b.appendChild(img);
    }
    b.append(el('span', null, w.info.name));
    b.addEventListener('click', async () => {
      b.disabled = true;
      try { await wallet.connect(w.info.rdns); } catch (err) { status(err?.message || 'The wallet refused', 'error'); }
      b.disabled = false;
    });
    list.appendChild(b);
  }
  box.appendChild(list);
  host.appendChild(box);
}

function paintEnable(host) {
  const session = wallet.connected();
  const box = el('div', 'tp-note');
  box.append(el('h3', null, 'Enable trading'));
  box.append(el('p', null,
    'One signature approves a trade-only key held on this device. After that, orders go straight to Hyperliquid with no wallet popup.'));
  box.append(el('p', 'tp-dim',
    'The key can place and cancel orders on your account. Hyperliquid does not let it withdraw or move funds - only your wallet can do that. It expires in 30 days, and you can revoke it any time on Hyperliquid.'));

  const go = el('button', 'btn primary tp-enablebtn', `Enable trading on ${modeLabel()}`);
  go.addEventListener('click', async () => {
    go.disabled = true;
    const label = go.textContent;
    go.textContent = 'Check your wallet...';
    try {
      const agent = await getOrCreateAgent(session.address);
      await approveAgent({
        agentAddress: agent.address,
        signer: wallet.signerAdapter(session),
        label: 'LC',
      });
      panel.agent = agent;
      panel.agentAddress = agent.address;
      panel.broker.setAgent?.(agent);
      panel.approvedAt = Date.now();
      status('Trading enabled', 'ok');
      setState('ready');
      /* The exchange takes a moment to report the new agent; the account feed will confirm it. */
    } catch (err) {
      /* A DECLINED SIGNATURE AND A REFUSED APPROVAL ARE DIFFERENT EVENTS and must read as such.
         The first is the person changing their mind in the wallet; the second is Hyperliquid
         saying something the person needs to read - most often that the account has never
         deposited, so there is nothing to approve an agent on. An earlier build matched the word
         "user" and turned that exact message into "Signature declined", which sent the reader
         looking at their wallet for a fault that was in their account. Rejection is identified
         by EIP-1193's own code, not by guessing at prose. */
      const rejected = err?.code === 4001 || err?.cause?.code === 4001
        || /user rejected|user denied|rejected the request|request rejected/i.test(err?.message || '');
      status(rejected ? 'Signature declined in the wallet' : (err?.message || String(err)), 'error');
      go.disabled = false;
      go.textContent = label;
    }
  });
  box.appendChild(go);
  host.appendChild(box);
}

function paintReady(host) {
  if (!panel.coin) {
    /* PAPER RESOLVES ITS COIN ONE FETCH LATER (boot repoints and repaints), so the first paint
       can land here before the answer arrives. A quiet loading line holds the sheet - the
       live-mode pitch below would be a lie in a mode that trades whatever is on screen. */
    if (isPaper()) { host.appendChild(el('div', 'tp-empty', 'Loading the market...')); return; }
    const box = el('div', 'tp-note');
    box.append(
      el('h3', null, 'Not on Hyperliquid'),
      el('p', null, `${panel.api.symbol?.() || 'This instrument'} has no Hyperliquid perpetual, so there is nothing to trade live from this chart.`),
      el('p', 'tp-dim', 'Switch to Paper in the header and you can practise on it anyway - a practice account fills against the tape on screen, whatever venue it comes from.'),
    );
    host.appendChild(box);
    /* The ledger still belongs here: positions and orders in OTHER markets are the reason a
       person opens this column while looking at a chart they are not trading. */
    panel.ledger = createLedger(host, ledgerCtx(), { tables: false });
    return;
  }
  panel.ticket = createTicket(host, ticketCtx());
  panel.ledger = createLedger(host, ledgerCtx(), { tables: false });
  panel.ticket.sync();
}

function ticketCtx() {
  return {
    coin: () => panel?.coin || null,
    asset: () => panel?.asset || null,
    account: () => panel?.broker.state || null,
    broker: () => panel?.broker,
    canTrade,
    mark: () => (panel?.coin ? panel.broker.state.marks?.[panel.coin] : NaN),
    chartPrice: () => Number(panel?.api.price?.()) || NaN,
    mode: () => getMode(),
    syncPrice: syncChartPrice,
    /* What is being TYPED, handed to the chart so the levels appear as they are entered rather
       than only once the order exists. */
    onDraft: (d) => { panel.draft = d; pushLines(); },
    status,
  };
}

function ledgerCtx() {
  return {
    coin: () => panel?.coin || null,
    asset: () => panel?.asset || null,
    account: () => panel?.broker.state || null,
    broker: () => panel?.broker,
    canTrade,
    status,
    onPickPrice: (px) => panel?.ticket?.setPrice(px),
  };
}

/* ------------------------------------------------------------------ status */

/* THE STATUS LINE IS A TOAST, bottom right - HD's pattern, because that is where he has been
 * reading these for months and because a strip inside the panel is the one place a person is not
 * looking when they have just pressed a button and turned to the chart.
 *
 * A PENDING toast is UPDATED rather than replaced, which is HL's own idiom: "Buying $5,000 of
 * BTC..." becomes "Bought 0.05 BTC at 109,804" on the same line, so an order is one notification
 * instead of three. Errors stay until they are dismissed; everything else has four seconds.
 */
let pendingToast = null;

function status(text, kind = 'ok') {
  if (!panel) return;
  const parent = panel.el || document.body;
  /* 'clear' resolves a pending line that something ELSE is about to announce - the fill watcher
     owns that sentence, and a pending toast left hanging is worse than either. */
  if (kind === 'clear') {
    if (pendingToast != null) { dismissToast(pendingToast); pendingToast = null; }
    return;
  }
  if (kind === 'pending') {
    pendingToast = toast(text, 'pending', { parent });
    return;
  }
  if (pendingToast != null) {
    resolveToast(pendingToast, text, kind, { parent });
    pendingToast = null;
    return;
  }
  toast(text, kind, { parent });
}

/* THE FILL SOUND AND ITS NOTIFICATION. Watched on the account feed rather than raised by the
 * sender, so it covers every way a fill can happen: an order sent from this ticket, a resting
 * limit the tape finally reached, a stop that triggered while nobody was looking, and a
 * liquidation. A limit coming to REST is silent - a sound that fires for everything stops meaning
 * anything.
 *
 * The snapshot the feed opens with is skipped: those fills already happened, and announcing a
 * day of them the moment the panel opens is a chime nobody asked for. */
const fillKey = (f) => (f ? (f.hash || `${f.coin}-${f.time}-${f.px}-${f.sz}`) : null);

function watchFills() {
  const fills = panel.broker.state.fills || [];
  const newest = fills[0];
  if (!newest) return;
  const key = fillKey(newest);
  if (key === panel.lastFill) return;
  panel.lastFill = key;
  if (newest.snapshot) return;

  const dp = panel.asset?.szDecimals ?? 2;
  const verb = newest.dir === 'Liquidated' ? 'Liquidated'
    : newest.side === 'buy' ? 'Bought' : 'Sold';
  const pnl = newest.closedPnl
    ? `  ${newest.closedPnl >= 0 ? '+' : ''}${fmtUsd(newest.closedPnl)}`
    : '';
  toast(
    `${verb} ${fmtSize(Math.abs(newest.sz), dp)} ${newest.coin} at ${fmtPx(newest.px, dp)}${pnl}`,
    newest.dir === 'Liquidated' ? 'error' : newest.closedPnl < 0 ? 'warn' : 'ok',
    { parent: panel.el || document.body },
  );
  playFillChime();
}

/* ------------------------------------------------------------ the two menus */

/* THE MODE SWITCH. Three choices in one small menu rather than a badge that cycles: a control
 * that has to be pressed twice to find out where it landed is the wrong control for a thing that
 * decides whether an order costs money. */
async function switchMode() {
  /* LIVE TRADING IS OFF UNTIL IT IS TURNED ON, and this is the switch that decides whether the
   * other two modes are even offered.
   *
   * The reason is not caution for its own sake: the signing tier under this panel has never
   * filled an order. It has been proven as far as "Hyperliquid accepted a correctly signed agent
   * approval and refused it because the account had no deposit" - which proves the signature, not
   * the fill. Until somebody has placed one small order and watched it land where the panel said
   * it would, offering Mainnet to a stranger is offering them an unexercised money path.
   *
   * With it off the panel is a practice account and nothing else: no wallet is asked for, no key
   * is stored, nothing reaches an exchange. Settings > Trading > Allow live trading. */
  if (panel.api.get?.('trade.live') !== true) {
    await notice(
      'Practice only',
      'This panel is a practice account: it fills against the live tape with a balance that lives '
      + 'in this browser, and nothing is routed to an exchange. '
      + 'Live trading on Hyperliquid is built but has never filled an order, so it stays switched '
      + 'off until it has. Settings > Trading turns it on.',
    );
    return;
  }
  const rows = [
    { mode: 'paper', label: 'Paper', note: 'Practice balance in this browser' },
    { mode: 'testnet', label: 'Testnet', note: 'Real signing, play money' },
    { mode: 'mainnet', label: 'Mainnet', note: 'Real money on Hyperliquid' },
  ];
  const at = panel.head.netEl.getBoundingClientRect();
  showMenuAt(
    { x: at.left, y: at.bottom + 4, minW: 190 },
    rows.map((r) => ({ label: `${r.label} - ${r.note}`, checked: getMode() === r.mode, action: r.mode })),
    (mode) => void chooseMode(mode),
  );
}

async function chooseMode(next) {
  if (!panel || next === getMode()) return;

  if (next === 'mainnet') {
    const session = wallet.connected();
    if (!session) {
      await notice(
        'Connect first',
        'Connect the wallet you want to trade with before switching to mainnet - the confirmation is recorded against that wallet.',
      );
      return;
    }
    if (!mainnetArmed(session.address)) {
      const ok = await askConfirm(
        'Trade with real money',
        `Mainnet orders are placed with real funds from ${wallet.shortAddress(session.address)} and cannot be undone. `
        + 'Place one small order first and confirm it lands where you expect.',
        'Use mainnet',
        true,
      );
      if (!ok) return;
      armMainnet(session.address);
    }
    setMode('mainnet', session.address);
  } else {
    setMode(next);
  }

  panel.mode = getMode();
  await afterModeChange();
  status(
    panel.mode === 'mainnet' ? 'Mainnet. Orders are real from here.'
      : panel.mode === 'testnet' ? 'Testnet. Real signing, play money.'
        : 'Paper. Practising against the live tape, nothing is routed anywhere.',
    panel.mode === 'mainnet' ? 'warn' : 'ok',
  );
}

async function afterModeChange() {
  resetSymbolMemo();
  resetGate();
  panel.agent = null;
  panel.agentAddress = null;
  panel.approvedAt = 0;
  /* A new mode is a new account: the old broker's feed, its positions and its chart lines all go
     with it rather than lingering under a different balance. */
  setLines(null);
  await panel.broker.detach?.();
  mountBroker();

  if (isPaper()) {
    panel.state = 'ready';
    await repoint();
    if (!panel) return;
    paint();
    return;
  }

  panel.verdict = await geoVerdict({ fresh: true });
  if (!panel) return;
  if (!panel.verdict?.allowed) { panel.state = 'blocked'; paint(); return; }
  await repoint();
  if (!panel) return;
  if (!wallet.connected()) await wallet.restore().catch(() => null);
  await onWalletChanged();
}

/** In paper the header's right-hand button starts the practice account over. */
async function resetPaper() {
  const s = panel.broker.summary?.();
  const ok = await askConfirm(
    'Start the practice account over',
    `This wipes the paper balance back to ${fmtUsd(PAPER_START_BALANCE)} and forgets every position, order and fill.`
    + (s ? ` It is at ${fmtUsd(s.equity)} now, ${fmtUsd(s.pnl, { sign: true })} over ${s.trades} fill${s.trades === 1 ? '' : 's'}.` : ''),
    'Start over',
    true,
  );
  if (!ok || !panel) return;
  panel.broker.reset();
  setLines(null);
  status(`Practice account reset to ${fmtUsd(PAPER_START_BALANCE)}`, 'ok');
}

async function openWalletMenu() {
  const session = wallet.connected();
  if (!session) return;
  const agentAddr = panel.agentAddress;
  const validUntil = panel.broker.state.agent?.validUntil;
  const lines = [
    `Wallet ${wallet.shortAddress(session.address)} via ${session.name}.`,
    agentAddr ? `Trade key ${wallet.shortAddress(agentAddr)}${validUntil ? `, valid until ${new Date(validUntil).toISOString().slice(0, 10)}` : ''}.` : 'No trade key on this device yet.',
    `Revoke it any time at ${webBase().replace('https://', '')} under API.`,
  ];
  const ok = await askConfirm('Wallet', lines.join('\n'), 'Disconnect', true);
  if (!ok) return;
  /* Disconnecting FORGETS the local key as well. Leaving an approved agent key behind on a
     device somebody has just walked away from is the opposite of what the button says. */
  await clearAgent(session.address).catch(() => {});
  wallet.disconnect();
  status('Disconnected. The trade key on this device was deleted; the approval on Hyperliquid stays until you revoke or it expires.', 'ok');
}
