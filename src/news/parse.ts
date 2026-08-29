/* Turning what a source publishes into rows.
 *
 * THREE READERS, because the sources are three kinds of thing.
 *
 * A publisher's wire is RSS or Atom, and one reader handles both because half the feeds here
 * disagree with their own doctype: Bloomberg's markets feed is RSS 2.0 with Atom links in it, and
 * Google News answers an Atom-style query with RSS.
 *
 * A public Telegram channel is plain HTML with a timestamp on every message, no key and no quota.
 * That is where most of the squawk accounts are read from.
 *
 * X is HTML with a JSON island in it, which is what Twitter's own embed widget reads. It is the
 * only route that exists without a paid key and it is rate limited per address hard enough that
 * this project measured it twice - see poller.ts, which is why every X request goes through one
 * queue two minutes wide.
 *
 * NO XML LIBRARY. Feed XML is not trustworthy enough for a schema-driven parser to help and the
 * dependency is not worth it: the fields wanted here are five, the CDATA rules are simple, and a
 * regex reader that skips a malformed item is exactly the failure mode a feed reader should have.
 */

/** What both readers produce. The store adds ids, tags and categories. */
export interface RawItem {
  title: string;
  url: string;
  ts: number;
  body?: string;
  /** The source's own identifier where it publishes one, preferred for dedupe. */
  guid?: string;
  author?: string;
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-',
  lsquo: "'", rsquo: "'", ldquo: '"', rdquo: '"', hellip: '...', trade: 'TM', reg: 'R', copy: 'C',
  eacute: 'e', egrave: 'e', uuml: 'u', ouml: 'o', auml: 'a', szlig: 'ss',
};

