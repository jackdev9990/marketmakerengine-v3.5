/* One-off: stamp src:'candle' on bars a pre-marker gap-fill run wrote on this dev box.
 * A bar with no cells and no side split but real volume can only have come from a candle - a
 * trade-built one carrying that shape is a violation verify:data would already have caught. */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join('data', 'bars', 'bybit');
let stamped = 0;
for (const symbol of readdirSync(root)) {
  const sdir = join(root, symbol);
  for (const grid of readdirSync(sdir)) {
    if (!grid.startsWith('t')) continue;
    const gdir = join(sdir, grid);
    if (!existsSync(gdir)) continue;
    for (const f of readdirSync(gdir).filter((x) => x.endsWith('.ndjson')).slice(-3)) {
      const path = join(gdir, f);
      const lines = readFileSync(path, 'utf8').split('\n').filter(Boolean);
      let touched = false;
      const out = lines.map((line) => {
        const b = JSON.parse(line);
        if (b.src || b.cells.length || b.totalBid || b.totalAsk || !(b.volume > 0)) return line;
        b.src = 'candle';
        b.trades = 0;
        touched = true;
        stamped++;
        return JSON.stringify(b);
      });
      if (touched) writeFileSync(path, `${out.join('\n')}\n`);
    }
  }
}
console.log(`stamped ${stamped} candle bars`);
