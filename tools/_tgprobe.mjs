/* Which X accounts have PUBLIC Telegram mirrors? A mirror turns a 7.5-minute quota-lane wait
   into a 60-second direct poll, which is the whole difference for a squawk wire.
   node tools/_tgprobe.mjs */
const CH = process.argv.slice(2).length ? process.argv.slice(2)
  : ['FirstSquawk', 'OSINT613', 'lookonchain', 'unusual_whales', 'zoomerfied', 'solidintel_x',
    'zerohedge', 'KobeissiLetter', 'AggrNews', 'treenews'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';
for (const ch of CH) {
  try {
    const r = await fetch(`https://t.me/s/${ch}`, {
      headers: { 'user-agent': UA, accept: 'text/html' },
      redirect: 'manual', signal: AbortSignal.timeout(15_000),
    });
    if (r.status >= 300) { console.log(ch.padEnd(16), '-> HTTP ' + r.status + ' (not public)'); continue; }
    const html = await r.text();
    const msgs = (html.match(/tgme_widget_message\b/g) ?? []).length;
    const times = [...html.matchAll(/datetime="([^"]+)"/g)].map((m) => m[1]);
    console.log(ch.padEnd(16), '-> public, messages:', msgs, ' newest:', times[times.length - 1] ?? 'none');
  } catch (e) {
    console.log(ch.padEnd(16), 'ERR', String(e).slice(0, 60));
  }
}
