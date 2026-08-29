/* CONNECTING A WALLET, without a wallet SDK.
 *
 * Every kit that does this - RainbowKit, ConnectKit, Privy, Web3Modal - ships a React tree, a
 * state library and a modal design that is not ours, for a job that is two browser events and
 * three RPC calls. This app is hand-written ES modules with no bundler; adding a megabyte of
 * somebody else's framework so a person can press "connect" would be the tail wagging the dog.
 *
 * So: EIP-6963. Wallets announce themselves on a window event with a name, an icon and a stable
 * rdns id, and a page asks them to by dispatching one. That is the modern discovery mechanism and
 * every current extension implements it - MetaMask, Rabby, OKX, Phantom, Coinbase, Brave. The old
 * `window.ethereum` is kept as a fallback for the ones that have not caught up, and because inside
 * a mobile wallet's own browser it is often the only thing there.
 *
 * WHAT IS NOT HERE, on purpose: WalletConnect. It is the right answer for "phone browser, wallet
 * app on the same phone", and it is also a large dependency with a relay service and a project
 * id. Until that is worth its weight, the phone story is the wallet's in-app browser, which lands
 * on the injected path above and works today. The connector interface below is deliberately the
 * shape WalletConnect's provider already has, so adding it later is a new entry in this file and
 * nothing else changing.
 *
 * This module signs NOTHING by itself. It hands back a `signTypedData` that forwards to the
 * wallet, which is what the one-time agent approval needs, and that is the only signature the
 * master wallet is ever asked for.
 */
const LAST_KEY = 'orderflow.trade.lastWallet.v1';

/* Providers announce asynchronously, so the list is built as soon as anything asks for it and
   kept - a page that asks at click time and waits 50ms for the answer feels broken on the click.
 *
 * NOT at module load, though. Announcing means dispatching a window event, and this module is
 * imported by a graph the deploy boot-checks under node with a minimal DOM - where doing DOM work
 * on import is an import that throws. It is also simply wrong: a chart nobody is trading from
 * should not be interrogating the browser's wallets. Discovery starts the first time somebody
 * asks who is here, and the request event is re-dispatched then, which is exactly what the
 * protocol is for - every wallet answers again. */
const announced = new Map(); // rdns -> { info, provider }
let listening = false;
const watchers = new Set();

/* Re-entrancy guard, and it is not theoretical: a wallet answers the request event SYNCHRONOUSLY,
   our handler notifies the watchers, a watcher reads the list, and if reading the list asked again
   the two events call each other until the stack ends. That is exactly what happened - a blank
   page and a wall of RangeError - the first time discovery was made lazy. An ask that arrives
   while we are handling an answer is dropped: the answer we are handling IS the up-to-date one. */
let asking = false;

export function startDiscovery() {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  if (!listening) {
    listening = true;
    window.addEventListener('eip6963:announceProvider', (ev) => {
      const detail = ev?.detail;
      if (!detail?.info?.rdns || !detail.provider) return;
      announced.set(detail.info.rdns, { info: detail.info, provider: detail.provider });
      for (const fn of watchers) { try { fn(list()); } catch { /* a watcher must not break discovery */ } }
    });
  }
  if (asking) return;
  asking = true;
  /* Asked every time it is called: a wallet installed, unlocked or enabled since the last ask
     answers now. Callers are the panel opening, a connect and a session restore - never a plain
     read of the list. */
  try { window.dispatchEvent(new Event('eip6963:requestProvider')); } finally { asking = false; }
}

/* The injected fallback, described the way a 6963 entry is so the UI has one shape to render.
   Named for what it is rather than guessed at: a page that calls every injected provider
   "MetaMask" is wrong about half the time and it is wrong in the reader's favourite direction. */
function injectedEntry() {
  const p = typeof window !== 'undefined' ? window.ethereum : null;
  if (!p) return null;
  const name = p.isRabby ? 'Rabby'
    : p.isMetaMask ? 'MetaMask'
    : p.isCoinbaseWallet ? 'Coinbase Wallet'
    : p.isOkxWallet || p.isOKExWallet ? 'OKX Wallet'
    : p.isTrust ? 'Trust Wallet'
    : 'Browser wallet';
  return { info: { rdns: 'injected', name, icon: null }, provider: p };
}

/** Every wallet this browser can offer, 6963 first, the injected one only if it is not a dupe. */
export function list() {
  const out = [...announced.values()];
  const inj = injectedEntry();
  if (inj && !out.some((e) => e.provider === inj.provider)) out.push(inj);
  return out;
}

