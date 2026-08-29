/* A FIVE-MINUTE VOLUME SURGE, which is the one thing in the reference channel that is not about
 * a position at all.
 *
 * Their row: "📊 #BTC 5m Volume Surge - $162.91M vs $11.78M avg, Δ -$124.22M sells". It is the
 * market saying something a liquidation cannot: a coin that normally turns over twelve million
 * dollars every five minutes just did a hundred and sixty, and nearly all of it was sold.
 *
 * THE RULE HERE IS OURS, AND IT IS MEASURED AGAINST THEIR RATE RATHER THAN COPIED FROM IT.
 * Their published output carries TWO of these in four days - #xyz:SNDK at $45.10M against a
 * $414.64K average (109x) and #BTC at $162.91M against $11.78M (13.8x) - and two samples cannot
 * pin a threshold. What two samples CAN do is bound one: both clear 12x, both clear $10M, and a
 * rule that admits their two rows and fires about as often as theirs does is as close to their
 * filter as anything honest gets. The rate is a counter (see status) so it can be checked against
 * their own after a day rather than argued about.
 *
 * The average is the trailing DAY of five-minute buckets for that coin, which is what makes the
 * comparison mean anything: a coin's volume has a shape over a day, and comparing a bucket to the
 * hour around it would call every European open a surge. A coin with less than three hours of
 * history behind it says nothing at all - a fresh listing's first bucket is infinitely above its
 * own average, and that is arithmetic rather than news.
 *
 * The stream is the one hlLiq already holds: every public trade on every coin it watches, which
 * costs nothing extra - this is a counter attached to a firehose that was already running.
 */

/** How the feed row is built. Notional and delta are dollars; `avg` is the trailing bucket mean. */
export interface SurgeEvent {
  ts: number;
  coin: string;
  usd: number;
  /** the trailing average this bucket is being called a surge against */
  avg: number;
  /** buys minus sells over the bucket, in dollars: negative is net selling */
  delta: number;
  /** the side the delta points at, so the row can be painted like every other row in the feed */
  side: 'long' | 'short';
  price: number;
  size: number;
  address: string;
  method: string;
  kind: 'surge';
}

const BUCKET_MS = 5 * 60_000;
/* A day of buckets behind the one being judged. */
const HISTORY = 288;
/* Three hours before a coin's average is worth comparing against. */
const MIN_HISTORY = 36;
/* Both of their observed rows clear these; see the header on why the pair is a bound and not a
   measurement. Every one is an env knob because the rate is meant to be tuned against their
   channel once a day of ours has been counted. */
const RATIO = Number(process.env.HL_SURGE_RATIO ?? 12);
const FLOOR_USD = Number(process.env.HL_SURGE_USD ?? 10_000_000);
/* One coin cannot own the feed. A surge is a five-minute event and the minutes after it are the
   same event still settling, so a coin that has just surged says nothing again for an hour. */
const COOLDOWN_MS = Number(process.env.HL_SURGE_COOLDOWN_MS ?? 60 * 60_000);

interface Bucket { at: number; usd: number; buy: number; sell: number }
interface Coin { open: Bucket | null; past: number[]; sum: number; firedAt: number }

const coins = new Map<string, Coin>();

const status = {
  coins: 0,
  buckets: 0,
  published: 0,
  /* THE HIGHEST RATIO SEEN THIS HOUR, published or not. This is the number that says whether the
     threshold is in the right place: if it sits at 4 all day the feed will never speak, and if
     twenty coins clear 12 an hour the threshold is too low. */
  topRatio: 0,
  topCoin: '',
  hourAt: 0,
  ratio: RATIO,
  floorUsd: FLOOR_USD,
};

export const hlSurgeStatus = () => ({ ...status });

let publish: ((e: SurgeEvent) => void) | null = null;

/** Wire the detector to whatever publishes rows. Safe to call once. */
export function startHlSurge(fn: (e: SurgeEvent) => void): void {
  publish = fn;
}

/** Close a bucket: judge it, then fold it into the coin's trailing average. */
function close(coin: string, rec: Coin, bucket: Bucket): void {
  status.buckets++;
  const avg = rec.past.length >= MIN_HISTORY ? rec.sum / rec.past.length : 0;
  if (avg > 0) {
    const ratio = bucket.usd / avg;
    const hour = Math.floor(Date.now() / 3_600_000);
    if (hour !== status.hourAt) { status.hourAt = hour; status.topRatio = 0; status.topCoin = ''; }
    if (ratio > status.topRatio) { status.topRatio = Number(ratio.toFixed(1)); status.topCoin = coin; }
    const fresh = Date.now() - rec.firedAt > COOLDOWN_MS;
    if (ratio >= RATIO && bucket.usd >= FLOOR_USD && fresh && publish) {
      rec.firedAt = Date.now();
      const delta = bucket.buy - bucket.sell;
      status.published++;
      publish({
        /* Stamped at the END of the bucket, because that is when the fact is true: the five
           minutes are what surged, and a row dated to their start would sort before the prints
           that made it. */
        ts: bucket.at + BUCKET_MS,
        coin,
        usd: bucket.usd,
        avg,
        delta,
        /* Net selling is what a forced long exit does, so it takes the same ink: the feed's
           colours say what happened to PRICE, and this row is no exception. */
        side: delta >= 0 ? 'short' : 'long',
        /* The feed's rows carry a price and a size; a bucket has neither, and inventing an
           average print would be a number nobody asked for. Zero, and the row prints its own
           two figures instead - see the surge branch in flows-view. */
        price: 0,
        size: 0,
        address: '',
        method: 'surge',
        kind: 'surge',
      });
    }
  }
  rec.past.push(bucket.usd);
  rec.sum += bucket.usd;
  if (rec.past.length > HISTORY) rec.sum -= rec.past.shift() as number;
}

/**
 * One public trade. Called from hlLiq's own trade loop, which already receives every one of them.
 * @param side the venue's own: 'B' when the aggressor bought.
 */
export function noteTrade(coin: string, usd: number, side: string, ts: number): void {
  if (!coin || !Number.isFinite(usd) || usd <= 0) return;
  const at = Math.floor((Number.isFinite(ts) ? ts : Date.now()) / BUCKET_MS) * BUCKET_MS;
  let rec = coins.get(coin);
  if (!rec) { rec = { open: null, past: [], sum: 0, firedAt: 0 }; coins.set(coin, rec); status.coins = coins.size; }
  if (!rec.open) rec.open = { at, usd: 0, buy: 0, sell: 0 };
  /* A LATE TRADE BELONGS TO A BUCKET THAT IS ALREADY JUDGED, so it is dropped rather than folded
     into the current one - the alternative is a straggler from the previous five minutes counting
     toward this one's surge. */
  if (at < rec.open.at) return;
  if (at > rec.open.at) {
    const done = rec.open;
    rec.open = { at, usd: 0, buy: 0, sell: 0 };
    close(coin, rec, done);
  }
  rec.open.usd += usd;
  if (side === 'B') rec.open.buy += usd;
  else rec.open.sell += usd;
}
