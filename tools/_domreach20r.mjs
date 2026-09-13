const BASE = process.env.BASE ?? 'https://liquiditycharts.xyz';
const url = BASE + '/api/dom?venue=combined&coin=BTC';
const res = await fetch(url, { headers: { accept: 'text/event-stream' } });
const reader = res.body.getReader();
const dec = new TextDecoder();
let buf = '';
let frame = null;
while (!frame) {
  const { done, value } = await reader.read();
  if (done) break;
  buf += dec.decode(value, { stream: true });
  const i = buf.indexOf('data: ');
  if (i >= 0) {
    const j = buf.indexOf('\n', i);
    if (j > i) {
      try { frame = JSON.parse(buf.slice(i + 6, j)); } catch { /* partial */ }
      buf = buf.slice(j);
    }
  }
}
reader.cancel();
const asks = frame.a ?? [];
console.log('combined frame keys:', Object.keys(frame).join(','));
console.log('lo', frame.lo, '| hi', frame.hi, '| step', frame.step, '| band', frame.band);
console.log('best ask', asks[0]?.[0], '| ask edge (highest)', asks[asks.length - 1]?.[0], '| asks', asks.length);
const over80 = asks.filter((a) => a[0] >= 80000);
console.log('asks >= 80000:', over80.length, over80.slice(-4).map((a) => a[0] + 'x' + a[1]));

