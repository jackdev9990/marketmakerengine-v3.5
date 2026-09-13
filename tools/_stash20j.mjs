/* 20j: the liq-mode stash must die on arrival at a non-map tab (it belongs to one tab's own
 * toggle), or closing the map paints its dress onto the chart you land on. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const P = dir + '../web/app.js';
let t = readFileSync(P, 'utf8');
const once = (s) => { const n = t.split(s).length - 1; if (n !== 1) throw new Error(`marker x${n}: ${s.slice(0, 70)}`); };

const ANCHOR = `  if (t.liqMode != null) setV(S.settings, 'liqmap.chartMode', t.liqMode === true);
  else if (t.view || t.symbol) setV(S.settings, 'liqmap.chartMode', false);`;
once(ANCHOR);
t = t.replace(ANCHOR, `  /* 20j: THE STASH BELONGS TO ONE TAB'S OWN TOGGLE. Going into map mode stashes the chart's
     dress so coming back out can restore it - but the stash is keyed to nothing, and arriving
     here on a NON-map tab after one means the off flip would paint the map's dress over the
     tab this is: his "closed the heatmap and it transferred to my other tab". This tab's own
     shown already restored what it wears; the stash may not overrule it. A same-tab toggle
     never passes through here, so its stash survives to do its job. Cleared BEFORE the mode
     setting below, in case a settings watcher fires the off flip synchronously. */
  if (t.liqMode !== true) { try { localStorage.removeItem(LIQ_STASH_KEY); } catch { /* private mode */ } }
` + ANCHOR);

writeFileSync(P, t);
console.log('stash-clear applied');
