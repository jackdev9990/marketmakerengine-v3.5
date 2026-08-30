/* Show what the server's instrument-tick cache serves for the symbols we chart. */
const j = require('/opt/liquiditycharts/data/instrument-ticks.json');
const want = ['bybit:BTCUSD', 'bybit:BTCUSDT', 'bybit:ETHUSDT', 'bybit:ETHUSD', 'bybit:SOLUSDT', 'bybit:DOGEUSDT', 'bybit:XRPUSDT', 'binance:BTCUSDT', 'binance:ETHUSDT', 'binance:SOLUSDT', 'binance-um:BTCUSDT', 'binance-um:ETHUSDT', 'coinbase:BTC-USD'];
for (const k of want) console.log(k.padEnd(20), j.ticks[k]);
const times = Object.entries(j.fetchedAt).map(([k, v]) => `${k}=${new Date(v).toISOString()}`);
console.log(times.join('  '));
