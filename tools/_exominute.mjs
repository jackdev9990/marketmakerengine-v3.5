import { readFileSync } from 'node:fs';
import { readExoDay } from './exo-read.mjs';
const DAY = process.argv[2] ?? '2026-08-22';
const OURVEN = process.env.OURVEN || 'binance-um';
const SYMBOL = process.env.SYMBOL || 'BTCUSDT';
const EXOVEN = process.env.EXOVEN || 'binancelinearusdtm';
const { trades } = readExoDay(`C:/Exocharts/dao/raw/${EXOVEN}/${SYMBOL}/${DAY.replace(/-/g,'')}.exo`);
const exo = new Map();
const NOLIQ = process.env.NOLIQ === '1';
for (const t of trades) {
  if (NOLIQ && t.liq) continue;
  const k = Math.floor(t.ts / 60000) * 60000;
  let m = exo.get(k); if (!m) { m = { bid: 0, ask: 0, n: 0 }; exo.set(k, m); }
  if (t.side === 'sell') m.bid += t.size; else m.ask += t.size; m.n++;
}
const ours = new Map();
for (const l of readFileSync(`data/bars/${OURVEN}/${SYMBOL}/t1_1m/${DAY}.ndjson`, 'utf8').split('\n')) {
  if (!l) continue; const b = JSON.parse(l);
  ours.set(b.timeStart, { bid: b.totalBid, ask: b.totalAsk, n: b.trades });
}
let eb=0,ea=0,ob=0,oa=0,en=0,on=0;
const rows=[];
for (const [k, e] of exo) {
  const o = ours.get(k) ?? { bid: 0, ask: 0, n: 0 };
  eb+=e.bid; ea+=e.ask; ob+=o.bid; oa+=o.ask; en+=e.n; on+=o.n;
  rows.push({k,e,o});
}
console.log(`exo  bid ${eb.toFixed(3)} ask ${ea.toFixed(3)} prints ${en}`);
console.log(`ours bid ${ob.toFixed(3)} ask ${oa.toFixed(3)} prints ${on}`);
console.log(`bid ${(100*(ob-eb)/eb).toFixed(3)}%  ask ${(100*(oa-ea)/ea).toFixed(3)}%  prints ${(100*(on-en)/en).toFixed(2)}%`);
rows.sort((a,b)=>Math.abs(b.e.bid+b.e.ask-b.o.bid-b.o.ask)-Math.abs(a.e.bid+a.e.ask-a.o.bid-a.o.ask));
for (const r of rows.slice(0,8)) {
  console.log(new Date(r.k).toISOString().slice(11,16),
    `exo ${r.e.bid.toFixed(3)}/${r.e.ask.toFixed(3)} n=${r.e.n}`,
    `ours ${r.o.bid.toFixed(3)}/${r.o.ask.toFixed(3)} n=${r.o.n}`);
}
