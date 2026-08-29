/* The X reader's gate.
 *
 *   npx tsx tools/verify-x.mjs        (npm run verify:x, and part of npm run check)
 *
 * X's timeline payload is the most editorially loaded thing this feed parses. A wire hands over a
 * headline; X hands over a mixture of posts, reposts, replies, quote-posts, thread modules and
 * truncated long-form, and every one of those needs a different answer. None of it can be checked
 * against the live endpoint - that needs an account, and a gate that only passes on a machine with
 * a session is not a gate - so the fixture below is a payload of X's own shape, with one example of
 * each decision this parser has to make.
 *
 * Everything asserted here exists because getting it wrong produces a row that LOOKS fine: a
 * repost filed as the account's own words, a headline ending in an ellipsis because the long-form
 * text was left in the truncated field, a link to a picture nobody can see printed as a sentence.
 */
import { readFileSync } from 'node:fs';
import { parseUserTweets, totp, xStatus, xSpacingMs } from '../src/news/x.js';
import { SOURCES, X_DEFAULT_ON } from '../src/news/sources.js';

const fail = [];
const bad = (m) => fail.push(m);

const AVATAR = 'https://pbs.twimg.com/profile_images/1/abc_normal.jpg';

/** One entry of the shape X wraps a post in, so the fixture reads like the payload does. */
const entry = (id, tweet) => ({ entryId: `tweet-${id}`, content: { itemContent: { tweet_results: { result: tweet } } } });

const user = (screen) => ({
  user_results: { result: { core: { screen_name: screen }, avatar: { image_url: AVATAR } } },
});

const post = (id, text, extra = {}) => ({
  __typename: 'Tweet',
  rest_id: id,
  core: user('FirstSquawk'),
  legacy: {
    id_str: id,
    created_at: 'Sat Aug 23 09:00:00 +0000 2026',
    full_text: text,
    entities: { urls: [], media: [] },
    ...extra,
  },
});

const LONG = `OPEC SAYS OUTPUT RISES AND ${'the ministers went on at some length about it '.repeat(8)}END`;

const payload = {
  data: {
    user: {
      result: {
        __typename: 'User',
        timeline_v2: {
          timeline: {
            instructions: [
              { type: 'TimelineClearCache' },
              {
                type: 'TimelineAddEntries',
                entries: [
                  /* 1. an ordinary post, with a t.co in it and a picture on the end */
                  entry('101', post('101', 'FED CHAIR SAYS INFLATION IS COOLING https://t.co/aaa https://t.co/pic', {
                    entities: {
                      urls: [{ url: 'https://t.co/aaa', expanded_url: 'https://reuters.com/story' }],
                      media: [{ url: 'https://t.co/pic' }],
                    },
                  })),
                  /* 2. a repost: somebody else's headline under this account's name */
                  entry('102', post('102', 'RT @someone: NOT THIS ONE', { retweeted_status_result: { result: {} } })),
                  /* 3. a reply: half a conversation */
                  entry('103', post('103', 'AND ANOTHER THING', { in_reply_to_status_id_str: '99' })),
                  /* 4. long-form, truncated in full_text with the whole thing in note_tweet */
                  {
                    entryId: 'tweet-104',
                    content: {
                      itemContent: {
                        tweet_results: {
                          result: {
                            ...post('104', 'OPEC SAYS OUTPUT RISES AND the ministers went on at some...'),
                            note_tweet: { note_tweet_results: { result: { text: LONG } } },
                          },
                        },
                      },
                    },
                  },
                  /* 5. a post with visibility limits: the same post, in a box */
                  entry('105', {
                    __typename: 'TweetWithVisibilityResults',
                    tweet: post('105', 'GOLD TOPS $4,700'),
                  }),
                  /* 6. a bare quote-post: the thing it points at IS the news */
                  entry('106', {
                    ...post('106', ''),
                    quoted_status_result: { result: post('900', 'BINANCE LISTS A NEW PERPETUAL') },
                  }),
                  /* 7. a thread, which arrives as a module of items rather than an entry */
                  {
                    entryId: 'profile-conversation-107',
                    content: {
                      items: [
                        { item: { itemContent: { tweet_results: { result: post('107', 'FIRST LINE OF A THREAD') } } } },
                      ],
                    },
                  },
                  /* 8. the same post again, which a paginated timeline does hand back */
                  entry('105', post('105', 'GOLD TOPS $4,700')),
                  { entryId: 'cursor-bottom-1', content: { entryType: 'TimelineTimelineCursor' } },
                ],
              },
            ],
          },
        },
      },
    },
  },
};

const { posts, avatar } = parseUserTweets(payload, 'FirstSquawk');
const ids = posts.map((p) => p.guid);

