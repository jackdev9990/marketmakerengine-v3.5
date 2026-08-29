/* Read Hyperdash's public Flows channel and write it out as one line per message.
 *
 * t.me/s/<channel> is the channel's own public web preview - no account, no API key - and it pages
 * backwards with ?before=<messageId>. This is what the owner meant by "check their whole history
 * to figure out what filters they run": the thresholds are not published anywhere, so they have to
 * be measured off the only thing that is public, which is the output.
 *
 *   node tools/hyperdash-flows-scrape.mjs [pages] [out]
 */
const CHANNEL = 'hyperdashflows';
const PAGES = Number(process.argv[2] || 40);
const OUT = process.argv[3] || 'tools/fixtures/hyperdash-flows-history.txt';

const decode = (s) => s
  .replace(/<br\s*\/?>/gi, ' ')
  .replace(/<[^>]+>/g, '')
  .replace(/&#0?(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
  .replace(/&nbsp;/g, ' ')
  .replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'")
  .replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ')
  .trim();

const out = [];
let before = '';
for (let page = 0; page < PAGES; page++) {
  const url = `https://t.me/s/${CHANNEL}${before ? `?before=${before}` : ''}`;
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } });
  if (!r.ok) { console.error('HTTP', r.status, url); break; }
  const html = await r.text();
  /* Each message is a wrapper carrying its own id and, usually, a text bubble and a time. */
  const chunks = html.split('class="tgme_widget_message ').slice(1);
  if (!chunks.length) { console.error('no messages on', url); break; }
  let lowest = Infinity;
  const pageRows = [];
  for (const c of chunks) {
    const id = /data-post="[^/]+\/(\d+)"/.exec(c);
    const time = /<time[^>]+datetime="([^"]+)"/.exec(c);
    const body = /js-message_text"[^>]*>([\s\S]*?)<\/div>/.exec(c);
    if (!id) continue;
    lowest = Math.min(lowest, Number(id[1]));
    if (!body) continue;
    const text = decode(body[1]);
    /* The wallet is only in the [dash] link's href, and it is the whole reason a row of theirs is
       worth keeping: an event that names an address can be re-measured against Hyperliquid itself
       rather than believed. */
    const addr = /hyperdash\.com\/address\/(0x[0-9a-fA-F]{40})/.exec(body[1]);
    if (text) pageRows.push(`${time ? time[1] : ''}\t${id[1]}\t${addr ? addr[1].toLowerCase() : ''}\t${text}`);
  }
  out.push(...pageRows);
  process.stderr.write(`page ${page + 1}: ${pageRows.length} msgs, oldest id ${lowest}\n`);
  if (!Number.isFinite(lowest) || lowest <= 1) break;
  before = String(lowest);
}

const seen = new Set();
const uniq = out.filter((l) => {
  const id = l.split('\t')[1];
  if (seen.has(id)) return false;
  seen.add(id);
  return true;
}).sort((a, b) => Number(a.split('\t')[1]) - Number(b.split('\t')[1]));

const { writeFileSync } = await import('node:fs');
writeFileSync(OUT, uniq.join('\n') + '\n');
console.log(`${uniq.length} messages -> ${OUT}`);
