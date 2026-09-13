/* 20j: syncLiqMode must put the heat overlay back when the map mode goes off.
 * ON forces `liq.show` on (the map's own data layer); OFF restored everything BUT it, so
 * closing the liquidation map left the heat glued to the chart - the owner's "closed it
 * and it transferred to my other tab". */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const P = dir + '../web/app.js';
let t = readFileSync(P, 'utf8');
const once = (s) => { const n = t.split(s).length - 1; if (n !== 1) throw new Error(`marker x${n}: ${s.slice(0, 60)}`); };

const STASH = "        liqShow: cfg('liqmap.show'),";
once(STASH);
t = t.replace(STASH, STASH + `
        /* 20j: the heat overlay is the OTHER liquidation switch this mode forces - and the one
           the off path forgot, which is how closing the map left it glued to the chart: his
           "closed it and it transferred to my other tab". Saved beside the rest so the off
           flip can put it back exactly as the chart was wearing it. */
        heatShow: cfg('liq.show'),`);

const RESTORE = "      setValidated('liqmap.show', !!stash.liqShow);";
once(RESTORE);
t = t.replace(RESTORE, RESTORE + `
      /* The heat goes back to what the chart wore before the map took it over. An old stash
         without the field means off - today's true is the leak, not a preference. */
      setValidated('liq.show', stash.heatShow === true);`);

writeFileSync(P, t);
console.log('app.js leak fix applied');
