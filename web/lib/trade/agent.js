/* THE AGENT KEY: a trade-only Hyperliquid wallet, generated in this browser, never sent anywhere.
 *
 * WHY A STORED KEY IS ACCEPTABLE HERE, stated plainly because a private key in a web page
 * deserves the argument rather than a shrug:
 *
 * A Hyperliquid agent (API) wallet is authorised by the master account to place orders, cancel
 * them and set leverage. By the exchange's own design it CANNOT withdraw, transfer or move funds
 * out - usdSend, spotSend, withdraw3 and usdClassTransfer are all refused unless the MASTER key
 * signs them. So the worst case if this key ever leaves the device is bounded, in-place trading
 * on an account the owner can revoke from Hyperliquid's own site in one click. It is not a path
 * to the money. That is the entire safety thesis, and widening what this key may do would end it.
 *
 * AT REST it is AES-GCM ciphertext in IndexedDB, wrapped under a non-extractable WebCrypto key
 * that lives in the same store. Non-extractable means the browser holds the raw bytes outside
 * JavaScript's reach: our own code cannot read the wrapping key back out, so it cannot be
 * serialised, logged or posted anywhere. The honest limit, since half a security note is worse
 * than none: this does NOT defend against script running on this origin, which can simply ask us
 * to decrypt. What bounds that case is the trade-only authority above, not the storage scheme.
 *
 * The record is keyed by NETWORK and master address together. A testnet agent and a mainnet
 * agent are different approvals on different chains, and one accidentally standing in for the
 * other is the exact class of mistake this file exists to make impossible.
 *
 * Ported from the HyperDiscipline routing tier (agentKey.js), which was written and audited for
 * this purpose. No Hyperliquid call happens here - this is key lifecycle only.
 */
import { hl } from './sdk.js';
import { getNetwork } from './env.js';

const DB_NAME = 'liquiditycharts-trade';
const DB_VERSION = 1;
const STORE = 'agent';
const KEK_FIELD = 'kek';
const CIPHER_FIELD = 'cipher';
const ADDR_FIELD = 'agentAddress';

function assertCryptoAvailable() {
  if (typeof crypto === 'undefined' || typeof crypto.subtle === 'undefined' || typeof indexedDB === 'undefined') {
    throw new Error('trade: secure key storage needs WebCrypto and IndexedDB, which this browser is not giving us. On iOS that usually means a private window.');
  }
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('trade: IndexedDB would not open'));
  });
}

const idbGet = (db, key) => new Promise((resolve, reject) => {
  const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
  req.onsuccess = () => resolve(req.result ?? null);
  req.onerror = () => reject(req.error ?? new Error('trade: IndexedDB read failed'));
});

const idbPut = (db, key, value) => new Promise((resolve, reject) => {
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put(value, key);
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error ?? new Error('trade: IndexedDB write failed'));
});

const idbDelete = (db, key) => new Promise((resolve, reject) => {
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).delete(key);
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error ?? new Error('trade: IndexedDB delete failed'));
});

/* Network first so a store dump reads as two obvious groups rather than one mixed list. */
function recordKey(masterAddress) {
  if (!masterAddress || typeof masterAddress !== 'string') {
    throw new Error('trade: an agent key is scoped to a wallet, and no wallet was given');
  }
  return `${getNetwork()}:${masterAddress.toLowerCase()}`;
}

/* extractable=false. The browser keeps the raw wrapping key where script cannot reach it. */
const generateKek = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

function hexToBytes(hex) {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToHex(bytes) {
  let hex = '0x';
  for (const b of bytes) hex += b.toString(16).padStart(2, '0');
  return hex;
}

async function encryptPrivateKey(kek, privateKeyHex) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = hexToBytes(privateKeyHex);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kek, plaintext);
  plaintext.fill(0);
  return { iv, ciphertext: new Uint8Array(ct) };
}

async function decryptPrivateKey(kek, cipher) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: cipher.iv }, kek, cipher.ciphertext);
  return bytesToHex(new Uint8Array(pt));
}

/* The handle carries the signer and its public address and NOT the private key: an object that
   holds the secret is one console.log or one error report away from leaking it. */
async function makeAgentHandle(privateKeyHex) {
  const { privateKeyToAccount } = await hl();
  const account = privateKeyToAccount(privateKeyHex);
  return { account, address: account.address };
}

/** The agent for this wallet on this network, decrypted into memory, or null if there is none. */
export async function loadAgent(masterAddress) {
  assertCryptoAvailable();
  const db = await openDb();
  try {
    const rec = await idbGet(db, recordKey(masterAddress));
    if (!rec || !rec[KEK_FIELD] || !rec[CIPHER_FIELD]) return null;
    return await makeAgentHandle(await decryptPrivateKey(rec[KEK_FIELD], rec[CIPHER_FIELD]));
  } finally { db.close(); }
}

/**
 * The existing agent, or a brand new one generated and stored encrypted. Generating authorises
 * NOTHING on its own - the master wallet has to approve the address this returns before it can
 * sign a single order. `forceNew` rotates, for when somebody revoked the old one upstream.
 */
export async function getOrCreateAgent(masterAddress, opts = {}) {
  assertCryptoAvailable();
  const key = recordKey(masterAddress);
  const db = await openDb();
  try {
    if (!opts.forceNew) {
      const existing = await idbGet(db, key);
      if (existing && existing[KEK_FIELD] && existing[CIPHER_FIELD]) {
        return await makeAgentHandle(await decryptPrivateKey(existing[KEK_FIELD], existing[CIPHER_FIELD]));
      }
    }
    const { generatePrivateKey, privateKeyToAccount } = await hl();
    const privateKeyHex = generatePrivateKey();
    const account = privateKeyToAccount(privateKeyHex);
    const kek = await generateKek();
    const cipher = await encryptPrivateKey(kek, privateKeyHex);
    await idbPut(db, key, {
      [KEK_FIELD]: kek,
      [CIPHER_FIELD]: cipher,
      [ADDR_FIELD]: account.address,
      createdAt: Date.now(),
    });
    return { account, address: account.address };
  } finally { db.close(); }
}

/** The stored agent ADDRESS - public information, readable without touching the secret. */
export async function getAgentAddress(masterAddress) {
  assertCryptoAvailable();
  const db = await openDb();
  try {
    const rec = await idbGet(db, recordKey(masterAddress));
    return rec?.[ADDR_FIELD] ?? null;
  } finally { db.close(); }
}

/** Forget the agent for this wallet and network. Idempotent. */
export async function clearAgent(masterAddress) {
  assertCryptoAvailable();
  const db = await openDb();
  try { await idbDelete(db, recordKey(masterAddress)); } finally { db.close(); }
}
