import { SOURCES } from '../src/news/sources.js';
const on = SOURCES.filter((s) => !s.off);
const off = SOURCES.filter((s) => s.off);
console.log(`ON (${on.length}): ${on.map((s) => s.name).join(', ')}`);
console.log();
console.log(`OFF (${off.length}): ${off.map((s) => s.name).join(', ')}`);
