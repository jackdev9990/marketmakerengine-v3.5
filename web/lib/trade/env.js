/* WHICH HYPERLIQUID. The one switch in this tree that decides whether an order is play money.
 *
 * It defaults to TESTNET and it stays there until somebody deliberately moves it, because the
 * signing path below it had never placed a live order on the day it was written. A first order
 * is where a wrong tick size, a wrong asset index or a wrong signature domain shows up, and the
 * only sane place to find that out is an account with no money in it.
 *
 * Moving to mainnet is not a toggle we flip on someone's behalf and it is not a setting that can
 * be reached by mis-clicking: `setNetwork('mainnet')` throws unless `armMainnet()` was called
 * first, and the only caller of that is the confirm dialog the owner has to read and accept. The
 * acknowledgement is recorded with the address that accepted it, so a different wallet on the
 * same browser gets the question again.
 *
 * Storage is localStorage rather than the chart settings file on purpose: the settings blob is
 * exported, imported and shared between workspaces, and which exchange somebody's real money
 * goes to is not a thing that should ride along inside a chart layout.
 */
const KEY_NET = 'orderflow.trade.network.v2';
const KEY_ACK = 'orderflow.trade.mainnetAck.v1';

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: session only */ } };

/**
 * THREE MODES, and the panel is only ever in one:
 *
 *   paper     a balance in this browser, filled against the live tape. No wallet, no exchange
 *             account, nothing to deposit. This is the DEFAULT, because it is the only one
 *             somebody can be trading in ten seconds after finding this site.
 *   testnet   real Hyperliquid signing, play money.
 *   mainnet   real Hyperliquid signing, real money, and it has to be asked for.
 *
 * Anything unrecognised - including a cleared store - reads as paper.
 */
export function getMode() {
  const v = read(KEY_NET);
  return v === 'mainnet' || v === 'testnet' ? v : 'paper';
}

export const isPaper = () => getMode() === 'paper';

/** Which Hyperliquid the SIGNING tier points at. Paper never reaches it; testnet is the default. */
export const isTestnet = () => getMode() !== 'mainnet';

/** Kept for callers that only care which network the live path uses. */
export const getNetwork = () => (getMode() === 'mainnet' ? 'mainnet' : 'testnet');

/** Record that a specific master wallet accepted the real-money warning. */
export function armMainnet(masterAddress) {
  if (!masterAddress) throw new Error('armMainnet: the wallet that accepted must be named');
  write(KEY_ACK, JSON.stringify({ address: String(masterAddress).toLowerCase(), at: Date.now() }));
}

/** Has THIS wallet accepted the real-money warning on this device? */
export function mainnetArmed(masterAddress) {
  if (!masterAddress) return false;
  try {
    const rec = JSON.parse(read(KEY_ACK) || 'null');
    return !!rec && rec.address === String(masterAddress).toLowerCase();
  } catch { return false; }
}

/**
 * Choose the network. Testnet is always allowed. Mainnet requires the connected wallet to have
 * accepted the warning first - a caller that has not shown it gets an exception, not an order.
 */
export function setMode(mode, masterAddress) {
  if (mode === 'paper') { write(KEY_NET, 'paper'); return 'paper'; }
  if (mode === 'testnet') { write(KEY_NET, 'testnet'); return 'testnet'; }
  if (!mainnetArmed(masterAddress)) {
    throw new Error('setMode: mainnet needs an explicit acknowledgement from this wallet first');
  }
  write(KEY_NET, 'mainnet');
  return 'mainnet';
}

/** HL's REST host for the current network. The SDK transports take `isTestnet`; this is for us. */
export const apiBase = () => (isTestnet()
  ? 'https://api.hyperliquid-testnet.xyz'
  : 'https://api.hyperliquid.xyz');

/** Where a human goes to check, or to revoke the agent by hand. */
export const webBase = () => (isTestnet()
  ? 'https://app.hyperliquid-testnet.xyz'
  : 'https://app.hyperliquid.xyz');

/** The word to print in the panel header. Short, because it sits in a badge. */
export const modeLabel = () => ({ paper: 'Paper', testnet: 'Testnet', mainnet: 'Mainnet' }[getMode()]);

/** One line under the badge saying what the mode actually means. */
export const modeBlurb = () => ({
  paper: 'A practice balance in this browser, filled against the live tape. No wallet needed.',
  testnet: "Hyperliquid's test network. Real signing, play money.",
  mainnet: 'Real orders with real money on Hyperliquid.',
}[getMode()]);

export const networkLabel = modeLabel;
