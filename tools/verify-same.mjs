/* The same-story test, and mostly the stories it must NOT merge.
 *
 *   npx tsx tools/verify-same.mjs        (npm run verify:same, and part of npm run check)
 *
 * A dedupe that eats a real headline is worse than the repeat it removes: a row that never appears
 * cannot be noticed, while a repeat merely annoys. So there are three times as many negative
 * fixtures here as positive ones, and every one of them is a pair that shares most of its words and
 * means something different.
 */
import { sameStory, significant } from '../src/news/similar.js';

const fail = [];
const bad = (m) => fail.push(m);

/* ONE EVENT, TWO KEYBOARDS. The first pair is verbatim from production, two minutes apart, and is
   the reason this file exists. */
const SAME = [
  ['Trump: Iran is completely collapsing', 'IRAN IS COMPLETELY COLLAPSING!!! PRESIDENT DJT'],
  ['Fed holds rates steady', 'FED HOLDS RATES STEADY'],
  ['BREAKING: Gold tops $4,600 an ounce', 'Gold tops $4,600 an ounce'],
  ['OPEC says output rises in August', 'OPEC SAYS OUTPUT RISES IN AUGUST - DELEGATES'],
  ['Nvidia discusses Perplexity deal at over $30B value', '*NVIDIA DISCUSSES PERPLEXITY DEAL AT OVER $30B VALUE: INFORMATION'],
  ['Bessent to unveil economic assault to isolate Iran', 'BESSENT TO UNVEIL ECONOMIC ASSAULT TO ISOLATE IRAN'],
];
for (const [a, b] of SAME) {
  if (!sameStory(a, b)) bad(`same: these are one event and were kept apart\n        "${a}"\n        "${b}"`);
}

/* AND THE ONES THAT MUST SURVIVE AS TWO ROWS. Each shares most of its words with its partner. */
const DIFFERENT = [
  /* A number is the whole story. */
  ['Fed cuts rates by 25bp', 'Fed cuts rates by 50bp'],
  ['Gold tops $4,600 an ounce', 'Gold tops $4,700 an ounce'],
  ['US CPI comes in at 3.1%', 'US CPI comes in at 3.4%'],
  ['Alibaba seeks to raise $10 billion', 'Alibaba seeks to raise $20 billion'],
  /* Opposites, written almost identically. */
  ['OPEC agrees to raise output', 'OPEC agrees to cut output'],
  ['Bitcoin ETFs see biggest weekly inflow', 'Bitcoin ETFs see biggest weekly outflow'],
  ['Nvidia beats on quarterly revenue', 'Nvidia misses on quarterly revenue'],
  ['Treasury yields climb after auction', 'Treasury yields drop after auction'],
  ['Regulator approves the spot ether ETF', 'Regulator rejects the spot ether ETF'],
  /* Same subject, different event. */
  ['Oil prices rise on supply concerns', 'Oil prices rise after OPEC meeting'],
  ['Apple cuts its revenue guidance', 'Amazon cuts its revenue guidance'],
  ['Fed officials signal one more cut this year', 'Fed officials signal no more cuts this year'],
  ['Bitcoin tops $100,000 for the first time', 'Ethereum tops $10,000 for the first time'],
  ['China halts gas imports from Russia', 'India halts gas imports from Russia'],
  /* Too short to judge: a two-word squawk line shares everything with everything. */
  ['FED HOLDS', 'BOJ HOLDS'],
  ['IRAN LATEST', 'CHINA LATEST'],
];
for (const [a, b] of DIFFERENT) {
  if (sameStory(a, b)) bad(`same: these are two stories and were merged\n        "${a}"\n        "${b}"`);
}

/* The word set has to drop the scaffolding and keep the subject. */
const w = significant('BREAKING: The Fed has said it will raise rates by 25bp in September');
for (const must of ['fed', 'raise', 'rates', 'september']) {
  if (!w.has(must)) bad(`same: "${must}" is what the headline is about and was dropped`);
}
for (const never of ['the', 'has', 'will', 'by', 'in', 'breaking', '25bp']) {
  if (w.has(never)) bad(`same: "${never}" carries no subject and was kept`);
}

if (fail.length) {
  console.log(`same: ${fail.length} problem(s)`);
  for (const f of fail) console.log('  ' + f);
  process.exitCode = 1;
} else {
  console.log(`same: ${SAME.length} pairs merged, ${DIFFERENT.length} kept apart`);
}
