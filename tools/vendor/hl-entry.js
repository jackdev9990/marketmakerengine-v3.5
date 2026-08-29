/* The ONE module that reaches into node_modules.
 *
 * Everything else in web/ is a hand-written ES module the server ships verbatim; this file is the
 * single exception, and it exists because Hyperliquid's exchange actions are msgpack-hashed and
 * EIP-712 signed. That is not a wire format to hand-roll next to somebody's money - a signature
 * that is subtly wrong is not a bug that shows up in a screenshot, it is an order that either
 * does not exist or is not the one that was on screen. So the vendor SDK does the signing, and
 * esbuild flattens it into web/vendor/hl.js, which IS committed: the box runs `npm install` but
 * never a build step, and `git archive HEAD` is what reaches production.
 *
 * Keep this surface as small as it is. Every name added here is bytes on the wire of a page that
 * is a chart first and a trading panel second.
 */
export {
  HttpTransport,
  WebSocketTransport,
  InfoClient,
  ExchangeClient,
  SubscriptionClient,
} from '@nktkas/hyperliquid';

/* viem's account tier only - key generation and a local signer. Not the RPC client, not the
 * chains table, not the contract ABI machinery: the agent key never talks to a chain. */
export { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
