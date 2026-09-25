import { sameStory } from '../src/news/similar.ts';
import { isMarketRelease } from '../src/news/sources.ts';
import { tag } from '../src/news/tag.ts';

let bad = 0;
const check = (ok: boolean, msg: string) => { if (!ok) { console.log('FAIL ' + msg); bad++; } };

/* THE TRANSCRIPTION TWINS (relaxed): same audio squawk, two typists. */
const TWIN_OK = [
  ['Trump: Iran is completely collapsing', 'IRAN IS COMPLETELY COLLAPSING!!! PRESIDENT DJT'],
  ['FED\'S POWELL: RATES ON HOLD', 'POWELL: RATES UNCHANGED'],
  ['FED\'S BOSTIC: WE MAY NEED TO CUT IN DECEMBER', 'BOSTIC: A DECEMBER CUT IS POSSIBLE'],
];
for (const [a, b] of TWIN_OK) check(sameStory(a, b, [], [], true), `twins merge: ${a.slice(0, 40)}`);

/* THE VETOES STILL HOLD EVEN RELAXED - real follow-ups with new information stay their own row. */
const TWIN_NO = [
  ['FED CUTS RATES BY 25BP', 'FED CUTS RATES BY 50BP'],
  ['FED\'S POWELL: RATES ON HOLD', 'FED\'S POWELL: RATES MAY NEED TO RISE'],
  ['FED\'S POWELL: RATES ON HOLD', 'FED HOLDS RATES, SIGNALING A CUT IS COMING'],
];
for (const [a, b] of TWIN_NO) check(!sameStory(a, b, [], [], true), `veto holds relaxed: ${a.slice(0, 40)}`);

/* NON-TWIN PAIRS keep the strict test: different phrasings of one subject do not merge. */
check(!sameStory('Oil prices rise on supply concerns', 'Oil prices rise after OPEC meeting'), 'strict pair stays two rows');

/* THE INTEL LABEL: "<wire label>: flash" is intelligence chatter, not Intel Corporation. */
const src = { fallback: ['world' as const] };
check(!tag('INTEL: Iran places all armed forces on its highest alert', src).assets.some((a) => a.sym === 'INTC'),
  'INTEL: label does not tag INTC');
check(!tag('INTEL: ECB launches Pontes for tokenized settlement', src).assets.some((a) => a.sym === 'INTC'),
  'INTEL: label does not tag INTC (crypto row)');
check(tag('Intel launches its new Panther Lake chips', src).assets.some((a) => a.sym === 'INTC'),
  'real Intel news still tags INTC');
check(tag('$INTC CEO says demand is strong', src).assets.some((a) => a.sym === 'INTC'),
  '$INTC cashtag still tags INTC');
check(tag('Intel and AMD report earnings this week', src).assets.some((a) => a.sym === 'INTC'),
  'bare "Intel" still tags INTC');
check(!isMarketRelease('Rainn Names Simintha Esson Chief Development Officer'), 'pr gate still drops fluff');

console.log(bad === 0 ? 'ALL GREEN' : `${bad} FAILURES`);
process.exit(bad === 0 ? 0 : 1);