/** Decode twice: feeds routinely double-encode, so "&amp;#39;" is a real thing that arrives. */
export function decode(s: string): string {
  const once = (t: string) => t.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, g: string) => {
    if (g.startsWith('#x') || g.startsWith('#X')) {
      const n = parseInt(g.slice(2), 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    if (g.startsWith('#')) {
      const n = parseInt(g.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[g] ?? ENTITIES[g.toLowerCase()] ?? m;
  });
  return once(once(s));
}

/* DECODE, THEN STRIP, THEN DECODE. A feed's description is HTML inside XML, so the markup arrives
   entity-encoded: stripping first leaves "&lt;p&gt;" untouched and then decodes it INTO a visible
   tag, which is how "<p>Body text</p>" ends up printed under a headline. */
/* A character no feed publishes, used to keep a line break alive across strip(), which collapses
   every run of whitespace - right for a headline, and fatal to the line structure a Telegram post
   carries its meaning in. */
const BREAK = '\u0001';

const strip = (s: string) => decode(decode(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

const inner = (xml: string, tag: string): string | null => {
  const m = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!m || m[1] == null) return null;
  return m[1].replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, '').trim();
};

/* Atom writes the link as an attribute and can carry several: alternate is the article, self is
   the feed itself, and picking the wrong one sends every row of a source to the same page. */
const atomLink = (xml: string): string | null => {
  const links = [...xml.matchAll(/<link\b([^>]*)\/?>/gi)].map((m) => m[1] ?? '');
  const pick = links.find((a) => /rel=["']?alternate/i.test(a)) ?? links.find((a) => !/rel=/i.test(a));
  const href = pick?.match(/href=["']([^"']+)["']/i);
  return href?.[1] ?? null;
};

export function parseFeed(xml: string): RawItem[] {
  const out: RawItem[] = [];
  for (const m of xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)) {
    const it = m[0];
    const title = inner(it, 'title');
    if (!title) continue;
    const rawLink = inner(it, 'link');
    const url = rawLink && !/^\s*$/.test(rawLink) ? decode(rawLink.trim()) : (atomLink(it) ?? '');
    const when = inner(it, 'pubDate') ?? inner(it, 'published') ?? inner(it, 'updated')
      ?? inner(it, 'dc:date') ?? inner(it, 'date');
    const ts = when ? Date.parse(decode(when)) : NaN;
    const bodyRaw = inner(it, 'description') ?? inner(it, 'summary') ?? inner(it, 'content:encoded');
    const body = bodyRaw ? strip(bodyRaw).slice(0, 400) : '';
    const guid = inner(it, 'guid') ?? inner(it, 'id') ?? '';
    out.push({
      title: strip(title),
      url,
      /* A feed with no date on an item is not a feed with a story from 1970. Undated items are
         stamped with NOW, which is what every reader does, and the source's own health line
         records that its dates are missing so it is visible rather than silent. */
      ts: Number.isFinite(ts) ? ts : Date.now(),
      ...(body ? { body } : {}),
      ...(guid ? { guid: decode(guid) } : {}),
    });
  }
  return out;
}

/* Google News answers a `site:` query as a feed of its own redirects, with the publisher's name
 * appended to every title: "Norway to give over $9 billion to Ukraine in 2027 - Reuters". That
 * suffix is noise once the row already carries the source's mark and name, so it comes off - but
 * only when it matches the source we asked for, because a headline can legitimately end in a
 * dash and a word. */
export function trimPublisher(title: string, publisher: string): string {
  const tail = new RegExp(`\\s+[-|]\\s+${publisher.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
  return title.replace(tail, '').trim();
}

/* ------------------------------------------------------------------------ X
 *
 * The embed widget's own payload. `__NEXT_DATA__` is a JSON island in the returned HTML; the
 * entries under it are the account's timeline, each with the full tweet object - text, time,
 * permalink, expanded urls, and the account's avatar, which is where a source's mark comes from
 * for the accounts that have no favicon to take one from.
 */
export interface XPost extends RawItem {
  /** The account's avatar, full size rather than the _normal thumbnail. */
  avatar?: string;
  handle?: string;
}

interface XTweet {
  id_str?: string;
  created_at?: string;
  full_text?: string;
  text?: string;
  permalink?: string;
  user?: { screen_name?: string; name?: string; profile_image_url_https?: string };
  entities?: { urls?: Array<{ url?: string; expanded_url?: string }> };
  retweeted_status?: unknown;
}

/* ----------------------------------------------------------------- TELEGRAM
 *
 * WHY THIS EXISTS, measured rather than assumed. X's embed endpoint is quota'd per IP and the
 * quota is small: a handful of requests and the address is refused for minutes, which was checked
 * from two directions - curl succeeded while this server's own polling was refused seconds apart,
 * and every header combination tried made no difference. A feed whose squawk lane spends most of
 * its life rate limited is not a feed.
 *
 * The same accounts publish to public Telegram channels, and Telegram serves those as plain HTML
 * at t.me/s/<channel> with no key, no quota and a timestamp on every message. Watcher Guru, Walter
 * Bloomberg, FinancialJuice and Wu Blockchain publish there and are read here. That is the fast
 * lane; X stays for the four accounts that do not, with their health printed honestly - including
 * The Kobeissi Letter, whose Telegram channel exists and stopped in May 2024, which is the failure
 * a channel name alone cannot show you.
 *
 * The page is oldest-first and every message is wrapped in its own div, so the block is parsed as
 * a whole rather than by matching three global lists and hoping they line up - a channel that
 * posts a photo with no caption is enough to shift one of those lists by one and hang every
 * headline off the wrong clock.
 */
export interface TgPost extends RawItem {
  channel?: string;
}

export function parseTelegram(html: string, channel: string): { posts: TgPost[]; avatar: string | null } {
  const posts: TgPost[] = [];
  for (const m of html.matchAll(/<div class="tgme_widget_message[ "][\s\S]*?(?=<div class="tgme_widget_message[ "]|<\/main>|$)/g)) {
    const block = m[0];
    const post = block.match(/data-post="([^"]+)"/)?.[1];
    const when = block.match(/datetime="([^"]+)"/)?.[1];
    const textRaw = block.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1];
    if (!post || !when || !textRaw) continue;
    const ts = Date.parse(when);
    if (!Number.isFinite(ts)) continue;
    /* THE FIRST LINE IS THE HEADLINE. The rest is the story.
     *
     * These accounts write posts, not headlines: The Kobeissi Letter files six-line threads with
     * numbered lists in them. Joining the lines with a separator produced rows like "Key Events
     * This Week: - - 1. October CPI - Tuesday - - 2. October PPI..." - a paragraph pretending to
     * be a headline, which is unreadable in a feed and unscannable beside real wire copy. Split at
     * the first break instead: the line the author wrote first is the headline, and everything
     * after it is the body the row can carry without printing. */
    /* A sentinel rather than a newline, because strip() collapses every run of whitespace - which
       is right for a headline and would erase the line structure this depends on. */
    const lines = strip(textRaw.replace(/<br\s*\/?>/gi, BREAK))
      .split(BREAK)
      .map((l) => l.trim())
      .filter(Boolean);
    /* Every channel signs its own posts - "(@WalterBloomberg)" - which is the row's own source
       name repeated inside the sentence. */
    /* The signature arrives as an anchor inside the text, so stripping the tags leaves spaces
       inside the brackets: "( @WalterBloomberg )", which the tight pattern missed and printed at
       the end of every one of that channel's headlines. */
    const clean = (l: string) => l
      .replace(/[\s\u2014-]*\(\s*@[A-Za-z0-9_]+\s*\)[.]?\s*$/, '')
      /* And the other shape of the same thing: FinancialJuice signs every line "| FJ", which
         printed on the end of every headline from that channel. Two to four capitals after a
         pipe at the end of a line is a channel mark, never a word. */
      .replace(/\s*\|\s*[A-Z]{1,4}\s*$/, '')
      .replace(/^[*\s]+/, '')
      .trim();
    let head = clean(lines[0] ?? '');
    let rest = lines.slice(1).map(clean).filter(Boolean);
    /* A LEAD-IN IS NOT A HEADLINE. These accounts open with "Key Events This Week:" and put the
       substance on the next line, which the first-line rule turned into a row that says nothing.
       The test is the COLON and nothing else: a length rule was tried first and it swallowed the
       second line of "OPEC SAYS OUTPUT RISES", which is a complete headline at twenty-two
       characters. A squawk line can be short; a line ending in a colon is announcing what comes
       next. */
    while (rest.length && /[::]$/.test(head)) {
      head = `${head} ${rest.shift()}`.replace(/\s+/g, ' ').trim();
      if (head.length > 80) break;
    }
    const text = head || rest.join(' ');
    if (!text) continue;
    const body = head ? rest.join(' ') : '';
    posts.push({
      title: text.length > 240 ? `${text.slice(0, 237)}...` : text,
      ...(body || text.length > 240 ? { body: `${text}${body ? ` ${body}` : ''}` } : {}),
      url: `https://t.me/${post}`,
      ts,
      guid: post,
      channel,
    });
  }
  /* The channel's own picture, which is what a row's mark is. Telegram publishes it as the page's
     open-graph image, which is the only place on the page it appears at a usable size. */
  const avatar = html.match(/property="og:image" content="([^"]+)"/)?.[1] ?? null;
  return { posts, avatar };
}