if (ids.includes('102')) bad('x: a repost is somebody else\'s headline and must not be filed as this account\'s');
if (ids.includes('103')) bad('x: a reply is half a conversation and must not be filed as a headline');
if (ids.includes('900')) bad('x: a quoted post must not become a row of its own');
if (ids.filter((i) => i === '105').length !== 1) bad('x: the same post twice in one page must yield one row');
for (const want of ['101', '104', '105', '106', '107']) {
  if (!ids.includes(want)) bad(`x: post ${want} should have been read, got [${ids.join(',')}]`);
}

const byId = Object.fromEntries(posts.map((p) => [p.guid, p]));

/* EXPANDED, THEN DROPPED, and the order matters.
 *
 * A t.co is still expanded - that is how a link to x.com itself is recognised and removed, and how
 * a link in the middle of a sentence stays readable. What changed on 2026-08-24 is what happens to
 * one at the END: the row already links to the post, so a URL there is a second link to the same
 * place taking up the end of every headline. Nine of fifty rows from X arrived that way.
 *
 * This fixture asserted the old behaviour. It asserts the new one, which is a deliberate change
 * rather than a regression, and the CTA cases further down are the evidence for it. */
if (byId['101']?.title !== 'FED CHAIR SAYS INFLATION IS COOLING') {
  bad(`x: a picture link and a trailing link must both come off, got "${byId['101']?.title}"`);
}
if (byId['101']?.url !== 'https://x.com/FirstSquawk/status/101') {
  bad(`x: a row must link to the post it came from, got "${byId['101']?.url}"`);
}
if (byId['101']?.ts !== Date.parse('Sat Aug 23 09:00:00 +0000 2026')) {
  bad('x: the row carries the PUBLICATION time, which is what X sends in created_at');
}
if (byId['104']?.title.length > 240) bad('x: a headline is capped at 240 characters');
if (!byId['104']?.title.endsWith('...')) bad('x: a capped headline says it was capped');
if (byId['104']?.body !== LONG) bad('x: long-form text belongs in the body in full, from note_tweet and not from the truncated field');
if (byId['104']?.title.includes('the ministers went on at some...')) {
  bad('x: the truncated full_text must not be preferred over the note that holds the whole post');
}
if (byId['105']?.title !== 'GOLD TOPS $4,700') bad(`x: a post with visibility limits is still a post, got "${byId['105']?.title}"`);
if (byId['106']?.title !== 'BINANCE LISTS A NEW PERPETUAL') {
  bad(`x: a bare quote-post carries what it quoted, got "${byId['106']?.title}"`);
}
if (byId['107']?.title !== 'FIRST LINE OF A THREAD') bad('x: a thread module carries posts and they must be read');
if (byId['101']?.body) bad('x: a short post has no body, or the row prints its own headline twice');

if (avatar !== 'https://pbs.twimg.com/profile_images/1/abc.jpg') {
  bad(`x: the mark is the full-size avatar, not the 48px one, got "${avatar}"`);
}

/* The entities X escapes, and only those. A headline reading "AT&amp;T" is the thing this catches. */
const amp = parseUserTweets({
  data: { user: { result: { timeline_v2: { timeline: { instructions: [
    { type: 'TimelineAddEntries', entries: [entry('201', post('201', 'AT&amp;T CUTS GUIDANCE &lt;SOURCE&gt;'))] },
  ] } } } } },
}, 'FirstSquawk');
if (amp.posts[0]?.title !== 'AT&T CUTS GUIDANCE <SOURCE>') {
  bad(`x: escaped entities must decode, got "${amp.posts[0]?.title}"`);
}

/* An empty page is not a crash, and an unrecognised shape is not a crash either: both are "this
   source has nothing", which the poller turns into a readable error rather than an exception. */
if (parseUserTweets({}, 'FirstSquawk').posts.length) bad('x: an empty payload must yield nothing');
if (parseUserTweets({ data: { user: { result: {} } } }, 'FirstSquawk').posts.length) {
  bad('x: a payload with no timeline must yield nothing');
}
if (parseUserTweets(null, 'FirstSquawk').posts.length) bad('x: null must yield nothing rather than throw');

/* The previous client called it `timeline`; the current one calls it `timeline_v2`. Both are read,
   because a reader that only knows the newer name goes silent the day X reverts. */
const older = parseUserTweets({
  data: { user: { result: { timeline: { timeline: { instructions: [
    { type: 'TimelineAddEntries', entries: [entry('301', post('301', 'AN OLDER SHAPE'))] },
  ] } } } } },
}, 'FirstSquawk');
if (older.posts[0]?.title !== 'AN OLDER SHAPE') bad('x: the previous timeline field name must still be read');

