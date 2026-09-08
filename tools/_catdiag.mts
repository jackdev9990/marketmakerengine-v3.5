import { loadCatalogue } from '/opt/liquiditycharts/src/venues/catalogue.js';
const t = Date.now();
try {
  const c = await loadCatalogue();
  console.log('ms', Date.now() - t, 'symbols', c.symbols.length);
} catch (e) {
  console.log('ERR', String(e).slice(0, 160));
}
process.exit(0);
