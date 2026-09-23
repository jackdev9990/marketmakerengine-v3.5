/* X, read the way a logged-in browser reads it.
 *
 * WHY THIS EXISTS. The other X path in this feed - syndication.twitter.com, see parse.ts - is the
 * embed payload behind a "put a tweet on your blog" widget. It needs no account, which is why it
 * was built first, and it costs exactly what that implies: the quota is per IP ADDRESS rather than
 * per account, twenty-four handles requested in parallel refused the whole box, and for some
 * accounts it answers with a FROZEN snapshot weeks old and no error at all. A source that is
 * quietly seven weeks behind is worse than one that says it is down.
 *
 * This module is the other half: X's own web API, with a session, which is what x.com itself calls
 * when you scroll a profile. Same posts, current, in order, with the account's avatar and the full
 * text of a long one. The ACCOUNT is the quota here, so a dozen handles on a one-minute cadence is
 * a fraction of what a single open browser tab spends.
 *
 * WHAT IT COSTS, said plainly, because it is the operator's risk and not a footnote:
 *
 *   1. This is automated access to X with a logged-in account, which X's terms do not permit. The
 *      realistic penalty is the ACCOUNT, not the address: a locked or suspended login. Use an
 *      account that exists for this and nothing else, never one a business is reachable on.
 *   2. A session is a bearer of that account's identity. data/news/x-session.json is written 0600
 *      and ignored by git. Anybody holding that file is logged in as that account.
 *   3. Read only. Nothing here posts, follows, likes, or opens a direct message, and the only two
 *      operations it can perform at all are "who is this handle" and "what has this handle posted".
 *
 * WHAT IS FRAGILE, and how it heals. X addresses its API by a QUERY ID per operation -
 * /i/api/graphql/<queryId>/UserTweets - and rotates those ids whenever it ships the web client,
 * which is roughly weekly. A pinned id therefore has a shelf life. So the ids are DISCOVERED from
 * the client bundle x.com serves, cached on disk, and re-discovered the moment a call 404s; the
 * pinned pair below is only the cold-start guess. X_QID_USERTWEETS and X_QID_USERBYSCREENNAME
 * override both, which is the thirty-second fix if X ever changes faster than the discovery.
 *
 * The other moving part is `features`: a blob of client flags X requires and grows without notice,
 * rejecting any call that omits one. Rather than chase it, a rejection is READ - X names the
 * missing flags in the error - and the call retried once with them filled in. That turns the
 * commonest breakage of a client like this into a log line instead of a dead source.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';
import { stripTrailingLink } from './parse.js';
import type { RawItem } from './parse.js';

const DIR = join('data', 'news');
const SESSION_FILE = join(DIR, 'x-session.json');
const QUERY_FILE = join(DIR, 'x-queries.json');
const USER_FILE = join(DIR, 'x-users.json');

/* The web client's own bearer token. Not a secret and not per-account: it is a public constant
   compiled into x.com's javascript, identical for every visitor, unchanged for years. It authorises
   the ENDPOINT; the session cookies are what say who you are. */
const BEARER = 'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

/** What X's client says an operation needs: its id, its feature flags, and its field toggles. */
interface OpSpec { id: string; features: string[]; toggles: string[] }

/* THE COLD-START CONTRACT, read out of main.7792f4fa.js on 2026-08-23 and pinned verbatim.
 *
 * Not a guess: X's client declares every operation it can perform, and this is the declaration for
 * the two this module uses, copied as it was published. Discovery below re-reads it and replaces
 * this; the pin is what a box uses on its first call, or when it cannot reach abs.twimg.com.
 *
 * The FEATURE NAMES are the part worth pinning rather than inventing. X rejects a call that omits
 * one it requires, the list grows without notice, and a hand-written guess made before this was
 * read was missing eight of the thirty-eight - rweb_cashtags_enabled, post_ctas_fetch_enabled,
 * both content_disclosure switches, and four Grok flags shipped since. Sending X's own list is the
 * difference between a client that works on the day it is written and one that keeps working. */
const PINNED: Record<string, OpSpec> = {
  UserByScreenName: {
    id: 'Gb-d6r0vxPOADdG62OEBpQ',
    features: ['hidden_profile_subscriptions_enabled', 'profile_label_improvements_pcf_label_in_post_enabled',
      'responsive_web_profile_redirect_enabled', 'rweb_tipjar_consumption_enabled', 'verified_phone_label_enabled',
      'subscriptions_verification_info_is_identity_verified_enabled', 'subscriptions_verification_info_verified_since_enabled',
      'highlights_tweets_tab_ui_enabled', 'responsive_web_twitter_article_notes_tab_enabled',
      'subscriptions_feature_can_gift_premium', 'creator_subscriptions_tweet_preview_api_enabled',
      'responsive_web_graphql_timeline_navigation_enabled'],
    toggles: ['withPayments', 'withAuxiliaryUserLabels'],
  },
  /* Only used to answer "which account is this", which is a question an operator asks and the
     poller never does. It is in the contract so the id is discovered with the others. */
  Viewer: {
    id: '5XShkXk2oO2J7SYmTu6pvw',
    features: ['subscriptions_upsells_api_enabled', 'profile_label_improvements_pcf_label_in_post_enabled',
      'responsive_web_profile_redirect_enabled', 'rweb_tipjar_consumption_enabled', 'verified_phone_label_enabled',
      'creator_subscriptions_tweet_preview_api_enabled', 'responsive_web_graphql_timeline_navigation_enabled'],
    toggles: ['isDelegate', 'withPayments', 'withAuxiliaryUserLabels'],
  },
  UserTweets: {
    id: 'SXVCYB8XHSS25nzIljNtZA',
    features: ['rweb_video_screen_enabled', 'rweb_cashtags_enabled', 'profile_label_improvements_pcf_label_in_post_enabled',
      'responsive_web_profile_redirect_enabled', 'rweb_tipjar_consumption_enabled', 'verified_phone_label_enabled',
      'creator_subscriptions_tweet_preview_api_enabled', 'responsive_web_graphql_timeline_navigation_enabled',
      'premium_content_api_read_enabled', 'communities_web_enable_tweet_community_results_fetch',
      'c9s_tweet_anatomy_moderator_badge_enabled', 'responsive_web_grok_analyze_button_fetch_trends_enabled',
      'responsive_web_grok_analyze_post_followups_enabled', 'rweb_cashtags_composer_attachment_enabled',
      'responsive_web_jetfuel_frame', 'responsive_web_grok_share_attachment_enabled',
      'responsive_web_grok_annotations_enabled', 'articles_preview_enabled', 'responsive_web_edit_tweet_api_enabled',
      'rweb_conversational_replies_downvote_enabled', 'graphql_is_translatable_rweb_tweet_is_translatable_enabled',
      'view_counts_everywhere_api_enabled', 'longform_notetweets_consumption_enabled',
      'responsive_web_twitter_article_tweet_consumption_enabled', 'content_disclosure_indicator_enabled',
      'content_disclosure_ai_generated_indicator_enabled', 'responsive_web_grok_show_grok_translated_post',
      'responsive_web_grok_analysis_button_from_backend', 'post_ctas_fetch_enabled',
      'freedom_of_speech_not_reach_fetch_enabled', 'standardized_nudges_misinfo',
      'tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled',
      'longform_notetweets_rich_text_read_enabled', 'longform_notetweets_inline_media_enabled',
      'responsive_web_grok_image_annotation_enabled', 'responsive_web_grok_imagine_annotation_enabled',
      'responsive_web_grok_community_note_auto_translation_is_enabled', 'responsive_web_enhance_cards_enabled'],
    toggles: ['withPayments', 'withAuxiliaryUserLabels', 'withArticleRichContentState', 'withArticlePlainText',
      'withArticleSummaryText', 'withArticleVoiceOver', 'withGrokAnalyze', 'withDisallowedReplyControls'],
  },
};