/* RFC 6238's own test vector, so a two-factor login fails at X for the right reason if it fails. */
if (totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000) !== '287082') {
  bad(`totp: the RFC 6238 vector must produce 287082, got ${totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000)}`);
}

/* THE LANE MUST BE HONEST IN BOTH STATES, and which state this machine is in is not something the
 * gate gets to assume: the developer box has a session in data/, CI does not, and both must pass.
 *
 * With no session it must stay at the anonymous spacing, so a checkout with no credentials cannot
 * start hammering the embed endpoint. With one it must stay inside X's own published budget - never
 * faster than the five-second floor, never slower than a window, and never at a pace that would
 * spend fifty calls in a quarter of an hour. */
const st = xStatus();
const spacing = xSpacingMs();
if (!st.configured) {
  if (st.account || st.error) bad('x: an unconfigured lane has nothing to report');
  if (spacing < 120_000) bad(`x: with no session the lane must stay at the anonymous spacing, got ${spacing}ms`);
} else {
  if (spacing < 5_000) bad(`x: the lane must never read X faster than the floor, got ${spacing}ms`);
  if (spacing > 900_000) bad(`x: a spacing of ${spacing}ms is longer than X's window, which is a stall`);
  /* 50 calls per 15 minutes is the measured budget. Three fifths of it is one call per 30s, and
     anything faster than one per 18s would spend the whole window - EXCEPT during the catch-up
     burst, which is a fixed handful of reads at the floor after a restart and cannot exhaust a
     fifty read window from any starting point. */
  if (st.burstLeft > 0) {
    if (st.burstLeft > 10) bad(`x: a catch-up burst of ${st.burstLeft} reads is too much of one window`);
  } else if (spacing < 18_000) {
    bad(`x: ${spacing}ms between reads would spend X's whole window - see BUDGET_SHARE`);
  }
}

/* Whatever the state, the cookies are never in what the server hands a browser. */
for (const [k, v] of Object.entries(st)) {
  if (typeof v === 'string' && /^[0-9a-f]{32,}$/.test(v)) bad(`x: status.${k} looks like a credential and must not be published`);
}

/* And the accounts a session turns on have to fit in the budget. This is the number that decides
   how many accounts the feed can carry and how fast each is read, so it is asserted rather than
   trusted: the list is named in the registry precisely so that adding one is a decision about the
   others rather than a quiet overspend. */
const xOn = SOURCES.filter((s) => X_DEFAULT_ON.includes(s.id));
if (xOn.length !== X_DEFAULT_ON.length) bad('x: X_DEFAULT_ON names a source that is not in the registry');
for (const s of xOn) {
  if (s.kind !== 'x') bad(`x: X_DEFAULT_ON names ${s.id}, which is not read from X`);
}
const callsPerWindow = xOn.reduce((n, s) => n + 900 / s.every, 0);
if (callsPerWindow > 50 * 0.65) {
  bad(`x: the accounts a session turns on would spend ${Math.round(callsPerWindow)} calls a window, over the ${Math.round(50 * 0.65)} this budgets for`);
}

/* ------------------------------------- the link at the end of the headline
 *
 * Every string below is verbatim from production on 2026-08-24, where nine of fifty rows from X
 * ended with the account pointing at its own article. The row already links to the post, so that
 * URL is a second link to the same place eating the end of the sentence.
 *
 * The false-positive fixtures are the point of the rule: a URL in the MIDDLE of a sentence is
 * usually the subject of it, and a headline that merely contains the word "details" is a headline.
 */
const cta = (text) => parseUserTweets({
  data: { user: { result: { timeline_v2: { timeline: { instructions: [
    { type: 'TimelineAddEntries', entries: [entry('900', post('900', text))] },
  ] } } } } },
}, 'x').posts[0]?.title;

const CTA_CASES = [
  ['Amazon pushes deeper into e-commerce. Read more: https://thein.fo/4xTGQiG',
    'Amazon pushes deeper into e-commerce.'],
  ['Only a 2% decline in performance quality. Read more details: https://thein.fo/3S5wBbY',
    'Only a 2% decline in performance quality.'],
  ['Banks look for alternatives to legacy software. Full story: https://thein.fo/3SgzSFp',
    'Banks look for alternatives to legacy software.'],
  ['Huawei conceded the market. More details: https://thein.fo/4hLJMJp',
    'Huawei conceded the market.'],
  ['They spent the billions of their cash. See more: https://unusualwhales.com/institutions',
    'They spent the billions of their cash.'],
  /* A bare link on the end, no lead-in. */
  ['NVIDIA EARNINGS ARE OUT https://example.com/filing', 'NVIDIA EARNINGS ARE OUT'],
];
for (const [input, want] of CTA_CASES) {
  const got = cta(input);
  if (got !== want) bad(`x: trailing link - "${input.slice(0, 46)}..." became "${got}", wanted "${want}"`);
}

