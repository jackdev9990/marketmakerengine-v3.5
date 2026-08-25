/* THE TRADE COLUMN.
 *
 * A docked column on the right of the chart, the same furniture the order book uses: an aside
 * with a drag handle on its left edge and a width that survives a reload. It is deliberately not
 * a floating window - an order ticket is something you sit in front of while you watch the tape,
 * not something you consult and dismiss, and a window that covers the chart you are trading off
 * is worse than no window.
 *
 * FOUR STATES, and the panel is only ever in one of them:
 *
 *   blocked    the region check said no. Nothing else renders; the charts carry on as normal.
 *   connect    no wallet. A list of the wallets this browser actually has, and nothing else.
 *   enable     a wallet, but no agent approved on this network. One button, one signature.
 *   ready      the ticket, the position and the ledger.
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
import { createAccount } from './account.js';
import { assetInfo, approveAgent, listAgents } from './exchange.js';
import { getOrCreateAgent, loadAgent, clearAgent, getAgentAddress } from './agent.js';
import { hlCoinFor, resetSymbolMemo } from './symbol.js';
import { setLines } from './lines.js';
import * as wallet from './wallet.js';
import { geoVerdict, blockedText, resetGate } from './gate.js';
import { getNetwork, setNetwork, armMainnet, mainnetArmed, networkLabel, webBase, isTestnet } from './env.js';
import { fmtUsd } from './format.js';
import { askConfirm, notice } from '../ask.js';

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
const maxW = () => Math.max(MIN_W, Math.round(innerWidth * 0.5));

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
  /* Outermost on the right, past the book and the tape, so the three right-hand columns keep one
     order however they are switched on. */
  stage.appendChild(root);

  panel = {
    el: root, handle, body, api,
    account: createAccount(),
    coin: null,
    asset: null,
    agent: null,
    agentAddress: null,
    verdict: null,
    state: 'connect',
    ticket: null,
    ledger: null,
    unsubs: [],
    width: 0,
  };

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

  /* The account feed drives everything below the header, so one subscription re-renders the
     whole lower half rather than each piece polling for itself. */
  panel.unsubs.push(panel.account.subscribe(() => {
    if (!panel) return;
    refreshAgentState();
    panel.ledger?.render();
    panel.ticket?.render();
    paintAccountBar();
    pushLines();
  }));

  /* Ask the browser's wallets to announce themselves NOW, so the connect list is populated by the
     time the panel has finished painting rather than a frame after the first click. */
  wallet.startDiscovery();
  panel.unsubs.push(wallet.onChange(() => { if (panel) onWalletChanged(); }));
  panel.unsubs.push(wallet.onList(() => { if (panel && panel.state === 'connect') paint(); }));

  paint();
  boot();
}

/* THE CHART'S COPY of what the account is holding. Pushed rather than pulled: the draw loop runs
 * sixty times a second and must not reach into a panel that may not exist, so the panel hands the
 * layer a flat record whenever the account changes and the chart just draws whatever is there.
 * The symbol travels WITH it, so a frame drawn for a different instrument renders nothing. */