/* THE LINK AT THE END OF THE HEADLINE, which is the publisher pointing at its own article.
 *
 * Measured on production: fifteen of four hundred and fifty rows ended this way. The Information
 * closes with "Read more: https://thein.fo/...", Unusual Whales with "See more:" and a link to
 * their own tool. THE ROW ALREADY LINKS TO THE POST, so that URL is a second link to the same place
 * taking up the end of every sentence.
 *
 * Anchored at the END and nowhere else. A URL in the middle of a sentence is usually the subject of
 * it, and a rule that ate those would quietly rewrite what a publisher said.
 *
 * NOT a full stop in the separator class: "quality. Read more: <url>" ends a sentence, and taking
 * the period with the sign-off would leave every headline it touched unpunctuated. A dash or a pipe
 * IS part of the sign-off and goes with it.
 */
const TRAILING_CTA = new RegExp(
  '\\s*(?:[,;:\\-|]\\s*)?(?:read (?:more|the full story|it here)|full story|more details|'
  + 'read more details|see more|learn more|more here|details here|story here|link in bio)'
  + '\\s*[:\\-]?\\s*(?:https?://\\S+)?\\s*$',
  'i',
);

export function stripTrailingLink(text: string): string {
  let out = text.replace(TRAILING_CTA, '');
  /* And a bare link on the end with no lead-in at all. It has to be preceded by whitespace, so a
     post that IS a link - a row with no headline, dropped elsewhere - is not emptied here. */
  out = out.replace(/\s+https?:\/\/\S+\s*$/, '');
  return out.trim() || text;
}

