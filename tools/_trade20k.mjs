/* 20k: wire the `trade` view (HyperDiscipline face) into the view system + hub CTA. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const once = (t, s, tag) => { const n = t.split(s).length - 1; if (n !== 1) throw new Error(`${tag} x${n}: ${s.slice(0, 70)}`); };

/* ------------------------------------------------------------------- views.js */
{
  const P = dir + '../web/lib/views.js';
  let t = readFileSync(P, 'utf8');
  const A = "  { action: 'bookView', view: 'book', icon: 'dom', label: 'DOM',";
  once(t, A, 'views');
  t = t.replace(A, `  /* THE EXCHANGE DOOR. HyperDiscipline's /trade face ported in: live Hyperliquid data, the
     discipline ticket, and the guarded handoff to HD's own app for anything that routes. */
  { action: 'tradeView', view: 'trade', icon: 'zap', label: 'Trade',
    hint: 'The Hyperliquid ticket with HD guardrails' },
` + A);
  writeFileSync(P, t);
}

/* ----------------------------------------------------------------- newtab.js */
{
  const P = dir + '../web/lib/newtab.js';
  let t = readFileSync(P, 'utf8');
  let A = "  news: () => import('./news-view.js?v=20260907o'),\n};";
  once(t, A, 'nt module');
  t = t.replace(A, "  news: () => import('./news-view.js?v=20260907o'),\n  trade: () => import('./trade-view.js'),\n};");
  A = "const VIEW_CLOSER = {\n  flows: 'closeFlows',";
  once(t, A, 'nt closer');
  t = t.replace(A, "const VIEW_CLOSER = {\n  trade: 'closeTradeView',\n  flows: 'closeFlows',");
  A = "  else if (initial === 'book') started = stepBook(handlers, true);";
  once(t, A, 'nt dispatch');
  t = t.replace(A, A + "\n  else if (initial === 'trade') started = stepTrade(handlers);");
  A = 'async function viewModule(name) {';
  once(t, A, 'nt step');
  t = t.replace(A, `/* THE TRADE VIEW: HyperDiscipline's /trade face - live Hyperliquid data, the discipline
   ticket, and the guarded handoff. The module doc carries the whole plan. */
function stepTrade(handlers) {
  clearSteps();
  if (handlers.onView) handlers.onView('Trade');
  const hint = el('div', 'newtab-hint', 'Opening the trade terminal\u2026');
  host.appendChild(hint);
  viewModule('trade').then((m) => {
    if (!m || !host) return;
    hint.remove();
    m.renderTradeView(host, { onBack: () => step1(handlers) });
  });
}

` + A);
  writeFileSync(P, t);
}

/* -------------------------------------------------------------------- app.js */
{
  const P = dir + '../web/app.js';
  let t = readFileSync(P, 'utf8');
  let A = "        || name === 'bookView') {";
  once(t, A, 'door');
  t = t.replace(A, "        || name === 'bookView' || name === 'tradeView') {");
  A = "        bookView: 'book',\n      }[name];";
  once(t, A, 'map');
  t = t.replace(A, "        bookView: 'book', tradeView: 'trade',\n      }[name];");
  A = "if (id === 'trade') return chromeApi.action('bookView');";
  once(t, A, 'hub');
  t = t.replace(A, "/* THE TRADE DOOR IS THE EXCHANGE PANEL NOW: HD's face, not the DOM. */\n    if (id === 'trade') return chromeApi.action('tradeView');");
  writeFileSync(P, t);
}

console.log('trade view wired');