function pushLines() {
  if (!panel) return;
  const symbol = panel.api.symbol?.() || null;
  if (!symbol || !panel.coin || panel.state !== 'ready') { setLines(null); return; }
  const acct = panel.account.state;
  setLines({
    symbol,
    coin: panel.coin,
    dp: panel.asset?.szDecimals ?? 1,
    position: acct.positions.find((p) => p.coin === panel.coin) || null,
    orders: acct.openOrders.filter((o) => o.coin === panel.coin),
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
  panel.account.detach();
  panel.el.remove();
  if (onViewportResize) { removeEventListener('resize', onViewportResize); onViewportResize = null; }
  panel = null;
}

export const tradePanelOpen = () => !!panel;

/** The chart changed instrument. Re-resolve the coin and tell the ticket. */
export function syncTradePanel() { if (panel) repoint(); }

/** Put a price into the ticket - the chart's own click-to-price lands here. */
export function tradePanelSetPrice(px) { panel?.ticket?.setPrice(px); }

/* ------------------------------------------------------------------- boot */

async function boot() {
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
  const coin = await hlCoinFor(symbol).catch(() => null);
  if (!panel) return;
  panel.coin = coin;
  panel.asset = null;
  if (coin) {
    try { panel.asset = await assetInfo(coin); } catch { panel.asset = null; }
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
    await panel.account.detach();
    panel.state = 'connect';
    paint();
    return;
  }
  panel.agentAddress = await getAgentAddress(session.address).catch(() => null);
  panel.agent = await loadAgent(session.address).catch(() => null);
  await panel.account.attach(session.address);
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
  const acct = panel.account.state;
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
    ? `Trading ${panel.coin} perpetual on Hyperliquid`
    : `${symbol} is not listed as a Hyperliquid perpetual`;
  netEl.textContent = networkLabel();
  netEl.classList.toggle('is-live', !isTestnet());
  const session = wallet.connected();
  walletEl.textContent = session ? wallet.shortAddress(session.address) : '';
  walletEl.hidden = !session;
}

function paintAccountBar() {
  if (!panel?.acctBar) return;
  const a = panel.account.state;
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
  netEl.title = 'Switch between Hyperliquid testnet and mainnet';
  netEl.addEventListener('click', switchNetwork);
  const walletEl = el('button', 'ctl tp-wallet');
  walletEl.title = 'Wallet and agent';
  walletEl.addEventListener('click', openWalletMenu);
  const close = el('button', 'ctl icon tp-x', '×');
  close.title = 'Close the trade column';
  close.addEventListener('click', () => panel.api.closed?.());
  head.append(coinEl, netEl, el('span', 'spacer'), walletEl, close);
  body.appendChild(head);
  panel.head = { coinEl, netEl, walletEl };

  const acctBar = el('div', 'tp-acct');
  acctBar.hidden = true;
  body.appendChild(acctBar);
  panel.acctBar = acctBar;

  const status = el('div', 'tp-status');
  status.hidden = true;
  body.appendChild(status);
  panel.statusEl = status;
  /* A message must survive the repaint that follows the thing it is reporting on. Enabling
     trading rebuilds this whole body one line after it says "Trading enabled", and a receipt that
     is destroyed by its own consequence is a receipt nobody ever sees. */
  if (panel.lastStatus && Date.now() - panel.lastStatus.at < 8000) {
    status.textContent = panel.lastStatus.text;
    status.className = `tp-status is-${panel.lastStatus.kind}`;
    status.hidden = false;
  }

  const main = el('div', 'tp-main');
  body.appendChild(main);

  if (panel.state === 'blocked') paintBlocked(main);
  else if (panel.state === 'connect') paintConnect(main);
  else if (panel.state === 'enable') paintEnable(main);
  else paintReady(main);

  paintHeader();
  paintAccountBar();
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

  const go = el('button', 'btn primary tp-enablebtn', `Enable trading on ${networkLabel()}`);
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
    const box = el('div', 'tp-note');
    box.append(
      el('h3', null, 'Not on Hyperliquid'),
      el('p', null, `${panel.api.symbol?.() || 'This instrument'} has no Hyperliquid perpetual, so there is nothing to trade from this chart.`),
      el('p', 'tp-dim', 'Switch the chart to a market Hyperliquid lists and the ticket comes back.'),
    );
    host.appendChild(box);
    /* The ledger still belongs here: positions and orders in OTHER markets are the reason a
       person opens this column while looking at a chart they are not trading. */
    panel.ledger = createLedger(host, ledgerCtx());
    return;
  }
  panel.ticket = createTicket(host, ticketCtx());
  panel.ledger = createLedger(host, ledgerCtx());
  panel.ticket.sync();
}

function ticketCtx() {
  return {
    coin: () => panel?.coin || null,
    asset: () => panel?.asset || null,
    account: () => panel?.account.state || null,
    agent: () => panel?.agent || null,
    mark: () => (panel?.coin ? panel.account.state.marks?.[panel.coin] : NaN),
    chartPrice: () => Number(panel?.api.price?.()) || NaN,
    status,
  };
}

function ledgerCtx() {
  return {
    coin: () => panel?.coin || null,
    asset: () => panel?.asset || null,
    account: () => panel?.account.state || null,
    agent: () => panel?.agent || null,
    status,
    onPickPrice: (px) => panel?.ticket?.setPrice(px),
  };
}

/* ------------------------------------------------------------------ status */

let statusTimer = null;
function status(text, kind = 'ok') {
  if (!panel?.statusEl) return;
  panel.lastStatus = { text, kind, at: Date.now() };
  const s = panel.statusEl;
  s.textContent = text;
  s.className = `tp-status is-${kind}`;
  s.hidden = false;
  clearTimeout(statusTimer);
  /* An error stays until something replaces it. Anything else is a receipt, and a receipt that
     sits there forever becomes furniture nobody reads. */
  if (kind !== 'error') {
    statusTimer = setTimeout(() => {
      if (panel?.statusEl === s) s.hidden = true;
      if (panel?.lastStatus?.text === text) panel.lastStatus = null;
    }, 6000);
  }
}

/* ------------------------------------------------------------ the two menus */

async function switchNetwork() {
  const session = wallet.connected();
  if (!isTestnet()) {
    setNetwork('testnet');
    await afterNetworkChange();
    status('Back on testnet', 'ok');
    return;
  }
  if (!session) {
    await notice('Connect first', 'Connect the wallet you want to trade with before switching to mainnet - the confirmation is recorded against that wallet.');
    return;
  }
  if (!mainnetArmed(session.address)) {
    const ok = await askConfirm(
      'Trade with real money',
      `Mainnet orders are placed with real funds from ${wallet.shortAddress(session.address)} and cannot be undone. Place one small order first and confirm it lands where you expect.`,
      'Use mainnet',
      true,
    );
    if (!ok) return;
    armMainnet(session.address);
  }
  setNetwork('mainnet', session.address);
  await afterNetworkChange();
  status('Mainnet. Orders are real from here.', 'warn');
}

async function afterNetworkChange() {
  resetSymbolMemo();
  resetGate();
  panel.agent = null;
  panel.agentAddress = null;
  panel.approvedAt = 0;
  await panel.account.detach();
  panel.verdict = await geoVerdict({ fresh: true });
  if (!panel) return;
  if (!panel.verdict?.allowed) { panel.state = 'blocked'; paint(); return; }
  await repoint();
  await onWalletChanged();
}

async function openWalletMenu() {
  const session = wallet.connected();
  if (!session) return;
  const agentAddr = panel.agentAddress;
  const validUntil = panel.account.state.agent?.validUntil;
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
