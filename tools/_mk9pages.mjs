/* Which settings pages are a flat wall of rows with no structure? */
import { TABS, PAGES } from '../web/lib/settings-layout.js';
const rows = [];
for (const tab of TABS) {
  for (const page of PAGES[tab.id] || []) {
    const specs = page.rows || [];
    const heads = specs.filter((r) => r && r.head).length;
    const notes = specs.filter((r) => r && r.note).length;
    const fields = specs.filter((r) => r && !r.head && !r.note && !r.button && !r.info && !r.infoSource).length;
    rows.push({ tab: tab.label, page: page.label, fields, heads, notes });
  }
}
rows.sort((a, b) => (a.heads - b.heads) || (b.fields - a.fields));
console.log('worst first: pages with many fields and no headings\n');
for (const r of rows.slice(0, 18)) {
  console.log(`${String(r.fields).padStart(3)} fields  ${String(r.heads).padStart(2)} heads  ${String(r.notes).padStart(2)} notes   ${r.tab} > ${r.page}`);
}
const flat = rows.filter((r) => r.heads === 0 && r.fields >= 7);
console.log(`\n${flat.length} page(s) carry seven or more fields with no heading at all`);
