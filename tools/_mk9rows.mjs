import { TABS, PAGES } from '../web/lib/settings-layout.js';
import { defaults } from '../web/lib/settings.js';
const S = defaults();
const want = process.argv[2];
for (const tab of TABS) for (const page of PAGES[tab.id] || []) {
  if (page.label !== want && page.id !== want) continue;
  console.log(`== ${tab.label} > ${page.label} (${page.id})`);
  for (const r of page.rows || []) {
    if (typeof r === 'string') {
      const [g, k] = r.split('.');
      console.log(`   ${r.padEnd(34)} ${(S[g] && S[g].fields[k] && S[g].fields[k].label) || '?'}`);
    } else if (r.head) console.log(`  HEAD  ${r.head}`);
    else if (r.note) console.log(`  note  ${String(r.note).slice(0, 60)}...`);
    else if (r.button) console.log(`  btn   ${r.button}`);
    else if (r.row) console.log(`   ${r.row.join(' + ').padEnd(34)} ${r.label || ''}`);
    else if (r.path) {
      const [g, k] = r.path.split('.');
      console.log(`   ${r.path.padEnd(34)} ${r.label || (S[g] && S[g].fields[k] && S[g].fields[k].label) || ''}`);
    } else console.log('   ?', JSON.stringify(r).slice(0, 70));
  }
}