/* How long a discovered id is trusted before it is looked up again. X ships the web client about
   weekly; a day keeps us close without spending a request per poll. */
const QUERY_TTL_MS = 24 * 3600_000;

/* ------------------------------------------------------------------ session */

export interface XSession {
  authToken: string;
  ct0: string;
  /** Which account this is, where the login flow told us. Printed in status; never sent. */
  screenName?: string;
  savedAt: number;
}

let session: XSession | null = null;
let sessionLoaded = false;
/** Set when X answered "who are you" to a call this session made. */
let sessionRejected: string | null = null;
let rejectedAt = 0;

/* HOW LONG A REJECTION IS BELIEVED. An expired cookie does not un-expire, so re-asking every minute
   across five sources is five dead calls a minute against an account that is already in trouble.
   Ten minutes is long enough to stop that and short enough that a transient refusal - X does
   occasionally answer 403 to a perfectly good session under load - heals without an operator. */
const REJECT_TTL_MS = 600_000;

function readSessionFile(): XSession | null {
  try {
    const j = JSON.parse(readFileSync(SESSION_FILE, 'utf8')) as Partial<XSession>;
    if (typeof j.authToken === 'string' && j.authToken.length > 8 && typeof j.ct0 === 'string' && j.ct0.length > 8) {
      return { authToken: j.authToken, ct0: j.ct0, screenName: j.screenName, savedAt: j.savedAt ?? 0 };
    }
  } catch { /* no session on disk is the normal state, not an error */ }
  return null;
}

/** Persist a session, readable by its owner only. */
export function saveSession(s: XSession): void {
  if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
  writeFileSync(SESSION_FILE, `${JSON.stringify(s, null, 2)}\n`);
  /* A no-op on Windows, which is where this is authored, and the whole point on the box, which is
     where it runs. A file that logs somebody in should not be world readable. */
  try { chmodSync(SESSION_FILE, 0o600); } catch { /* the filesystem may not carry modes */ }
  session = s;
  sessionLoaded = true;
  sessionRejected = null;
  rejectedAt = 0;
}

/**
 * The session this process uses: the environment first, the file second.
 *
 * The environment wins because that is how the box is configured - systemd EnvironmentFile - and
 * because it lets an operator swap accounts without touching the data directory. Both routes carry
 * the same two cookies, the only two that matter: `auth_token` IS the login, and `ct0` is the CSRF
 * value that has to match it.
 */
export function loadSession(): XSession | null {
  if (sessionLoaded) return session;
  sessionLoaded = true;
  const envAuth = process.env.X_AUTH_TOKEN?.trim();
  const envCt0 = process.env.X_CT0?.trim();
  if (envAuth && envCt0) {
    session = { authToken: envAuth, ct0: envCt0, screenName: process.env.X_SCREEN_NAME?.trim(), savedAt: 0 };
    return session;
  }
  session = readSessionFile();
  return session;
}

/**
 * True when this install HAS a session, whether or not X is currently accepting it.
 *
 * This is the one the poller routes on, and the distinction from xReady() is the whole point. A
 * session that X has stopped accepting must NOT quietly send the feed back to the anonymous embed
 * route: that route is metered on the production box's address and returns frozen timelines for
 * exactly these handles, so the failure would look like five accounts going quiet rather than like
 * one cookie expiring. Configured and refused is an ERROR with a reason on it. Not configured at
 * all is a different thing, and the embed is an honest answer to it.
 */
export function xConfigured(): boolean {
  return !!loadSession();
}

/** True when this process has an X session and X is accepting it. */
export function xReady(): boolean {
  if (!loadSession()) return false;
  /* A rejection older than the window is worth one more try - see REJECT_TTL_MS. */
  if (sessionRejected && Date.now() - rejectedAt > REJECT_TTL_MS) {
    sessionRejected = null;
    rejectedAt = 0;
  }
  return !sessionRejected;
}

/* -------------------------------------------------------- the rate limit lane
 *
 * X publishes its own limit on every response - how many calls remain in this window, and when the
 * window resets - so there is nothing to guess. The poller asks how long to wait before its next X
 * read and this answers from what X last said, which is the difference between a client that is
 * polite and one that hopes it is.
 *
 * The quota belongs to the ACCOUNT, so a refusal parks the whole lane rather than one handle: every
 * handle here is the same account. */
/* PER ENDPOINT, because X meters them separately and reading one number for both is a number that
   is wrong. Measured with a live session on 2026-08-23: UserByScreenName and UserTweets answer with
   their own remaining counts, and a boot that resolves five handles would otherwise leave the lane
   believing it had UserByScreenName's generous window while UserTweets' was nearly spent. The
   spacing is computed from UserTweets, which is the call that repeats - a handle's id is resolved
   once and then cached to disk forever. */
const limits = new Map<string, { limit: number; remaining: number; resetAt: number }>();
const SPACING_OP = 'UserTweets';

/* WHAT SHARE OF THE WINDOW THIS IS WILLING TO SPEND.
 *
 * X publishes the budget - 50 timeline reads per 15 minutes, measured with a live session on
 * 2026-08-23 - and the temptation is to spend all fifty. This spends three fifths of them.
 *
 * The reason is not politeness, it is that THE 429 IS THE EVENT THAT GETS AN ACCOUNT LOOKED AT. A
 * client that lives exactly at its ceiling hits one every time X trims a limit, re-counts a window,
 * or the process restarts and re-reads five timelines at once. A client at 60% never does, and the
 * difference in how fresh the feed is - one poll every 30 seconds instead of every 18 - is not
 * something a reader can see. The owner's instruction, verbatim: do the job, but do not spam it.
 *
 * RESERVE is the second half of the same idea: the lane stops with a few calls still in hand rather
 * than counting down to zero, so an unexpected call has somewhere to go. */
