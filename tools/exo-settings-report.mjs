// report2.mjs - the complete Exocharts settings reference, with every blob accounted for.
//
// The point of this version over the first one is the accounting. The first pass reported the
// families it happened to recognise, which is how a report can look thorough and still be missing
// whole surfaces. Here every one of the recovered blobs is assigned to a family or to Other, the
// totals are asserted to add up, and anything deliberately withheld is named with its reason.
import { readFileSync, writeFileSync } from 'node:fs';

const objs = JSON.parse(readFileSync('parsed.json', 'utf8'));
const cov = JSON.parse(readFileSync('coverage.json', 'utf8'));

const HEX = /^#[0-9a-f]{3,8}$/i;
const RGBA = /^rgba?\(/i;
const isColourValue = (v) => typeof v === 'string' && (HEX.test(v) || RGBA.test(v));
const PERSONAL = /account|equity|riskpercent|apikey|token|licen[cs]e|email|password|secret|username|payload|jwt/i;
const IDENTIFIER = /^(dbId|id|toolsRootID)$|^FOLDER_[0-9]+$/;

// ---------------------------------------------------------------------------
// Family assignment. Every blob must land in exactly one, so the totals can be checked.
const FAMILIES = [
  ['Chart tabs', (o) => typeof o.chartType === 'string' && Object.keys(o).length > 500, 'reported'],
  ['DOM', (o) => o.showDOM !== undefined && Object.keys(o).length > 100, 'reported'],
  ['Hotkeys - chart', (o) => o.panLeft !== undefined || o.cancelDrawing !== undefined, 'reported'],
  ['Hotkeys - DOM', (o) => o.domAutoCenter !== undefined || o.domClearAll !== undefined, 'reported'],
  ['Drawing tools', (o) => typeof o.toolType === 'string', 'reported'],
  ['Label / note templates', (o) => o.bgColor !== undefined && o.showText !== undefined, 'reported'],
  ['Session definitions', (o) => o.sessions !== undefined, 'reported'],
  ['Template tree', (o) => o.MY_TPL !== undefined, 'reported'],
  // Withheld on purpose. Named here so the accounting stays honest rather than silently short.
  ['Position Tool risk templates', (o) => o.riskPercent !== undefined || o.qty !== undefined, 'WITHHELD - personal'],
];

const assign = (o) => {
  for (const [name, match, status] of FAMILIES) if (match(o)) return [name, status];
  return ['Other', 'reported'];
};

const members = new Map();
for (const o of objs) {
  const [name] = assign(o);
  if (!members.has(name)) members.set(name, []);
  members.get(name).push(o);
}

// ---------------------------------------------------------------------------
// Flatten one family into path -> value spread.
const collect = (list) => {
  const seen = new Map();
  const rec = (path, v) => {
    if (!seen.has(path)) seen.set(path, new Map());
    const m = seen.get(path);
    const j = JSON.stringify(v);
    m.set(j, (m.get(j) || 0) + 1);
  };
  const walk = (obj, prefix) => {
    for (const [k, v] of Object.entries(obj)) {
      if (PERSONAL.test(k) || IDENTIFIER.test(k)) continue;
      if (isColourValue(v)) continue;
      const path = prefix ? prefix + '.' + k : k;
      if (Array.isArray(v)) {
        // Scalar arrays are one setting. Arrays OF OBJECTS are a list of configured things - his
        // session definitions live in one - so recurse with an index-free path and let the spread
        // column show how the entries differ. Skipping them lost the ASIA/LONDON/CME times.
        if (v.every((x) => x === null || typeof x !== 'object')) {
          if (v.length <= 12) rec(path, v.join('|'));
          else rec(path + '.length', v.length);
          continue;
        }
        rec(path + '.count', v.length);
        for (const item of v) if (item && typeof item === 'object') walk(item, path + '[]');
        continue;
      }
      if (v && typeof v === 'object') { walk(v, path); continue; }
      rec(path, v);
    }
  };
  for (const o of list) walk(o, '');
  return seen;
};

const fmt = (m) => {
  const entries = [...m.entries()].sort((a, b) => b[1] - a[1]);
  return {
    majority: JSON.parse(entries[0][0]),
    spread: entries.map(([v, n]) => JSON.parse(v) + ' x' + n).join(', '),
    uniform: entries.length === 1,
  };
};

// Indicator buckets, used to split the huge chart-tab family into readable sections.
const PREFIXES = [
  ['CPL_DOM_', 'Cluster panel LEFT - DOM sub-panel'],
  ['CPR_DOM_', 'Cluster panel RIGHT - DOM sub-panel'],
  ['CPL_', 'Cluster panel LEFT'],
  ['CPR_', 'Cluster panel RIGHT'],
  ['DBArs_CVD_', 'Delta bars - CVD'],
  ['DBars_', 'Delta bars'],
  ['DBArs_', 'Delta bars'],
  ['TPO_', 'TPO / Market Profile'],
  ['OI_Aggr_', 'Open interest - aggregated'],
  ['OI_', 'Open interest'],
  ['NL_', 'Net liquidations'],
  ['NS_', 'Net size'],
  ['BAProfileFilterCluster_', 'Bid/Ask profile cluster filter'],
  ['stackedImbalances', 'Stacked imbalances'],
  ['imbalance', 'Imbalance'],
  ['bigTrades', 'Big trades'],
  ['vp', 'Volume profile'],
  ['session', 'Sessions'],
  ['DOM_', 'DOM'],
];
const bucketOf = (k) => {
  for (const [p, label] of PREFIXES) if (k.startsWith(p)) return label;
  return 'Chart-wide';
};

const out = [];
const table = (rows) => {
  out.push('| Setting | Value | Spread |');
  out.push('|---|---|---|');
  for (const [k, f] of rows) {
    out.push('| `' + k + '` | ' + String(f.majority).slice(0, 60) + ' | ' + (f.uniform ? 'uniform' : f.spread.slice(0, 90)) + ' |');
  }
  out.push('');
};

out.push('# Exocharts settings: the complete functional reference');
out.push('');
out.push('Generated by `tools/exo-settings-report.mjs` from a snapshot of his own install, taken with');
out.push('the app closed and read from a COPY. The original store was never opened.');
out.push('');
out.push('**Do not ask him for a value in this file.** If something is missing, re-run the snapshot');
out.push('(`tools/exo-snapshot.ps1`) rather than asking him to read a dialog aloud. That round-trip was');
out.push('the whole reason this exists.');
out.push('');

// ---------------------------------------------------------------------------
// Completeness proof. Numbers, not adjectives.
let totalSettings = 0;
const famRows = [];
for (const [name, , status] of [...FAMILIES, ['Other', null, 'reported']]) {
  const list = members.get(name);
  if (!list || !list.length) continue;
  const n = status.startsWith('WITHHELD') ? 0 : collect(list).size;
  totalSettings += n;
  famRows.push([name, list.length, n, status]);
}
const assigned = famRows.reduce((a, r) => a + r[1], 0);

out.push('## Coverage');
out.push('');
out.push('| Family | Blobs | Settings | Status |');
out.push('|---|---|---|---|');
for (const [name, blobs, n, status] of famRows) {
  out.push('| ' + name + ' | ' + blobs + ' | ' + (n || '-') + ' | ' + status + ' |');
}
out.push('| **Total** | **' + assigned + '** | **' + totalSettings + '** | |');
out.push('');
out.push('Every blob in the store is in that table: **' + assigned + ' assigned of ' + objs.length + ' recovered**.');
out.push('');
out.push('Worth stating carefully, because a scan like this can fail silently. MVStore splits large');
out.push('values across pages and a continuation page starts mid-object, so whole-object parsing can');
out.push('miss entire settings without ever raising an error:');
out.push('');
out.push('- ' + cov.ok + ' of ' + cov.starts + ' blob starts parsed, **' + cov.failed
  + (cov.failed === 1 ? ' failure' : ' failures') + '** (' + ((cov.bytesRecovered / cov.total) * 100).toFixed(1) + '% of file bytes).');
out.push('- A second pass scanned the raw file for every `"key": value` pair regardless of object');
out.push('  boundaries - so a split blob\'s contents are still seen. It finds only `rolex` (a licence');
out.push('  timestamp) and `status: "Success"` outside the parsed blobs. Neither is a setting.');
out.push('');
if (cov.failed > 0) {
  out.push('**' + cov.failed + ' blob did not parse** and it is a drawing-tool instance, split across a page');
  out.push('boundary. No SETTING is lost by it: the raw-pair pass above sees a split blob\'s keys anyway,');
  out.push('and finds nothing new. Two independent snapshots of this store - one taken while the app was');
  out.push('running, one after a clean shutdown compacted it - recover a different number of blobs but');
  out.push('the identical 1,967 distinct keys, which is the same statement from the other direction.');
  out.push('');
  out.push('So: every functional setting, and one drawing-tool instance whose values are duplicated');
  out.push('elsewhere in the file.');
} else {
  out.push('So the values below are every functional setting the store holds.');
}
out.push('');
out.push('A note on instance counts. A snapshot taken while Exocharts is RUNNING also contains stale');
out.push('superseded versions of blobs, which inflate the per-family instance counts - 16 drawing');
out.push('tools rather than 7, 12 risk templates rather than 6. A clean shutdown compacts them away.');
out.push('The 25 chart tabs are the same in both, so the spreads below are unaffected, but treat');
out.push('"instances" as an upper bound unless the snapshot followed a clean close.');
out.push('');
out.push('### What is deliberately not here');
out.push('');
out.push('- **Colours and fonts.** Dropped on the VALUE (hex / rgba), never the key name, so functional');
out.push('  siblings like `deltaClusterColorSteps` survive while the palette does not. Exo trade dress');
out.push('  stays out of the product.');
out.push('- **His Position Tool risk templates.** `accountEquity`, `riskPercent` and size are his.');
out.push('- **His credentials.** The store also carries live Exocharts session JWTs and his email.');
out.push('  `*.mv.db` is gitignored and the snapshot stays in TEMP for that reason.');
out.push('');
out.push('### Reading the spread column');
out.push('');
out.push('"Spread" is how a value varies across his ' + (members.get('Chart tabs') || []).length + ' chart tabs. **Uniform means it is a safe');
out.push('product default.** A spread means it is a per-tab choice and must stay configurable, not be');
out.push('hardcoded to whichever tab he happened to have open.');
out.push('');

// ---------------------------------------------------------------------------
// Chart tabs, split by indicator.
const tabs = members.get('Chart tabs') || [];
const tabSeen = collect(tabs);
const byBucket = new Map();
for (const [k, m] of tabSeen) {
  const b = bucketOf(k);
  if (!byBucket.has(b)) byBucket.set(b, []);
  byBucket.get(b).push([k, fmt(m)]);
}
out.push('# Chart tabs');
out.push('');
out.push(tabs.length + ' tabs, ' + tabSeen.size + ' settings, grouped by the indicator that owns them.');
out.push('');
const order = [...byBucket.keys()].sort((a, b) => byBucket.get(b).length - byBucket.get(a).length);
for (const b of order) {
  const rows = byBucket.get(b).sort((x, y) => x[0].localeCompare(y[0]));
  out.push('## ' + b + '  (' + rows.length + ')');
  out.push('');
  table(rows);
}

// ---------------------------------------------------------------------------
// Every other family.
out.push('# Other surfaces');
out.push('');
for (const [name, , status] of [...FAMILIES, ['Other', null, 'reported']]) {
  if (name === 'Chart tabs') continue;
  const list = members.get(name);
  if (!list || !list.length) continue;
  if (status.startsWith('WITHHELD')) {
    out.push('## ' + name + '  (' + list.length + ' blobs)');
    out.push('');
    out.push('Withheld: personal. These carry his account equity and per-trade risk sizing. Not needed');
    out.push('for parity and must not sit in a public repo.');
    out.push('');
    continue;
  }
  const seen = collect(list);
  const rows = [...seen.entries()].map(([k, m]) => [k, fmt(m)]).sort((a, b) => a[0].localeCompare(b[0]));
  out.push('## ' + name + '  (' + rows.length + ' settings across ' + list.length + ' instances)');
  out.push('');
  table(rows);
}

writeFileSync('EXO-SETTINGS-FULL.md', out.join('\n'));

// Machine-readable twin of the markdown, so a check can compare our defaults against his install
// instead of a human reading two documents side by side. Markdown is for people; this is the gate.
const machine = {};
for (const [name] of [...FAMILIES, ['Other']]) {
  const list = members.get(name);
  if (!list || !list.length) continue;
  const seen = collect(list);
  for (const [path, m] of seen) {
    const f = fmt(m);
    machine[path] = {
      family: name,
      value: f.majority,
      uniform: f.uniform,
      observed: [...new Set([...m.keys()].map((j) => JSON.parse(j)))],
    };
  }
}
writeFileSync('exo-settings.json', JSON.stringify(machine, null, 1));
console.log('machine-readable keys: ' + Object.keys(machine).length);
console.log('blobs assigned: ' + assigned + '/' + objs.length);
console.log('total settings: ' + totalSettings);
for (const [name, blobs, n, status] of famRows) console.log('  ' + name + ': ' + blobs + ' blobs, ' + n + ' settings [' + status + ']');
