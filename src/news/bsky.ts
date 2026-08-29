/* Bluesky, which answers the question X charges for.
 *
 * The gap after everything else was four accounts the reference tool carries and we could not
 * reach: X sells the only route to them, its free tier cannot read a timeline at all, and its
 * public embed endpoint is quota'd per address to a few requests an hour.
 *
 * Two of those four publish to Bluesky as well, and Bluesky's read API is PUBLIC: no key, no
 * account, no quota worth the name, and `public.api.bsky.app` is a documented endpoint rather than
 * something reverse-engineered. Unusual Whales files its BREAKING line there, and The Information
 * posts within the hour. That is not a workaround; it is the same publisher, on a network that
 * lets anyone read it.
 *
 * WHAT IT IS NOT: a substitute for the full X timeline. These accounts post less often on Bluesky
 * than on X - Unusual Whales runs a couple of dozen posts a week rather than a couple of dozen a
 * day. The health line measures each source's newest post, so how far behind it runs is visible in
 * the settings panel rather than assumed.
 */
import type { RawItem } from './parse.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface BskyPost {
  uri?: string;
  author?: { handle?: string; avatar?: string };
  record?: { text?: string; createdAt?: string };
}

export async function fetchBsky(handle: string): Promise<{ posts: RawItem[]; avatar: string | null }> {
  const url = 'https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed'
    + `?actor=${encodeURIComponent(handle)}&limit=30&filter=posts_no_replies`;
  const res = await fetch(url, {
    headers: { 'user-agent': UA, accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json() as { feed?: Array<{ post?: BskyPost; reason?: { $type?: string } }> };
  const feed = j.feed ?? [];
  if (!feed.length) throw new Error('the account has no posts');
  const posts: RawItem[] = [];
  let avatar: string | null = null;
  for (const item of feed) {
    /* A repost is somebody else's headline under this account's name. The feed carries them; this
       does not, for the same reason the Telegram reader drops a channel's own signature - a row
       has to say who wrote it. */
    if (item.reason?.$type?.includes('reasonRepost')) continue;
    const p = item.post;
    const text = p?.record?.text?.replace(/\s+/g, ' ').trim();
    const at = p?.record?.createdAt;
    if (!p?.uri || !text || !at) continue;
    const ts = Date.parse(at);
    if (!Number.isFinite(ts)) continue;
    if (!avatar && p.author?.avatar) avatar = p.author.avatar;
    /* An AT URI is `at://did/collection/rkey`; the readable permalink is built from the handle and
       that last segment. */
    const rkey = p.uri.split('/').pop() ?? '';
    posts.push({
      title: text.length > 240 ? `${text.slice(0, 237)}...` : text,
      ...(text.length > 240 ? { body: text } : {}),
      url: rkey ? `https://bsky.app/profile/${p.author?.handle ?? handle}/post/${rkey}` : `https://bsky.app/profile/${handle}`,
      ts,
      guid: p.uri,
    });
  }
  if (!posts.length) throw new Error('nothing but reposts on the account');
  return { posts, avatar };
}