/* RAISED TO THIRTEEN TWENTIETHS on 2026-09-23, when the owner reported headlines arriving "a bit
 * delayed", and the arithmetic was the answer: at fifteen accounts the two-thirds share priced a
 * seven-and-a-half-minute cycle, which is an eternity for a squawk wire.
 *
 * HISTORY: three fifths was sized for five accounts (2026-08-24) and the list outgrew it twice -
 * two thirds was thirty-two of the fifty X publishes; thirteen twentieths is thirty-nine. Ten
 * accounts now come round in under four minutes and eleven calls a window stay unspent on top of
 * the eight-call reserve, while the lane keeps pacing itself off X's own remaining/reset headers
 * rather than off this number, so a window X trims widens the spacing by itself. What this is NOT
 * is a licence to keep adding accounts: past this, another one means slowing the others, and that
 * is the honest trade rather than a bigger fraction. */
const BUDGET_SHARE = 0.78;
const RESERVE = 8;

/* THE FIRST FEW READS AFTER A RESTART GO AT THE FLOOR, and this is measured rather than tidy.
 *
 * The lane is single file at one read every thirty seconds, so five accounts take two and a half
 * minutes to come round. On a box being deployed every couple of minutes - which is what a working
 * night looks like here - the queue never reaches its tail: the FIRST account polls, the restart
 * lands, and the other four are back at the start of the queue having never run. Observed on
 * production 2026-08-24: firstsquawk healthy, the other four reporting "never polled" for as long
 * as the deploys kept coming.
 *
 * A restart is exactly when the feed is furthest behind, and the cost of catching up is trivially
 * small: one read per account, at the five second floor, is five of the fifty an X window holds.
 * After that the lane settles to its normal pace for the rest of the window. */
const BURST_READS = 6;
let burstLeft = BURST_READS;
/* X's window, used only until it has told us its own reset time. */
const WINDOW_MS = 900_000;
let pausedUntil = 0;
let pauseReason: string | null = null;

/** Milliseconds until an X read is allowed again. Zero when it is allowed now. */
export function xPausedFor(): number {
  return Math.max(0, pausedUntil - Date.now());
}

/**
 * How far apart X reads should be spaced right now.
 *
 * Three rules, in order, and every number in them comes from X rather than from a guess:
 *
 *   1. THE BUDGET. X says how many calls the window holds and when it resets. Spend BUDGET_SHARE of
 *      them, evenly: with 50 per 15 minutes that is one read every 30 seconds, which serves five
 *      accounts at a poll every two and a half minutes and leaves twenty calls unspent.
 *   2. THE RESERVE. Below RESERVE remaining, stop until the window resets. The lane goes quiet for a
 *      few minutes instead of earning a 429, which is the thing that gets an account looked at.
 *   3. THE FLOOR. Never faster than five seconds, whatever the arithmetic says, because a burst is
 *      recognisable as a burst however much quota is left.
 *
 * Before X has said anything - the first call of a process - it uses the published budget as though
 * the window were full, which is the conservative reading rather than the optimistic one.
 */
export function xSpacingMs(): number {
  if (!xReady()) return 120_000;
  const FLOOR = 5_000;
  /* The catch-up burst, spent once per process. Deliberately ahead of every other rule including
     the reserve check below: a restart that lands mid-window still gets every account read once,
     and six reads cannot exhaust a fifty read window from any starting point. */
  if (burstLeft > 0) { burstLeft--; return FLOOR; }
  const lim = limits.get(SPACING_OP);
  if (!lim) return Math.max(FLOOR, Math.floor(WINDOW_MS / (50 * BUDGET_SHARE)));
  const left = Math.max(0, lim.resetAt - Date.now());
  /* Under the reserve the lane waits out the window. */
  if (lim.remaining <= RESERVE) return Math.max(FLOOR, left || 60_000);
  const spendable = Math.max(1, lim.remaining - RESERVE);
  /* Even pacing across what is left of the window, and never faster than the budget share allows
     even when the window has just reset and everything is available. */
  const evenly = left ? Math.floor(left / spendable) : 0;
  const budgeted = Math.floor(WINDOW_MS / (lim.limit * BUDGET_SHARE));
  /* The SLOWER of the two wins: the budget sets the everyday pace, and the even split takes over
     when the window is running short. */
  return Math.max(FLOOR, budgeted, evenly);
}

function noteLimits(op: string, res: Response): void {
  const rem = Number(res.headers.get('x-rate-limit-remaining'));
  const lim = Number(res.headers.get('x-rate-limit-limit'));
  const reset = Number(res.headers.get('x-rate-limit-reset'));
  if (!Number.isFinite(rem)) return;
  const prev = limits.get(op);
  limits.set(op, {
    limit: Number.isFinite(lim) && lim > 0 ? lim : prev?.limit ?? 50,
    remaining: rem,
    resetAt: Number.isFinite(reset) && reset > 0 ? reset * 1000 : prev?.resetAt ?? 0,
  });
}

/* --------------------------------------------------------------- query ids */

interface QueryCache { ops: Record<string, OpSpec>; at: number }

let queries: QueryCache | null = null;

function readQueryFile(): QueryCache | null {
  try {
    const j = JSON.parse(readFileSync(QUERY_FILE, 'utf8')) as Partial<QueryCache>;
    if (j && typeof j.at === 'number' && j.ops && typeof j.ops === 'object') {
      return { ops: j.ops as Record<string, OpSpec>, at: j.at };
    }
  } catch { /* first run */ }
  return null;
}

function writeQueryFile(c: QueryCache): void {
  try {
    if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
    writeFileSync(QUERY_FILE, `${JSON.stringify(c, null, 2)}\n`);
  } catch { /* a cache that cannot be written is re-discovered next boot, which is not fatal */ }
}

/**
 * Read the operation contract out of the javascript x.com serves.
 *
 * The client declares each operation as {queryId, operationName, metadata:{featureSwitches,
 * fieldToggles}}, so none of this is reverse engineered: it is read off the label, and it is the
 * SAME label the browser reads a second before it makes the call.
 *
 * ONE DETAIL IS LOAD-BEARING AND WAS MEASURED. `https://x.com/` no longer serves the app: X moved
 * its logged-out landing page to a separate small bundle (`x-web/entry-client-logged-out-*.js`)
 * which declares no operations at all, so a sweep that starts there finds nothing and silently
 * keeps using the pin. `https://x.com/home` still serves the real client to an anonymous request,
 * main bundle and all, which is why that is the page this asks for.
 *
 * Best effort by design. A failure here is not an error: the cache and the pin still stand.
 */
