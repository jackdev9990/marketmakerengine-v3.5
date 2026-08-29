/* ONE SHAPE FOR "THE ACCOUNT", whether the money is real or not.
 *
 * The ticket, the ledger and the chart layer should not know which they are driving. They ask a
 * broker for the account and tell it to place, cancel and close; one broker signs and posts to
 * Hyperliquid, the other keeps a balance in this browser. That is the whole abstraction, and the
 * reason for it is not tidiness: it is that a paper mode built as a SEPARATE screen would drift
 * from the live one within a week, and then the practice would stop being practice.
 *
 * So there is exactly one order form in this product. What changes is who fills it.
 */
import { createAccount } from './account.js';
import {
  placeMarketOrder, placeLimitOrder, cancelOrder, cancelOrders, closePosition, setLeverage,
  assetInfo, modifyOrder,
} from './exchange.js';
import { makeCloid } from './format.js';
import { createPaper } from './paper.js';

/** The live broker: an agent-signed Hyperliquid account. */
export function createLiveBroker() {
  const account = createAccount();
  let agent = null;

  const need = () => {
    if (!agent?.account) throw new Error('trade: enable trading first');
    return agent.account;
  };

  return {
    paper: false,
    live: true,

    subscribe: (fn) => account.subscribe(fn),
    get state() { return account.state; },

    attach: (address) => account.attach(address),
    detach: () => account.detach(),
    /** The decrypted agent handle. Set by the panel once trading is enabled. */
    setAgent: (next) => { agent = next; },
    get agent() { return agent; },

    assetInfo,

    /* Prices arrive on the account feed for the live path, so these are no-ops - the panel calls
       them unconditionally and the broker decides whether they mean anything. */
    setPrices() {},
    setMeta() {},

    placeMarket: ({ coin, isBuy, size, sizeUsd, reduceOnly, tpPx, slPx, cloid }) => placeMarketOrder({
      agentAccount: need(), coin, isBuy, size, sizeUsd, reduceOnly, tpPx, slPx, cloid: cloid || makeCloid(),
    }),

    placeLimit: ({ coin, isBuy, limitPx, size, sizeUsd, tif, reduceOnly, tpPx, slPx, cloid }) => placeLimitOrder({
      agentAccount: need(), coin, isBuy, limitPx, size, sizeUsd, tif, reduceOnly, tpPx, slPx, cloid: cloid || makeCloid(),
    }),

    cancel: ({ coin, oid }) => cancelOrder({ agentAccount: need(), coin, oid }),
    modify: ({ coin, order, limitPx }) => modifyOrder({ agentAccount: need(), coin, order, limitPx }),
    cancelMany: ({ orders }) => cancelOrders({ agentAccount: need(), orders }),

    close: ({ coin, positionSize, fraction }) => closePosition({
      agentAccount: need(), coin, positionSize, fraction, cloid: makeCloid(),
    }),

    setLeverage: ({ coin, leverage, isCross }) => setLeverage({ agentAccount: need(), coin, leverage, isCross }),

    destroy: () => account.detach(),
  };
}

/**
 * The broker for a mode. Paper needs no wallet, no agent and no network - which is exactly why it
 * is the mode somebody can be trading in ten seconds after finding this site.
 */
export function createBroker(mode) {
  return mode === 'paper' ? createPaper() : createLiveBroker();
}
