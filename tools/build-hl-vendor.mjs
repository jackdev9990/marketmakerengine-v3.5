/* Flatten the Hyperliquid signing SDK into one committed browser module.
 *
 *   node tools/build-hl-vendor.mjs        # writes web/vendor/hl.js
 *   node tools/build-hl-vendor.mjs --check  # fails if the committed copy is stale
 *
 * The --check form is what the verify gate runs: a vendored bundle that has drifted from the
 * package it was built from is the kind of thing that is invisible until the day it matters.
 */
import { build } from 'esbuild';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

const OUT = 'web/vendor/hl.js';
const check = process.argv.includes('--check');

/* Read the versions off disk rather than through require(): both packages define an `exports`
 * map that deliberately hides ./package.json from module resolution. */
const ver = (pkg) => JSON.parse(readFileSync(`node_modules/${pkg}/package.json`, 'utf8')).version;
const sdk = ver('@nktkas/hyperliquid');
const viem = ver('viem');

const res = await build({
  entryPoints: ['tools/vendor/hl-entry.js'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  write: false,
  banner: {
    js: `/* GENERATED - do not edit. node tools/build-hl-vendor.mjs\n`
      + `   @nktkas/hyperliquid ${sdk} + viem ${viem} (MIT). Source: tools/vendor/hl-entry.js */`,
  },
});

const next = res.outputFiles[0].text;

if (check) {
  const have = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  if (have !== next) {
    console.error(`STALE: ${OUT} does not match a fresh build of tools/vendor/hl-entry.js`);
    console.error('  run: node tools/build-hl-vendor.mjs   (and commit the result)');
    process.exit(1);
  }
  console.log(`ok  ${OUT} matches @nktkas/hyperliquid ${sdk} + viem ${viem}`);
} else {
  mkdirSync('web/vendor', { recursive: true });
  writeFileSync(OUT, next);
  console.log(`wrote ${OUT}  ${(next.length / 1024).toFixed(1)} KiB  (sdk ${sdk}, viem ${viem})`);
}