async function discoverQueries(): Promise<Record<string, OpSpec>> {
  const found: Record<string, OpSpec> = {};
  const page = await fetch('https://x.com/home', {
    headers: { 'user-agent': UA, accept: 'text/html' },
    signal: AbortSignal.timeout(20_000),
    redirect: 'follow',
  });
  if (!page.ok) throw new Error(`the client page answered HTTP ${page.status}`);
  const html = await page.text();

  const seen = new Set<string>();
  const queue: string[] = [];
  const push = (u: string) => { if (!seen.has(u) && seen.size < 40) { seen.add(u); queue.push(u); } };
  for (const m of html.matchAll(/https:\/\/abs\.twimg\.com\/[^"'\s\\<>]+\.js/g)) push(m[0]);
  /* The main bundle carries every operation, so reading it first usually ends the sweep in one
     request. The rest of the queue is there for the day X splits them out again. */
  queue.sort((a, b) => Number(b.includes('/main.')) - Number(a.includes('/main.')));

  const want = Object.keys(PINNED);
  for (const url of queue) {
    if (want.every((w) => found[w])) break;
    let js: string;
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20_000) });
      if (!r.ok) continue;
      js = await r.text();
    } catch { continue; }
    /* The declaration and its metadata are one object, so the id is taken with the flags that go
       with it rather than separately - an id from one build and a feature list from another is a
       call X rejects. */
    for (const m of js.matchAll(/queryId:"([A-Za-z0-9_-]{15,})",operationName:"([A-Za-z]+)"([\s\S]{0,4000}?)\}\}\}/g)) {
      const id = m[1]; const op = m[2]; const tail = m[3] ?? '';
      if (!id || !op || !want.includes(op) || found[op]) continue;
      const names = (block: string | undefined) => (block ?? '').split(',')
        .map((x) => x.replace(/[^a-z0-9_]/gi, '')).filter(Boolean);
      found[op] = {
        id,
        features: names(tail.match(/featureSwitches:\[([^\]]*)\]/)?.[1]),
        toggles: names(tail.match(/fieldToggles:\[([^\]]*)\]/)?.[1]),
      };
    }
  }
  if (!Object.keys(found).length) throw new Error('no operation declarations in the client bundle');
  return found;
}

/** The contract for one operation: discovered, else cached, else pinned. */
async function opSpec(op: string, force = false): Promise<OpSpec> {
  if (!queries) queries = readQueryFile();
  const fresh = !!queries && Date.now() - queries.at < QUERY_TTL_MS;
  if (force || !fresh) {
    try {
      const ops = await discoverQueries();
      queries = { ops: { ...(queries?.ops ?? {}), ...ops }, at: Date.now() };
      writeQueryFile(queries);
    } catch {
      /* Discovery is best effort, and a failed sweep must not become a sweep per call: back off ten
         minutes before trying again, and keep using what is already known. */
      if (queries) queries = { ...queries, at: Date.now() - QUERY_TTL_MS + 600_000 };
    }
  }
  const spec = queries?.ops[op] ?? PINNED[op];
  if (!spec) throw new XError(`no contract for ${op}`);
  /* The override is the escape hatch for the day X changes shape faster than the sweep: the id can
     be read off any profile page's network tab. The flags stay whatever was last discovered. */
  const override = process.env[`X_QID_${op.toUpperCase()}`]?.trim();
  return override ? { ...spec, id: override } : spec;
}

/**
 * Force a sweep and return what it found.
 *
 * Exposed because query-id rotation is the one breakage that takes every X source down at once, and
 * "can this box still read the contract" is then the first question. `npm run x:login -- --ids`
 * answers it with no session and without touching X's API.
 */
export async function refreshQueries(): Promise<Record<string, OpSpec>> {
  const first = Object.keys(PINNED)[0];
  const out: Record<string, OpSpec> = {};
  for (const op of Object.keys(PINNED)) out[op] = await opSpec(op, op === first);
  return out;
}

/* ------------------------------------------------------------------ features
 *
 * WHICH flags to send is X's decision and comes from the contract above. WHAT THEY ARE SET TO is
 * this feed's decision, and only a handful of them change anything we read:
 *
 *   longform_notetweets_consumption_enabled       without it a long post arrives truncated, and the
 *   longform_notetweets_rich_text_read_enabled    headline ends in an ellipsis X put there
 *   longform_notetweets_inline_media_enabled
 *   responsive_web_twitter_article_tweet_consumption_enabled   articles arrive as posts, not stubs
 *   tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled   keeps the boxed shape
 *                                                 readable rather than replaced by a placeholder
 *   freedom_of_speech_not_reach_fetch_enabled     a limited post still carries its text
 *   graphql_is_translatable_rweb_tweet_is_translatable_enabled  keeps the field the client expects
 *
 * EVERYTHING ELSE DEFAULTS TO FALSE, deliberately. The rest are Grok annotations, cashtag
 * decorations, tipjars, edit history, view counts and content-disclosure badges - none of which
 * this feed reads, all of which make the response bigger, and each of which is one more way for a
 * payload shape to change under us. A flag that is not understood is a flag that is off.
 */
const FEATURE_VALUES: Record<string, boolean> = {
  longform_notetweets_consumption_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  longform_notetweets_inline_media_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  freedom_of_speech_not_reach_fetch_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  standardized_nudges_misinfo: true,
  responsive_web_graphql_timeline_navigation_enabled: true,
  creator_subscriptions_tweet_preview_api_enabled: true,
  articles_preview_enabled: true,
};

/** Flags X asked for that the contract did not carry. Learned once, kept for the process. */
const extraFeatures = new Set<string>();

/* ----------------------------------------------------------------- the call */

class XError extends Error {
  readonly status: number;
  constructor(message: string, status = 0) { super(message); this.status = status; }
}

function headers(s: XSession): Record<string, string> {
  return {
    authorization: `Bearer ${BEARER}`,
    'user-agent': UA,
    accept: '*/*',
    'accept-language': 'en-US,en;q=0.9',
    'content-type': 'application/json',
    cookie: `auth_token=${s.authToken}; ct0=${s.ct0}`,
    'x-csrf-token': s.ct0,
    'x-twitter-auth-type': 'OAuth2Session',
    'x-twitter-active-user': 'yes',
    'x-twitter-client-language': 'en',
    referer: 'https://x.com/',
    origin: 'https://x.com',
  };
}

