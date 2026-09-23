/* The entertainment-review junk rules: quoted-title reviews die, market headlines survive.
   npx tsx tools/_junkcheck.mts */
import { isJunk } from '../src/news/sources.js';

const junk = [
  /* The row that started it - Forbes, tagged AAPL off the word Apple. */
  '‘Brothers’ Review: Matthew McConaughey And Woody Harrelson Pal Around In Charming Apple TV Comedy',
  '"Severance" Review: Ben Stiller\'s Apple TV Drama Returns',
  'Review: ‘Theinstapp’ Is the Streaming Show Nobody Asked For',
  'Trailer: ‘Foundation’ Season 3 Drops on Apple TV+',
];

const keep = [
  'Apple suppliers shift iPhone production ahead of tariffs',
  'AAPL earnings: Apple beats on revenue, guides higher',
  'Fed’s review of bank oversight finds supervisory flaws',
  'Apple TV+ price increase could lift services revenue',
  'EU review of Apple’s App Store rules nears decision',
  'BofA raises Apple price target to $260 on services growth',
];

let fail = 0;
for (const t of junk) {
  if (!isJunk(t)) { console.error('NOT CAUGHT (should be junk):', t); fail = 1; }
}
for (const t of keep) {
  if (isJunk(t)) { console.error('WRONGLY JUNKED (market news):', t); fail = 1; }
}
console.log(fail ? 'FAIL' : `PASS: ${junk.length} junk shapes caught, ${keep.length} market headlines survive`);
process.exit(fail);
