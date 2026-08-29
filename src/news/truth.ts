/* Truth Social, through trumpstruth.org, which is the only free mirror that publishes a feed.
 *
 * It needs a reader of its own because it breaks two things the generic RSS reader assumes.
 *
 * THERE IS OFTEN NO TITLE. Thirty of a hundred items are titled "[No Title] - Post from August 24,
 * 2026" with the post itself in the description, so the generic reader files thirty rows that say
 * nothing. The title is used when there is one and the description when there is not.
 *
 * AND A LINK IS NOT A HEADLINE. Twenty-two of a hundred posts are nothing but a repost of somebody
 * else's link, and the mirror renders that link as an anchor with the URL broken into three spans -
 * `https://`, a middle, and the rest - so stripping tags the ordinary way leaves "https://
 * truthsocial.com/@thatswhattime itis/117143083463839683" as the headline, which then survives
 * every filter because it is full of letters.
 *
 * So the anchors are REMOVED as elements before any tag stripping, which is the one moment their
 * boundaries are still known. What is left is what the man actually typed, and a post that was
 * nothing but a link is left empty and dropped.
 */
import { decode, type RawItem } from './parse.js';

const ITEM = /<item[\s\S]*?<\/item>/g;
const field = (block: string, name: string): string => {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  if (!m?.[1]) return '';
  return m[1].replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, '').trim();
};

/** Anchors out as ELEMENTS, then everything else stripped. Order is the whole point. */
function textOf(html: string): string {
  return decode(html
    .replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, ' ')
    .replace(/<[^>]+>/g, ' '))
    /* A URL typed as plain text rather than linked. Four of a hundred arrive that way, and the
       mirror does not split those across spans, so one pass is enough. */
    .replace(/https?:\s*\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    /* THE COLON THE LINK LEFT BEHIND. A post is usually "Some headline:" and then the link, so
       removing the anchor leaves the punctuation that introduced it dangling on the end. */
    .replace(/[\s:;,|+-]+$/, '')
    .trim();
}

export function parseTruth(xml: string): RawItem[] {
  const out: RawItem[] = [];
  for (const block of xml.match(ITEM) ?? []) {
    const rawTitle = field(block, 'title');
    const link = field(block, 'link');
    const when = Date.parse(field(block, 'pubDate'));
    if (!link || !Number.isFinite(when)) continue;

    /* The mirror's placeholder, verbatim, rather than a guess at what an empty title looks like. */
    const placeholder = /^\[No Title\]/i.test(rawTitle);
    /* The same trim either way. A post that is a headline and then a link carries the colon in its
       TITLE as well - "Trump Bump: Tax refunds jumped 17%, GAO reports:" - so trimming only the
       description path left the dangling punctuation on most of the rows it was written for. */
    const raw = placeholder ? textOf(field(block, 'description')) : decode(rawTitle);
    const text = raw.replace(/\s+/g, ' ').replace(/[\s:;,|+-]+$/, '').trim();
    if (!text) continue;

    /* A repost is somebody else's words under his name, which is the same rule the X reader
       follows and the same reason: a row has to say who wrote it. */
    if (/^RT @/i.test(text)) continue;

    out.push({
      title: text.length > 240 ? `${text.slice(0, 237)}...` : text,
      ...(text.length > 240 ? { body: text } : {}),
      url: link,
      ts: when,
      guid: field(block, 'guid') || link,
    });
  }
  return out;
}