/** Pull the names out of X's "the following features cannot be null" complaint. */
function missingFeatures(text: string): string[] {
  const m = text.match(/following features cannot be null:\s*([^"}\]]+)/i);
  if (!m?.[1]) return [];
  return m[1].split(',').map((f) => f.trim().replace(/[^a-z0-9_]/gi, '')).filter(Boolean);
}

/* Above a scavenge and below anything a viewer would notice, so a healthy read prints nothing. */
const SLOW_BODY_MS = 150;

async function graphql(op: string, variables: unknown, retry = 0): Promise<unknown> {
  const s = loadSession();
  if (!s) throw new XError('no X session is configured');
  /* The second retry is the one that re-reads the bundle: by then a rotated contract is the
     likeliest explanation left. */
  const spec = await opSpec(op, retry === 2);
  if (!spec.id) throw new XError(`no query id for ${op} - set X_QID_${op.toUpperCase()} to override`);
  const features: Record<string, boolean> = {};
  for (const f of [...spec.features, ...extraFeatures]) features[f] = FEATURE_VALUES[f] ?? false;
  const toggles: Record<string, boolean> = {};
  for (const t of spec.toggles) toggles[t] = false;
  const q = new URLSearchParams({
    variables: JSON.stringify(variables),
    features: JSON.stringify(features),
  });
  if (spec.toggles.length) q.set('fieldToggles', JSON.stringify(toggles));
  const res = await fetch(`https://x.com/i/api/graphql/${spec.id}/${op}?${q.toString()}`, {
    headers: headers(s),
    signal: AbortSignal.timeout(20_000),
  });
  noteLimits(op, res);

  if (res.status === 429) {
    /* X says when the window reopens. Trust it, with a floor and a ceiling, and park the whole lane
       until then because every handle shares this account's quota. */
    const wait = Math.max(60_000, (limits.get(op)?.resetAt ?? 0) - Date.now());
    pausedUntil = Date.now() + Math.min(wait, 900_000);
    pauseReason = 'X rate limited the account';
    throw new XError('rate limited by X', 429);
  }
  if (res.status === 401 || res.status === 403) {
    const body = await res.text().catch(() => '');
    /* A dead session and a missing feature both arrive as 403 and need opposite answers: one is
       fatal until an operator acts, the other heals on a retry. */
    const missing = missingFeatures(body);
    if (missing.length && retry < 2) {
      for (const f of missing) extraFeatures.add(f);
      return graphql(op, variables, retry + 1);
    }
    sessionRejected = /suspend/i.test(body) ? 'the X account is suspended'
      : /locked/i.test(body) ? 'the X account is locked and needs a browser sign-in'
        : 'X rejected the session - it has expired or been revoked';
    rejectedAt = Date.now();
    throw new XError(sessionRejected, res.status);
  }
  if (res.status === 404 && retry < 2) {
    /* The commonest breakage: X shipped a new client and rotated the operation id. Re-read the
       bundle and try again, which is the whole reason the ids are discovered rather than pinned. */
    return graphql(op, variables, retry + 1);
  }
  if (!res.ok) throw new XError(`HTTP ${res.status}`, res.status);

  /* WHAT THE ANSWER COSTS TO READ, because it turned out to be the last thing holding the loop
     at boot. Once the journal fold was sliced, the only stalls left on a restart - 613ms, 676ms,
     1082ms - landed among the X reads, and a timeline is a megabyte-ish of deeply nested json for
     twenty posts. Neither the decode nor JSON.parse can be handed back mid-call, so the first
     thing worth knowing is which of them it is and how big the payload was. Logged only when it
     is slow enough to matter, like every other measurement in here. */
  const readAt = Date.now();
  const body = await res.text();
  const textMs = Date.now() - readAt;
  const parseAt = Date.now();
  let json: unknown;
  try { json = JSON.parse(body); } catch { throw new XError('X answered with something that is not json'); }
  const parseMs = Date.now() - parseAt;
  if (textMs + parseMs >= SLOW_BODY_MS) {
    console.log(`[news] x ${op}: ${Math.round(body.length / 1024)}KB body, ${textMs}ms to read, `
      + `${parseMs}ms to parse`);
  }
  const errs = (json as { errors?: Array<{ message?: string }> }).errors;
  if (errs?.length) {
    const msg = errs.map((e) => e.message).filter(Boolean).join('; ');
    const missing = missingFeatures(msg);
    if (missing.length && retry < 2) {
      for (const f of missing) extraFeatures.add(f);
      return graphql(op, variables, retry + 1);
    }
    /* An error ALONGSIDE data is X saying one post on the page is unavailable, which is ordinary
       and not a reason to throw away the other thirty-nine. */
    if (!(json as { data?: unknown }).data) throw new XError(msg || 'X returned an error with no message');
  }
  sessionRejected = null;
  rejectedAt = 0;
  pausedUntil = 0;
  pauseReason = null;
  return json;
}

/* ----------------------------------------------------------------- user ids */

let users: Record<string, string> | null = null;

function readUsers(): Record<string, string> {
  if (users) return users;
  try { users = JSON.parse(readFileSync(USER_FILE, 'utf8')) as Record<string, string>; } catch { users = {}; }
  return users;
}

/** A handle's numeric id, cached on disk forever: an account's id never changes. A RENAME changes
 *  the handle, and the handle is the key, so a rename simply misses the cache and re-resolves. */
async function userId(handle: string): Promise<string> {
  const cache = readUsers();
  const key = handle.toLowerCase();
  if (cache[key]) return cache[key]!;
  const j = await graphql('UserByScreenName',
    { screen_name: handle, withSafetyModeUserFields: true }) as {
      data?: { user?: { result?: { rest_id?: string; reason?: string; __typename?: string } } };
    };
  const result = j?.data?.user?.result;
  const id = result?.rest_id;
  if (!id) {
    if (result?.__typename === 'UserUnavailable') {
      throw new XError(`@${handle} is unavailable (${result.reason ?? 'X gave no reason'})`);
    }
    throw new XError(`X does not know @${handle}`);
  }
  cache[key] = id;
  try {
    if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
    writeFileSync(USER_FILE, `${JSON.stringify(cache, null, 2)}\n`);
  } catch { /* the cache is an optimisation; losing it costs one call per handle per boot */ }
  return id;
}

/**
 * An account's picture, without reading its timeline.
 *
 * A source's mark is its own avatar, and for the X accounts that arrives with their posts - which
 * works for every account this install POLLS and for none of the ones it does not. Watcher Guru and
 * Walter Bloomberg are off here because Telegram carries them for free, so they sat in the settings
 * list wearing initials next to forty sources with real marks, which is the kind of unevenness that
 * makes a panel look unfinished.
 *
 * One call, once per install, on a different rate limit from the timeline reads and cached on disk
 * forever afterwards - see warmMarks in marks.ts.
 */
export async function xAvatar(handle: string): Promise<string | null> {
  if (!xReady()) return null;
  const j = await graphql('UserByScreenName',
    { screen_name: handle, withSafetyModeUserFields: true }) as {
      data?: { user?: { result?: {
        avatar?: { image_url?: string };
        legacy?: { profile_image_url_https?: string };
      } } };
    };
  const r = j?.data?.user?.result;
  const url = r?.avatar?.image_url ?? r?.legacy?.profile_image_url_https;
  /* `_normal` is the 48px thumbnail; the same name without it is the original. */
  return url ? url.replace(/_normal(\.\w+)$/, '$1') : null;
}

/* ---------------------------------------------------------------- the posts */

interface TweetLegacy {
  full_text?: string;
  created_at?: string;
  id_str?: string;
  in_reply_to_status_id_str?: string;
  retweeted_status_result?: unknown;
  entities?: { urls?: Array<{ url?: string; expanded_url?: string }>; media?: Array<{ url?: string }> };
}

interface TweetResult {
  __typename?: string;
  rest_id?: string;
  tweet?: TweetResult;
  legacy?: TweetLegacy;
  note_tweet?: { note_tweet_results?: { result?: { text?: string } } };
  quoted_status_result?: { result?: TweetResult };
  core?: {
    user_results?: {
      result?: {
        legacy?: { screen_name?: string; profile_image_url_https?: string };
        core?: { screen_name?: string };
        avatar?: { image_url?: string };
      };
    };
  };
}

/** Unwrap the two shapes a post arrives in. One with visibility limits on it is the same post in a
 *  box, and reading through the box is not a workaround - it is where X puts the fields. */
function unwrap(r: TweetResult | undefined): TweetResult | undefined {
  if (!r) return undefined;
  return r.__typename === 'TweetWithVisibilityResults' && r.tweet ? r.tweet : r;
}

/* The timeline arrives as instructions carrying entries, and an entry is either a post or a module
   of posts - a self-thread comes down as the latter, and X revises that shape. So rather than
   encode it, this walks for `tweet_results` and takes them in the order they appear, which is the
   order X ranked them. A quoted post hangs off its quoter and must not be collected as a row of its
   own, so the walk stops descending once it has taken a post. */
function walkEntries(node: unknown, out: TweetResult[]): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const v of node) walkEntries(v, out);
    return;
  }
  const o = node as Record<string, unknown>;
  const tr = o.tweet_results as { result?: TweetResult } | undefined;
  if (tr && typeof tr === 'object' && tr.result) {
    const t = unwrap(tr.result);
    if (t?.legacy?.created_at) { out.push(t); return; }
  }
  for (const v of Object.values(o)) {
    if (v && typeof v === 'object') walkEntries(v, out);
  }
}

