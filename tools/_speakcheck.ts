/* speak-map check: print what the voice will say for the tricky ones */
import { speakable } from '../web/../src/news/speak.ts';
for (const h of [
  'XI JINPING: TARGETING CREW-13 LAUNCH AT 11:10AM EDT',
  'CRUDE OIL FALLS MORE THAN 1% TO 89.60/BBL ON HOPES',
  'FOMC: RATES UNCHANGED, 25BP CUTS EXPECTED VS 50BP PREV',
]) {
  console.log(speakable(h));
}

