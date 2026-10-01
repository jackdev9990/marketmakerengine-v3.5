import { isMarketRelease } from '../src/news/sources.ts';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const r = await fetch('https://www.prnewswire.com/rss/news-releases-list.rss', { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20_000) });
const xml = await r.text();
const titles = [...xml.matchAll(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/g)].map((m) => m[1]).slice(1);
let kept = 0;
for (const t of titles) {
  const keep = isMarketRelease(t);
  if (keep) kept++;
  console.log((keep ? 'KEEP ' : 'drop ') + t.slice(0, 90));
}
console.log(`--- ${kept} kept of ${titles.length}`);