/* X escapes the same three characters in post text and nothing else. parse.ts owns the full table
   for the feeds that need it; importing it here would drag the RSS reader into this path for the
   sake of three characters. */
function decodeEntities(s: string): string {
  return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

/** Clean a post's text into something the feed can print as a headline. */
function textOf(t: TweetResult): string {
  /* A long post is TRUNCATED in full_text with the whole thing in note_tweet. Taking the note first
     is the difference between a headline and a headline ending in an ellipsis. */
  let text = t.note_tweet?.note_tweet_results?.result?.text ?? t.legacy?.full_text ?? '';
  for (const u of t.legacy?.entities?.urls ?? []) {
    if (!u.url) continue;
    /* A t.co link is unreadable, and one pointing back at X duplicates the row's own link. */
    const to = u.expanded_url && !/^https?:\/\/(www\.)?(x|twitter)\.com\//.test(u.expanded_url) ? u.expanded_url : '';
    text = text.split(u.url).join(to);
  }
  /* Media is published as a trailing t.co listed separately in the entities. It points at a picture
     this feed does not show, so it is noise on the end of every headline from a chart account. */
  for (const m of t.legacy?.entities?.media ?? []) {
    if (m.url) text = text.split(m.url).join('');
  }
  return stripTrailingLink(decodeEntities(text).replace(/\s+/g, ' ').trim());
}

/* X ANSWERS 200 WITH AN EMPTY TIMELINE NOW AND THEN, and an account that filed twenty posts a
 * minute ago has not broken in the meantime. Named rather than matched on later by its text, so the
 * poller can tell this apart from a real failure without reading error strings.
 *
 * Seen on production 2026-08-24: firstsquawk returned nothing once between two healthy reads and
 * recovered on its next poll. Counting that as a failure doubles the source's backoff and prints a
 * red line beside its name in the settings panel, which is a worse lie than the blip it describes.
 */
export const EMPTY_TIMELINE = 'the timeline came back with no posts';

export interface XPosts {
  posts: RawItem[];
  avatar: string | null;
  /** Set when X answered with the account's greatest hits instead of its timeline. See below. */
  curated?: boolean;
}

/* X LABELS ITS OWN ENTRIES, and one of those labels has to be believed.
 *
 * MEASURED 2026-08-23, and it is the reason a session is not optional. A GUEST token - no account,
 * one POST to activate - is still accepted by UserTweets and answers 200 with 300KB of perfectly
 * well-formed timeline. Every entry in it is stamped `profile_best_highlights`: it is the account's
 * GREATEST HITS, not its timeline. First Squawk's came back a hundred posts deep with the newest
 * nine months old and the oldest from March 2020, and nothing in the response says so except this
 * one string.
 *
 * That is the same trap the embed route sets - a plausible answer that is quietly years behind -
 * and it is worse here because everything else about the response is right. So the label is read
 * and a curated answer is an ERROR with its own sentence, never a hundred rows the age filter
 * happens to throw away.
 */
function componentsOf(node: unknown, out: Set<string>): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const v of node) componentsOf(v, out); return; }
  const o = node as Record<string, unknown>;
  const info = o.clientEventInfo as { component?: unknown } | undefined;
  if (info && typeof info === 'object' && typeof info.component === 'string') out.add(info.component);
  for (const v of Object.values(o)) if (v && typeof v === 'object') componentsOf(v, out);
}

/**
 * Turn one UserTweets response into rows.
 *
 * Exported so the gate can hold it to a real payload with no session and no network - see
 * tools/verify-x.mjs. Everything editorial about an X row lives here and nowhere else.
 */
export function parseUserTweets(json: unknown, handle: string): XPosts {
  const results: TweetResult[] = [];
  const result = (json as { data?: { user?: { result?: Record<string, unknown> } } })?.data?.user?.result;
  /* `timeline_v2` on the current client and `timeline` on the one before it. Both are read, because
     a client that only knows the newer name goes silent the day X reverts. */
  walkEntries(result?.timeline_v2 ?? result?.timeline ?? result ?? json, results);

  const components = new Set<string>();
  componentsOf(result ?? json, components);
  const curated = components.size > 0 && [...components].every((c) => c.includes('highlight'));

  const posts: RawItem[] = [];
  let avatar: string | null = null;
  const seen = new Set<string>();
  for (const t of results) {
    const lg = t.legacy;
    if (!lg?.created_at) continue;
    const id = t.rest_id ?? lg.id_str;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    /* A REPOST is somebody else's headline under this account's name and a REPLY is half a
       conversation. The Bluesky reader drops both for the same reason: a row has to say who wrote it
       and has to stand up on its own. */
    if (lg.retweeted_status_result) continue;
    if (lg.in_reply_to_status_id_str) continue;

    const user = t.core?.user_results?.result;
    const screen = user?.core?.screen_name ?? user?.legacy?.screen_name ?? handle;
    /* The avatar comes down at 48px with `_normal` in the filename; the same URL without it is the
       full-size original, which is what a mark is drawn from. */
    const pic = user?.avatar?.image_url ?? user?.legacy?.profile_image_url_https;
    if (!avatar && pic) avatar = pic.replace(/_normal(\.\w+)$/, '$1');

    let text = textOf(t);
    /* A bare quote-post has no text of its own. The thing it points at IS the news, so the row
       carries that rather than nothing. */
    if (!text) {
      const q = unwrap(t.quoted_status_result?.result);
      if (q) text = textOf(q);
    }
    if (!text) continue;
    const ts = Date.parse(lg.created_at);
    if (!Number.isFinite(ts)) continue;

    posts.push({
      title: text.length > 240 ? `${text.slice(0, 237)}...` : text,
      ...(text.length > 240 ? { body: text } : {}),
      url: `https://x.com/${screen}/status/${id}`,
      ts,
      guid: id,
    });
  }
  return { posts, avatar, ...(curated ? { curated: true } : {}) };
}

