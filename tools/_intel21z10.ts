/* 21z.10 probe: the impact floor + the institutional registry rows, run locally before deploy. */
import { impactOf, SOURCES } from '../src/news/sources.js';
import { toEnglish, needsTranslation } from '../src/news/translate.js';

/* The translation lane: an Arabic headline must be detected and must come back in English. */
const arabic = 'إعلان العدو: تفعيل الدفاعات الجوية في منطقة إصبع الجليل';
if (!needsTranslation(arabic)) { console.error('MISS: Arabic line not flagged for translation'); bad_check(1); }
const en = await toEnglish(arabic);
if (en === arabic || !/defen|air|galilee|activat/i.test(en)) {
  console.error(`MISS: translation came back unusable: "${en}"`);
  bad_check(1);
} else {
  console.log(`translate probe: "${en.slice(0, 70)}"`);
}
function bad_check(n: number): void { console.error('probe failed'); process.exit(1); }

const CASES: Array<[string, string]> = [
  ['US CPI 3.1% VS 3.0% EXP', 'high'],
  ['FED CUTS RATES BY 25BPS', 'high'],
  ['NVDA HALTED, NEWS PENDING', 'high'],
  ['US INITIAL JOBLESS CLAIMS 213K VS 220K EXP', 'high'],
  ['MASSIVE EXPLOSION REPORTED NEAR THE PORT', 'high'],
  ['BREAKING: Israel strikes Iranian military sites', 'high'],
  ['$3B LIQUIDATED AS BITCOIN SLIDES', 'high'],
  ['Nvidia launches Blackwell Ultra at GTC', 'mid'],
  ['TSMC says July revenue rose 26% year over year', 'mid'],
  ['Fed officials predict two cuts in 2026', 'mid'],
  ["China's Xi says the two councils will meet again soon", 'low'],
  ["Australia's ASX 200 slides 0.6% at the open", 'low'],
  ['OPINION: Five books to read before earnings season', 'low'],
  ['Watch: highlights from last night\u2019s game', 'low'],
];
let bad = 0;
for (const [t, want] of CASES) {
  const got = impactOf(t);
  if (got !== want) { console.error(`MISS: "${t}" -> ${got}, want ${want}`); bad++; }
}
const edgar = SOURCES.find((s) => s.id === 'edgar');
const poly = SOURCES.find((s) => s.id === 'polygon');
if (!edgar || edgar.kind !== 'edgar' || !edgar.ua || edgar.every !== 15) { console.error('MISS: edgar row', edgar); bad++; }
if (!poly || poly.kind !== 'polygon' || poly.every !== 15) { console.error('MISS: polygon row', poly); bad++; }
console.log(bad ? `intel probe: ${bad} miss(es)` : 'intel probe: all green');
process.exit(bad ? 1 : 0);