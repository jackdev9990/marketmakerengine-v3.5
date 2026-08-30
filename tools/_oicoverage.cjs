/* Coverage check: how many HL OI series are actively appended, and sample line counts. */
const { execSync } = require('node:child_process');
const root = '/opt/liquiditycharts/data/oi/hyperliquid/linear';
const fresh = execSync(`find ${root} -name "$(date +%F).ndjson" -mmin -3 | wc -l`).toString().trim();
console.log('series updated in last 3 min:', fresh);
const total = require('node:fs').readdirSync(root).length;
console.log('total series:', total);
for (const s of ['xyz:TSLA', 'xyz:GOLD', 'xyz:NFLX', 'xyz:SP500', 'xyz:AAPL']) {
  try {
    const p = `${root}/${s}/${new Date().toISOString().slice(0, 10)}.ndjson`;
    console.log(s, execSync(`wc -l < "${p}"`).toString().trim(), 'points');
  } catch { console.log(s, 'none'); }
}