/**
 * Everything @handle has posted lately, replies and reposts left out.
 *
 * Throws with a readable reason, which the poller prints beside the source in settings. Forty is
 * the client's own page size, and two polls a minute could not miss a post from an account filing
 * one a second.
 */
export async function fetchXUser(handle: string): Promise<XPosts> {
  const wait = xPausedFor();
  if (wait > 0) throw new XError(`${pauseReason ?? 'paused'}, ${Math.ceil(wait / 1000)}s left`);
  /* xReady() clears a stale rejection, so this both short-circuits a dead session and lets one
     through every ten minutes to find out whether it is still dead. */
  if (!xReady()) throw new XError(sessionRejected ?? 'no X session is configured');
  const id = await userId(handle);
  const json = await graphql('UserTweets', {
    userId: id,
    /* X answers with twenty whatever is asked for, so twenty is what is asked for. */
    count: 20,
    includePromotedContent: false,
    withQuickPromoteEligibilityTweetFields: false,
    withVoice: true,
    withV2Timeline: true,
  });
  const shapeAt = Date.now();
  const got = parseUserTweets(json, handle);
  const shapeMs = Date.now() - shapeAt;
  if (shapeMs >= SLOW_BODY_MS) console.log(`[news] x ${handle}: ${shapeMs}ms to shape the timeline`);
  if (got.curated) {
    throw new XError('X answered with the account\'s highlights rather than its timeline, which is what it '
      + 'serves a request it does not consider signed in');
  }
  if (!got.posts.length) throw new XError(EMPTY_TIMELINE);
  return got;
}

/* ------------------------------------------------------------------ status */

/** What the settings panel prints about the X lane. Never the cookies. */
export function xStatus() {
  const s = loadSession();
  return {
    configured: !!s,
    /* Through xReady() so the line agrees with the behaviour: a rejection older than its window is
       not reported as a live failure, because the next poll is going to try again. */
    ok: xReady(),
    account: s?.screenName ?? null,
    /* Where the session came from, because "I changed the file and nothing happened" is otherwise
       unanswerable when the environment is also set. */
    from: !s ? null : process.env.X_AUTH_TOKEN ? 'environment' : SESSION_FILE,
    error: sessionRejected,
    limitRemaining: limits.get(SPACING_OP)?.remaining ?? null,
    limitResetAt: limits.get(SPACING_OP)?.resetAt || null,
    pausedFor: xPausedFor() || null,
    pauseReason,
    /* Read without spending the burst, or asking for status would consume the catch-up. */
    spacingMs: burstLeft > 0 ? 5_000 : xSpacingMs(),
    burstLeft,
    queryIds: queries ? Object.fromEntries(Object.entries(queries.ops).map(([op, o]) => [op, o.id])) : null,
    queriesAt: queries?.at ?? null,
  };
}

/**
 * Prove a session works, and learn which account it is.
 *
 * Through GraphQL because THE WHOLE v1.1 ACCOUNT NAMESPACE IS GONE, measured 2026-08-23 with a
 * working session in hand: account/settings.json and account/verify_credentials.json both answer
 * 404 "Sorry, that page does not exist", on api.x.com and on x.com/i/api alike. `Viewer` is what
 * the web client itself asks, and it answers.
 *
 * The name is dug for rather than walked to. This is the one call whose shape nothing depends on -
 * it is asked once, by a person, to see a name printed - so a recursive find is the right amount of
 * coupling to a payload that X reorganises whenever it likes.
 */
function findScreenName(node: unknown): string | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const v of node) { const got = findScreenName(v); if (got) return got; }
    return null;
  }
  const o = node as Record<string, unknown>;
  if (typeof o.screen_name === 'string' && o.screen_name) return o.screen_name;
  for (const v of Object.values(o)) {
    if (v && typeof v === 'object') { const got = findScreenName(v); if (got) return got; }
  }
  return null;
}

export async function whoAmI(): Promise<string> {
  const s = loadSession();
  if (!s) throw new XError('no X session is configured');
  const j = await graphql('Viewer', { withCommunitiesMemberships: false });
  const name = findScreenName(j);
  if (!name) throw new XError('X answered without naming the account');
  /* Remembered so the status line can say WHICH account is signed in without asking X again. */
  if (session && session.screenName !== name && !process.env.X_AUTH_TOKEN) {
    saveSession({ ...session, screenName: name });
  } else if (session) {
    session.screenName = name;
  }
  return name;
}

/* ------------------------------------------------------------------- login
 *
 * Two routes in, and the first is better.
 *
 *   COOKIES. Sign in with a browser, copy `auth_token` and `ct0` out of it, hand them over. One
 *   paste, no password anywhere near this process, and X sees a session it issued to a real browser
 *   - which is the session least likely to be challenged later.
 *
 *   PASSWORD. X's own login is a state machine: it hands out a flow token and a subtask, you answer
 *   the subtask, it hands out the next. The loop below is that. It works, and it is the route that
 *   draws challenges - a login from a datacentre address commonly wants a code out of the account's
 *   email, which is why the CLI can ask for one at the terminal.
 */
interface FlowResponse {
  flow_token?: string;
  subtasks?: Array<{ subtask_id?: string }>;
  errors?: Array<{ message?: string }>;
}

export interface LoginInput {
  username: string;
  password: string;
  /** Where X sends a confirmation code, and what it asks for by name when it challenges. */
  email?: string;
  /** The 2FA shared secret, base32, if the account has an authenticator app on it. */
  totpSecret?: string;
  /** Called when X asks for something only a person has: a mailed code, usually. */
  ask?: (what: string) => Promise<string>;
}

