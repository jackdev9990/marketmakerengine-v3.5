/* Scratch: what do the Bluesky sources give us right now? */
import { fetchBsky } from '../src/news/bsky.js';
for (const h of ['unusualwhales.bsky.social', 'theinformation.com']) {
  try {
    const { posts, avatar } = await fetchBsky(h);
    console.log(`${h}: ${posts.length} posts, avatar=${!!avatar}`);
    for (const p of posts.slice(0, 4)) {
      console.log('   ', ((Date.now() - p.ts) / 3600000).toFixed(1) + 'h', '|', p.title.slice(0, 78));
    }
  } catch (e) { console.log(h, 'FAILED', e instanceof Error ? e.message : e); }
}
