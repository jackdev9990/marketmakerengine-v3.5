/* Each source's own mark, downloaded once and served from here.
 *
 * A feed of headlines is scanned, not read, and the thing the eye lands on first is the mark on
 * the left of the row - which is why the reference tool has one on every row and why ours cannot
 * be a coloured circle with a letter in it. The house rule is that brand assets are the brand's
 * own or they are typography, never something drawn to look like a logo, so these are the
 * publishers' real favicons and the accounts' real avatars, downloaded once and cached.
 *
 * SERVED FROM HERE rather than hot-linked, for three reasons that are all visible to a user: the
 * page has a strict connect policy and a row of remote images is a row of requests to sixteen
 * other hosts; a favicon service that rate-limits leaves half a column blank; and a browser that
 * blocks third-party requests would otherwise show a feed of broken images. One local URL per
 * source, cached forever, is the same picture with none of that.
 *
 * A source with no mark yet renders as a monogram in the client. That is a real fallback, not a
 * placeholder waiting on a fetch: some accounts change their avatar and some hosts answer with a
 * 1x1, so the feed has to read correctly with the mark missing.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SOURCES, faviconUrl } from './sources.js';
import { xAvatar, xConfigured } from './x.js';
import type { Source } from './types.js';

const DIR = join('data', 'news', 'marks');
/* A favicon is a few kilobytes. Anything much larger is a page, not an icon - which is what a
   404-to-HTML host answers with - and writing it would leave a broken image on every row. */
const MAX = 200_000;

interface Mark { bytes: Buffer; type: string }

const mem = new Map<string, Mark>();

const typeOf = (bytes: Buffer): string | null => {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  if (bytes.length > 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length > 4 && bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01) return 'image/x-icon';
  if (bytes.toString('ascii', 0, 200).includes('<svg')) return 'image/svg+xml';
  return null;
};

const ext = (type: string) => (type === 'image/png' ? 'png' : type === 'image/jpeg' ? 'jpg'
  : type === 'image/webp' ? 'webp' : type === 'image/svg+xml' ? 'svg' : 'ico');

function fromDisk(id: string): Mark | null {
  for (const e of ['png', 'jpg', 'webp', 'svg', 'ico']) {
    const p = join(DIR, `${id}.${e}`);
    if (!existsSync(p)) continue;
    try {
      const bytes = readFileSync(p);
      const type = typeOf(bytes);
      if (type) return { bytes, type };
    } catch { /* unreadable is the same as absent */ }
  }
  return null;
}

/** What the route serves. Null means the client draws its monogram instead. */
export function mark(id: string): Mark | null {
  const held = mem.get(id);
  if (held) return held;
  const disk = fromDisk(id);
  if (disk) { mem.set(id, disk); return disk; }
  return null;
}

async function download(id: string, url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > MAX) return false;
    const type = typeOf(buf);
    if (!type) return false;
    if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
    writeFileSync(join(DIR, `${id}.${ext(type)}`), buf);
    mem.set(id, { bytes: buf, type });
    return true;
  } catch { return false; }
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

/** Called with an X account's avatar the first time its posts arrive. */
export async function learnAvatar(id: string, url: string): Promise<void> {
  if (mark(id)) return;
  await download(id, url);
}

/**
 * Fetch the marks that are missing, one at a time. Runs once at boot and is cheap after that
 * because the files stay on disk: a restart downloads nothing.
 */
export async function warmMarks(): Promise<void> {
  const missing: Source[] = SOURCES.filter((s) => !mark(s.id));
  for (const s of missing) {
    /* AN X ACCOUNT THAT IS NEVER POLLED NEVER LEARNS ITS FACE. A source's mark is its own avatar
       and for X that arrives with its posts, which works for the accounts this install reads and
       for none of the ones it does not - so Watcher Guru and Walter Bloomberg sat in the settings
       list wearing initials beside forty sources with real marks. One call each, once per install,
       on a different rate limit from the timeline reads, and then it is on disk for good. */
    if (s.kind === 'x') {
      if (!xConfigured()) continue;
      try {
        const avatar = await xAvatar(s.url);
        if (avatar) await download(s.id, avatar);
      } catch { /* a source wearing its initials is a smaller problem than a boot that stops */ }
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    const url = faviconUrl(s);
    if (!url) continue;
    await download(s.id, url);
    await new Promise((r) => setTimeout(r, 250));
  }
}