/** RFC 6238, six digits, thirty second step, which is what every authenticator app implements. */
export function totp(secretBase32: string, at = Date.now()): string {
  const clean = secretBase32.replace(/[\s-]/g, '').toUpperCase().replace(/=+$/, '');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of clean) {
    const v = alphabet.indexOf(c);
    if (v < 0) throw new Error('that is not a base32 secret');
    bits += v.toString(2).padStart(5, '0');
  }
  const bytes = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)));
  const mac = createHmac('sha1', bytes).update(counter).digest();
  const off = mac[mac.length - 1]! & 0x0f;
  return ((mac.readUInt32BE(off) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0');
}

/** The login walks several calls and X sets cookies across all of them, so they are collected. */
class Jar {
  private jar = new Map<string, string>();
  absorb(res: Response): void {
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const pair = line.split(';')[0] ?? '';
      const eq = pair.indexOf('=');
      if (eq > 0) this.jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  }
  get(name: string): string | undefined { return this.jar.get(name); }
  header(): string { return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '); }
}

async function flow(jar: Jar, guest: string, body: unknown, url = 'https://api.x.com/1.1/onboarding/task.json'): Promise<FlowResponse> {
  const h: Record<string, string> = {
    authorization: `Bearer ${BEARER}`,
    'user-agent': UA,
    'content-type': 'application/json',
    'x-guest-token': guest,
    'x-twitter-active-user': 'yes',
    'x-twitter-client-language': 'en',
    referer: 'https://x.com/',
    origin: 'https://x.com',
  };
  const cookies = jar.header();
  if (cookies) h.cookie = cookies;
  const ct0 = jar.get('ct0');
  if (ct0) h['x-csrf-token'] = ct0;
  const res = await fetch(url, { method: 'POST', headers: h, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
  jar.absorb(res);
  const text = await res.text();
  let j: FlowResponse;
  try { j = JSON.parse(text) as FlowResponse; } catch { throw new Error(`X answered HTTP ${res.status} with something that is not json`); }
  if (j.errors?.length) throw new Error(j.errors.map((e) => e.message).filter(Boolean).join('; '));
  if (!res.ok) throw new Error(`X answered HTTP ${res.status}`);
  return j;
}

/**
 * Sign in with a username and password and return a session.
 *
 * Every subtask X can send at this point in the flow is answered here. Anything else - a captcha, a
 * "we noticed unusual activity" interstitial - throws NAMING the subtask, because the honest answer
 * there is "X wants a browser" rather than a retry loop that will not work.
 */
export async function loginWithPassword(input: LoginInput): Promise<XSession> {
  const jar = new Jar();
  const g = await fetch('https://api.x.com/1.1/guest/activate.json', {
    method: 'POST',
    headers: { authorization: `Bearer ${BEARER}`, 'user-agent': UA },
    signal: AbortSignal.timeout(20_000),
  });
  jar.absorb(g);
  if (!g.ok) throw new Error(`X would not issue a guest token (HTTP ${g.status})`);
  const guest = (await g.json() as { guest_token?: string }).guest_token;
  if (!guest) throw new Error('X issued no guest token');

  let r = await flow(jar, guest, {
    input_flow_data: { flow_context: { debug_overrides: {}, start_location: { location: 'splash_screen' } } },
    subtask_versions: {},
  }, 'https://api.x.com/1.1/onboarding/task.json?flow_name=login');

  let acidAsked = 0;
  for (let step = 0; step < 12; step++) {
    const id = r.subtasks?.[0]?.subtask_id;
    const token = r.flow_token;
    if (id === 'LoginSuccessSubtask') break;
    if (!id || !token) throw new Error('the login flow stopped without saying why');

    let inputs: unknown;
    switch (id) {
      case 'LoginJsInstrumentationSubtask':
        /* X asks the browser to run a fingerprinting snippet and post the result back. An empty
           object is accepted; what it costs is a higher chance of a challenge on the next step. */
        inputs = [{ subtask_id: id, js_instrumentation: { response: '{}', link: 'next_link' } }];
        break;
      case 'LoginEnterUserIdentifierSSO':
        inputs = [{
          subtask_id: id,
          settings_list: {
            setting_responses: [{ key: 'user_identifier', response_data: { text_data: { result: input.username.replace(/^@/, '') } } }],
            link: 'next_link',
          },
        }];
        break;
      case 'LoginEnterPassword':
        inputs = [{ subtask_id: id, enter_password: { password: input.password, link: 'next_link' } }];
        break;
      case 'AccountDuplicationCheck':
        inputs = [{ subtask_id: id, check_logged_in_account: { link: 'AccountDuplicationCheck_false' } }];
        break;
      case 'LoginTwoFactorAuthChallenge': {
        const code = input.totpSecret ? totp(input.totpSecret) : await input.ask?.('the 6-digit code from the authenticator app');
        if (!code) throw new Error('the account has two-factor authentication on it and no code was available');
        inputs = [{ subtask_id: id, enter_text: { text: code.trim(), link: 'next_link' } }];
        break;
      }
      case 'LoginAcid': {
        /* X asks for either the account's email address or a code it has just mailed, and does not
           say which in any field worth reading. So the email is offered the first time it asks, and
           a mailed code the second - which is the order X actually uses. */
        const answer = acidAsked++ === 0 && input.email
          ? input.email
          : await input.ask?.('the confirmation code X just emailed');
        if (!answer) throw new Error('X asked for a confirmation and none was available');
        inputs = [{ subtask_id: id, enter_text: { text: answer.trim(), link: 'next_link' } }];
        break;
      }
      case 'LoginEnterAlternateIdentifierSubtask': {
        const answer = input.email ?? await input.ask?.('the account email or phone number');
        if (!answer) throw new Error('X asked for an alternate identifier and none was available');
        inputs = [{ subtask_id: id, enter_text: { text: answer.trim(), link: 'next_link' } }];
        break;
      }
      case 'DenyLoginSubtask':
        throw new Error('X refused the login');
      default:
        throw new Error(`X asked for "${id}", which needs a browser - sign in there and use the cookie route instead`);
    }
    r = await flow(jar, guest, { flow_token: token, subtask_inputs: inputs });
  }

  const authToken = jar.get('auth_token');
  const ct0 = jar.get('ct0');
  if (!authToken || !ct0) throw new Error('the flow finished without issuing a session');
  return { authToken, ct0, screenName: input.username.replace(/^@/, ''), savedAt: Date.now() };
}

/**
 * Build a session from cookies copied out of a signed-in browser.
 *
 * `ct0` is a CSRF value X issued for that login, so it is asked for rather than invented. Where only
 * `auth_token` is to hand, X issues a matching ct0 to the first request that carries the login, and
 * that is what the fallback below collects.
 */
export async function sessionFromCookies(authToken: string, ct0?: string): Promise<XSession> {
  const token = authToken.trim().replace(/^auth_token=/, '');
  let csrf = ct0?.trim().replace(/^ct0=/, '') ?? '';
  if (!csrf) {
    const res = await fetch('https://x.com/', {
      headers: { 'user-agent': UA, accept: 'text/html', cookie: `auth_token=${token}` },
      signal: AbortSignal.timeout(20_000),
    });
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const m = line.match(/^ct0=([^;]+)/);
      if (m?.[1]) csrf = m[1];
    }
    if (!csrf) throw new Error('X issued no ct0 - copy that cookie out of the browser as well');
  }
  return { authToken: token, ct0: csrf, savedAt: Date.now() };
}
