/* scan news-view.js for price/percent styling + update effects */
import fs from 'node:fs';
const L = fs.readFileSync(new URL('../web/lib/news-view.js', import.meta.url), 'utf8').split('\n');
const re = /buy|sell|PALETTE|flash|percent|pct|change|classList|price|typo|font/;
L.forEach((l, i) => { if (re.test(l)) console.log((i + 1) + ': ' + l.trim().slice(0, 130)); });
