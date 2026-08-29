/* The one door to the vendored Hyperliquid SDK, and it only opens when somebody trades.
 *
 * web/vendor/hl.js is 170 KiB of msgpack, secp256k1 and EIP-712 machinery. A chart that nobody
 * is trading from should never pay for it, so nothing in this tree imports it statically: every
 * module goes through `hl()`, which imports it on first use and hands back the same namespace
 * afterwards. Two callers racing during the panel's first paint share one download - the promise
 * is cached, not the result.
 */
let pending = null;

export function hl() {
  if (!pending) {
    pending = import('/vendor/hl.js').catch((err) => {
      /* Let the next attempt retry rather than caching the failure forever - the usual cause is
         a flaky first load, not a missing file. */
      pending = null;
      throw new Error(`trade: the Hyperliquid signing bundle failed to load (${err?.message || err})`);
    });
  }
  return pending;
}

/** True once the bundle is in memory - the UI uses it to decide whether to show a spinner. */
export const sdkLoaded = () => !!pending;