const CTA_KEEP = [
  /* The word appears, but not as a sign-off. */
  'Fed minutes show more details on the balance sheet path',
  'Investors want to read more into the guidance than is there',
  /* A link that IS the subject, mid-sentence. */
  'The filing at https://sec.gov/x shows a 13% stake, which the company has not confirmed',
  /* And a headline that is nothing but a link must not become an empty row. */
  'https://example.com/only',
];
for (const t of CTA_KEEP) {
  const got = cta(t);
  if (!got || got.length < Math.min(t.length, 20)) bad(`x: trailing link rule ate a real headline: "${t}" -> "${got}"`);
}

/* ------------------------------------------------ against a REAL payload
 *
 * tools/fixtures/x-timeline.json is X's own answer, captured from this machine on 2026-08-23 and
 * trimmed to three entries. The hand-made fixture above proves the editorial rules; this one proves
 * the SHAPE, which is the half a hand-made fixture cannot prove because it was written by the same
 * person who wrote the parser.
 *
 * It is also the evidence for the sentence in x.ts about guest tokens: this response came back
 * without an account at all, 200, well-formed, a hundred posts deep - and every entry stamped
 * `profile_best_highlights`, newest of them nine months old. A curated answer must be an error, not
 * a hundred rows the age filter quietly eats.
 */
const real = JSON.parse(readFileSync(new URL('fixtures/x-timeline.json', import.meta.url), 'utf8'));
const got = parseUserTweets(real, 'FirstSquawk');

if (got.posts.length !== 3) bad(`x: the captured payload holds three posts, parsed ${got.posts.length}`);
if (!got.curated) bad('x: the captured payload is a highlights answer and must be recognised as one');
if (!got.avatar?.startsWith('https://pbs.twimg.com/')) bad(`x: the captured payload carries an avatar, got "${got.avatar}"`);
for (const p of got.posts) {
  if (!/^https:\/\/x\.com\/FirstSquawk\/status\/\d{15,}$/.test(p.url)) bad(`x: a real row's link is wrong: "${p.url}"`);
  if (!Number.isFinite(p.ts) || p.ts < Date.parse('2015-01-01')) bad(`x: a real row's time is wrong: ${p.ts}`);
  if (!p.title.trim()) bad('x: a real row came out with no headline');
  if (p.title.includes('t.co/')) bad(`x: a t.co survived a real row: "${p.title}"`);
  if (p.title.includes('&amp;')) bad(`x: an entity survived a real row: "${p.title}"`);
}
if (!got.posts.some((p) => p.title.startsWith('US JETS SCRAMBLING OVER SAUDI ARABIA'))) {
  bad('x: the captured payload names a headline the parser must reproduce exactly');
}
/* And the hand-made one must NOT be flagged, or the check would fail every real timeline too. */
if (parseUserTweets(payload, 'FirstSquawk').curated) {
  bad('x: an ordinary timeline must not be mistaken for a highlights answer');
}

/* ------------------------------------------------- the route on a dead session
 *
 * This one is asserted against the SOURCE, because it cannot be reached from here without a real
 * rejection from X and it is the failure that would be least visible if it regressed.
 *
 * When a session exists and X has stopped accepting it, the poller must fail those sources with the
 * reason on them. It must NOT fall back to the anonymous embed route: that route is metered on the
 * production box's address and answers with a frozen timeline for exactly these handles, so an
 * expired cookie would present as five accounts going quiet - which is the one thing this feed's
 * whole health design exists to prevent. So the poller routes on xConfigured(), never on xReady().
 */
const poller = readFileSync(new URL('../src/news/poller.ts', import.meta.url), 'utf8');
if (!/if \(xConfigured\(\)\) \{/.test(poller)) {
  bad('x: the poller must choose its X route on xConfigured(), so a refused session fails loudly');
}
if (/xReady\(/.test(poller)) {
  bad('x: the poller must not route on xReady() - a refused session would fall back to the embed');
}

/* And the credentials must not be reachable from anything the server publishes. */
const mod = readFileSync(new URL('../src/news/x.ts', import.meta.url), 'utf8');
const status = mod.slice(mod.indexOf('export function xStatus'), mod.indexOf('export async function whoAmI'));
for (const field of ['authToken', 'ct0']) {
  if (status.includes(field)) bad(`x: xStatus() names ${field}, which is a credential and is published to browsers`);
}

if (fail.length) {
  console.log(`x: ${fail.length} problem(s)`);
  for (const f of fail) console.log('  ' + f);
  process.exitCode = 1;
} else {
  console.log(`x: ${posts.length} rows off a built payload and ${got.posts.length} off a captured one, `
    + 'reposts and replies dropped, highlights refused, session never published');
}
