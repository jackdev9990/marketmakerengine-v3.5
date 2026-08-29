/* The gate every signing action clears first.
 *
 * `assertAllowed()` is called at the top of the agent approval and at the top of every order.
 * It throws a `RoutingBlocked` with a reason the panel can print, and it FAILS CLOSED: a server
 * that will not answer is a no, not a yes.
 *
 * WHY THERE IS A CACHE. The approval is a once-per-month event and can afford a round trip. An
 * order cannot: the click that sends it is the one place on this site where a hundred and fifty
 * milliseconds is a real cost, and a gate that adds a request to every order is a gate people
 * would ask to have removed. So the verdict is held for ten minutes and refreshed in the
 * background as it ages. The approval path always asks live - `assertAllowed({ fresh: true })` -
 * because that is the moment authority is granted.
 *
 * Ten minutes is a deliberate number: long enough that a session of trading costs one request,
 * short enough that somebody who moves is re-checked while they are still in the same session.
 */
const TTL_MS = 10 * 60 * 1000;

export class RoutingBlocked extends Error {
  constructor(reason, verdict) {
    super(reason || 'routing_blocked');
    this.name = 'RoutingBlocked';
    this.reason = reason || 'routing_blocked';
    this.verdict = verdict || null;
  }
}

let cached = null;   // { at, verdict }
let inflight = null;

/** The read-only verdict, for rendering. Never throws - a failure reads as "not allowed". */
export async function geoVerdict({ fresh = false } = {}) {
  if (!fresh && cached && Date.now() - cached.at < TTL_MS) return cached.verdict;
  try {
    const res = await fetch('/api/trade/geo', { cache: 'no-store' });
    if (!res.ok) return { allowed: false, reason: 'gate_unavailable' };
    const v = await res.json();
    cached = { at: Date.now(), verdict: v };
    return v;
  } catch {
    return { allowed: false, reason: 'gate_unavailable' };
  }
}

/**
 * The authoritative check. Throws RoutingBlocked unless the server says this request may route.
 * Concurrent callers share one request - a panel that fires three of these on open should make
 * one round trip, not three.
 */
export async function assertAllowed({ fresh = false } = {}) {
  if (!fresh && cached && Date.now() - cached.at < TTL_MS) {
    if (cached.verdict?.allowed) return cached.verdict;
    throw new RoutingBlocked(cached.verdict?.reason || 'region_restricted', cached.verdict);
  }
  if (!inflight) {
    inflight = (async () => {
      let res;
      try {
        res = await fetch('/api/trade/session', { method: 'POST', cache: 'no-store' });
      } catch {
        throw new RoutingBlocked('gate_unavailable');
      }
      let v = null;
      try { v = await res.json(); } catch { v = null; }
      if (res.status === 451) {
        cached = { at: Date.now(), verdict: v || { allowed: false } };
        throw new RoutingBlocked(v?.reason || 'region_restricted', v);
      }
      if (!res.ok) throw new RoutingBlocked('gate_unavailable', v);
      cached = { at: Date.now(), verdict: v || { allowed: true } };
      return cached.verdict;
    })().finally(() => { inflight = null; });
  }
  return inflight;
}

/** Drop the held verdict - used when the panel is re-opened after a long idle. */
export function resetGate() { cached = null; }

/** English for the panel. One sentence, no apology, says what to do where that is knowable. */
export function blockedText(reason) {
  switch (reason) {
    case 'restricted_country':
    case 'region_restricted':
    case 'restricted_region':
      return 'Trading is not available in your region. Charts and data are unaffected.';
    case 'undetermined':
    case 'lookup_unavailable':
    case 'no_client_address':
      return 'We could not determine your region, so trading stays off. A VPN or a privacy proxy is the usual cause.';
    case 'gate_unavailable':
      return 'The trading check is not answering right now. Try again in a moment.';
    default:
      return 'Trading is unavailable right now.';
  }
}