/* THE FLAGS AT THE FRONT OF A SQUAWK LINE, which are not a flag on half the machines reading this.
 *
 * Watcher Guru opens with country flags - "JUST IN: [US][IR] Treasury Secretary Bessent says...".
 * A flag emoji is a PAIR OF REGIONAL INDICATOR LETTERS, and an operating system that has no flag
 * glyph falls back to drawing those letters. Windows has no flag glyph. So on the machines a large
 * share of desktop traders use, that row reads "JUST IN: us ir Treasury Secretary Bessent says",
 * which looks like a typo rather than a decoration.
 *
 * Only a run at the FRONT, and only after an optional shouted prefix, because that is where they
 * are decoration: the sentence always names the country itself - "US will launch", "Canadian Prime
 * Minister", "Canada says it will match new US tariffs". A flag in the middle of a sentence is
 * left alone, because there it is doing work.
 */
const LEAD_FLAGS = /^((?:[A-Z][A-Z ]{1,14}:)?\s*)((?:[\u{1F1E6}-\u{1F1FF}]{2}[\s\u{FE0F}]*)+)/u;

export function stripLeadingFlags(title: string): string {
  const out = title.replace(LEAD_FLAGS, '$1').replace(/\s+/g, ' ').trim();
  /* A headline that was ONLY flags is not improved by becoming empty. */
  return out || title;
}

export function parseX(html: string): XPost[] {
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m || !m[1]) return [];
  let data: unknown;
  try { data = JSON.parse(m[1]); } catch { return []; }
  const entries = (data as { props?: { pageProps?: { timeline?: { entries?: Array<{ content?: { tweet?: XTweet } }> } } } })
    ?.props?.pageProps?.timeline?.entries ?? [];
  const out: XPost[] = [];
  for (const e of entries) {
    const t = e?.content?.tweet;
    if (!t || !t.created_at) continue;
    const ts = Date.parse(t.created_at);
    if (!Number.isFinite(ts)) continue;
    let text = t.full_text ?? t.text ?? '';
    /* t.co links in the body are unreadable and duplicate the row's own link. Expanded where the
       payload says what they expand to, dropped where it does not. */
    for (const u of t.entities?.urls ?? []) {
      if (!u.url) continue;
      text = text.split(u.url).join(u.expanded_url && !u.expanded_url.includes('twitter.com/') ? u.expanded_url : '');
    }
    text = decode(text).replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const avatar = t.user?.profile_image_url_https?.replace(/_normal(\.\w+)$/, '$1');
    out.push({
      title: text.length > 240 ? `${text.slice(0, 237)}...` : text,
      ...(text.length > 240 ? { body: text } : {}),
      url: t.permalink ? `https://x.com${t.permalink}` : '',
      ts,
      ...(t.id_str ? { guid: t.id_str } : {}),
      ...(avatar ? { avatar } : {}),
      ...(t.user?.screen_name ? { handle: t.user.screen_name } : {}),
    });
  }
  return out;
}