/** Call `fn` whenever a new wallet announces itself. Returns the unsubscribe. */
export function onList(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

function find(rdns) {
  if (!rdns) return null;
  if (rdns === 'injected') return injectedEntry();
  return announced.get(rdns) || null;
}

/* ------------------------------------------------------------------ session */

let current = null; // { rdns, name, provider, address, chainId }
const changeWatchers = new Set();

function announceChange() {
  for (const fn of changeWatchers) { try { fn(current); } catch { /* a watcher must not break the session */ } }
}

/** Call `fn` on connect, disconnect, account switch and chain switch. Returns the unsubscribe. */
export function onChange(fn) {
  changeWatchers.add(fn);
  return () => changeWatchers.delete(fn);
}

/** The connected wallet, or null. */
export const connected = () => current;

function bind(entry) {
  const { provider } = entry;
  /* Wallets fire these forever once bound, including after our own disconnect, so both handlers
     check that this provider is still the live one before touching state. */
  provider.on?.('accountsChanged', (accounts) => {
    if (current?.provider !== provider) return;
    const next = accounts?.[0] || null;
    if (!next) { current = null; forget(); announceChange(); return; }
    current = { ...current, address: next };
    remember();
    announceChange();
  });
  provider.on?.('chainChanged', (chainIdHex) => {
    if (current?.provider !== provider) return;
    current = { ...current, chainId: Number(chainIdHex) };
    announceChange();
  });
}

const remember = () => { try { localStorage.setItem(LAST_KEY, JSON.stringify({ rdns: current.rdns, address: current.address })); } catch { /* session only */ } };
const forget = () => { try { localStorage.removeItem(LAST_KEY); } catch { /* nothing to do */ } };

/**
 * Connect a wallet by its rdns. This is the call that pops the wallet open, so it happens on a
 * click and never on load.
 */
export async function connect(rdns) {
  startDiscovery();
  const entry = find(rdns) || list()[0];
  if (!entry) throw new Error('trade: no wallet extension found in this browser');
  const accounts = await entry.provider.request({ method: 'eth_requestAccounts' });
  const address = accounts?.[0];
  if (!address) throw new Error('trade: the wallet returned no account');
  const chainIdHex = await entry.provider.request({ method: 'eth_chainId' }).catch(() => '0x1');
  current = {
    rdns: entry.info.rdns,
    name: entry.info.name,
    icon: entry.info.icon || null,
    provider: entry.provider,
    address,
    chainId: Number(chainIdHex),
  };
  bind(entry);
  remember();
  announceChange();
  return current;
}

/**
 * Re-attach to the wallet this browser used last WITHOUT a popup. `eth_accounts` returns the
 * already-authorised account or an empty list; it never prompts. This is what makes a refresh
 * keep the panel signed in, which is the difference between a tool and a demo.
 */
export async function restore() {
  startDiscovery();
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LAST_KEY) || 'null'); } catch { saved = null; }
  if (!saved?.rdns) return null;
  /* A 6963 announcement can land after us. One frame of patience costs nothing on a page that is
     already loading a chart, and it is the difference between restoring and not. */
  let entry = find(saved.rdns);
  if (!entry) {
    await new Promise((r) => setTimeout(r, 120));
    entry = find(saved.rdns);
  }
  if (!entry) return null;
  const accounts = await entry.provider.request({ method: 'eth_accounts' }).catch(() => []);
  const address = accounts?.[0];
  if (!address) return null;
  const chainIdHex = await entry.provider.request({ method: 'eth_chainId' }).catch(() => '0x1');
  current = {
    rdns: entry.info.rdns,
    name: entry.info.name,
    icon: entry.info.icon || null,
    provider: entry.provider,
    address,
    chainId: Number(chainIdHex),
  };
  bind(entry);
  announceChange();
  return current;
}

/**
 * Forget the wallet HERE. There is no such thing as a page revoking its own permission in a
 * wallet - only the wallet can do that - so this clears our session and says so honestly rather
 * than claiming to have disconnected something.
 */
export function disconnect() {
  current = null;
  forget();
  announceChange();
}

/**
 * The master wallet as an EIP-712 signer, in the shape the Hyperliquid SDK consumes. The SDK
 * calls signTypedData({ domain, types, primaryType, message }) and expects a hex signature; a
 * browser wallet wants that same object JSON-encoded through eth_signTypedData_v4.
 *
 * getChainId comes from the wallet's ACTUAL connected chain rather than a constant. Hyperliquid
 * embeds it in the signed payload and verifies the recovered signer, so the honest value is the
 * one the user is really on - hardcoding a chain here is how a signature ends up valid for a
 * payload nobody agreed to.
 */
export function signerAdapter(session = current) {
  if (!session?.address) throw new Error('trade: no wallet is connected');
  return {
    async signTypedData(params) {
      const payload = {
        domain: params.domain,
        types: params.types,
        primaryType: params.primaryType,
        message: params.message,
      };
      return session.provider.request({
        method: 'eth_signTypedData_v4',
        params: [session.address, JSON.stringify(payload)],
      });
    },
    async getAddresses() { return [session.address]; },
    async getChainId() { return Number(session.chainId || 1); },
  };
}

/** 0x1234...abcd, the way every wallet UI prints an address. */
export const shortAddress = (a) => (a ? `${a.slice(0, 6)}...${a.slice(-4)}` : '');
