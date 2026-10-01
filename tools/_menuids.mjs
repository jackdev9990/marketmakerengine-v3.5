/* List the toolbar/menu control ids the app actually renders, so probes can click them. */
import { readFileSync } from 'node:fs';
for (const f of ['web/app.js', 'web/lib/shell.js', 'web/chart.html', 'web/lib/indicators-menu.js', 'web/lib/window.js']) {
  try {
    const t = readFileSync(f, 'utf8');
    const ids = [...t.matchAll(/\bid\s*[:=]\s*["']([A-Za-z][\w-]*(?:btn|Btn|Menu|menu|bar)[\w-]*)["']/g)].map((m) => m[1]);
    const hrefs = [...t.matchAll(/getElementById\(["']([\w-]+)["']\)/g)].map((m) => m[1]);
    console.log(f, '\n  id=:', [...new Set(ids)].slice(0, 24).join(', ') || '(none)', '\n  getElementById:', [...new Set(hrefs)].slice(0, 24).join(', ') || '(none)');
  } catch (e) { console.log(f, 'ERR', e.code); }
}
