/* Give this install an X session, and prove it works.
 *
 *   npm run x:login                 sign in with a username and password, answering X's challenges
 *   npm run x:login -- --cookies    paste auth_token and ct0 out of a signed-in browser (better)
 *   npm run x:login -- --check      say which account the stored session is, and whether X likes it
 *   npm run x:login -- --ids        re-read X's query ids out of its client bundle, no session needed
 *   npm run x:login -- --test FirstSquawk   read one timeline and print what the feed would file
 *
 * THE COOKIE ROUTE IS THE ONE TO USE. Sign in with a browser, copy two cookies, done: no password
 * comes near this process, and X sees a session it issued to a real browser rather than a login
 * from a datacentre, which is the session least likely to be challenged a week later.
 *
 *   In Chrome, on x.com: F12 -> Application -> Cookies -> https://x.com -> the values of
 *   `auth_token` and `ct0`.
 *
 * Either way the session lands in data/news/x-session.json, 0600, ignored by git. On the box, set
 * X_AUTH_TOKEN and X_CT0 in /opt/liquiditycharts/.env instead and the server reads those first -
 * see reference/NEWS-X.md.
 */
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { fetchXUser, loadSession, loginWithPassword, refreshQueries, saveSession, sessionFromCookies, whoAmI, xStatus } from '../news/x.js';

const args = process.argv.slice(2);
const has = (f: string) => args.includes(f);
const val = (f: string) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};

/* The reader is opened only if something actually needs asking. Opening it up front holds stdin
   resumed for the whole run, and a `--check` that then exits from inside that state aborts on
   Windows with a libuv assertion rather than printing its result. */
let rl: ReturnType<typeof createInterface> | null = null;
const ask = async (q: string) => {
  rl ??= createInterface({ input: stdin, output: stdout });
  return (await rl.question(`${q}: `)).trim();
};

/* A password typed at a terminal should not stay on the screen or in the shell's history, so it is
   asked for with the echo turned off rather than passed as an argument. Node's readline has no
   switch for that, so the terminal is put in raw mode for the length of the answer. */
async function askSecret(q: string): Promise<string> {
  stdout.write(`${q}: `);
  const tty = stdin.isTTY;
  if (tty) stdin.setRawMode(true);
  let out = '';
  await new Promise<void>((resolve) => {
    const onData = (buf: Buffer) => {
      for (const ch of buf.toString('utf8')) {
        if (ch === '\r' || ch === '\n') {
          stdin.off('data', onData);
          if (tty) stdin.setRawMode(false);
          stdout.write('\n');
          return resolve();
        }
        const code = ch.charCodeAt(0);
        /* ctrl-C at a password prompt means stop, not a password with a control character in it. */
        if (code === 3) { if (tty) stdin.setRawMode(false); stdout.write('\n'); process.exit(130); }
        if (code === 127 || code === 8) { out = out.slice(0, -1); continue; }
        out += ch;
      }
    };
    stdin.on('data', onData);
    stdin.resume();
  });
  return out.trim();
}

function printStatus(): void {
  const s = xStatus();
  console.log('');
  console.log(`  session      ${s.configured ? 'yes' : 'NONE'}${s.from ? ` (from ${s.from})` : ''}`);
  if (s.account) console.log(`  account      @${s.account}`);
  if (s.error) console.log(`  error        ${s.error}`);
  if (s.limitRemaining != null) console.log(`  quota        ${s.limitRemaining} calls left in this window`);
  console.log(`  spacing      ${Math.round(s.spacingMs / 1000)}s between X reads`);
  console.log(`  query ids    ${s.queryIds ? Object.entries(s.queryIds).map(([k, v]) => `${k}=${v}`).join(', ') : 'not discovered yet'}`);
  console.log('');
}

async function check(): Promise<number> {
  if (!loadSession()) {
    console.log('No X session. Run `npm run x:login -- --cookies` and paste auth_token and ct0.');
    return 1;
  }
  try {
    const who = await whoAmI();
    console.log(`X accepted the session. It is signed in as @${who}.`);
    printStatus();
    return 0;
  } catch (e) {
    console.log(`X refused the session: ${e instanceof Error ? e.message : String(e)}`);
    printStatus();
    return 1;
  }
}

async function test(handle: string): Promise<number> {
  try {
    const got = await fetchXUser(handle.replace(/^@/, ''));
    console.log(`@${handle}: ${got.posts.length} posts, avatar ${got.avatar ? 'found' : 'not published'}`);
    for (const p of got.posts.slice(0, 8)) {
      const age = Math.round((Date.now() - p.ts) / 60_000);
      console.log(`  ${String(age).padStart(5)}m  ${p.title.slice(0, 96)}`);
    }
    const newest = got.posts.reduce((a, p) => Math.max(a, p.ts), 0);
    console.log(`  newest post is ${Math.round((Date.now() - newest) / 60_000)} minutes old`);
    printStatus();
    return 0;
  } catch (e) {
    console.log(`could not read @${handle}: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}

async function main(): Promise<number> {
  if (has('--check')) return check();

  if (has('--ids')) {
    /* No session and no call to X's API: this only reads the javascript x.com serves anybody. */
    try {
      const ops = await refreshQueries();
      for (const [op, spec] of Object.entries(ops)) {
        console.log(`  ${op.padEnd(20)} ${spec.id}`);
        console.log(`  ${' '.repeat(20)} ${spec.features.length} feature flags, ${spec.toggles.length} field toggles`);
      }
      const missing = Object.entries(ops).filter(([, spec]) => !spec.id).map(([op]) => op);
      if (missing.length) { console.log(`could not find: ${missing.join(', ')}`); return 1; }
      return 0;
    } catch (e) {
      console.log(`could not read the client bundle: ${e instanceof Error ? e.message : String(e)}`);
      return 1;
    }
  }
  const t = val('--test');
  if (t) return test(t);

  if (has('--cookies')) {
    console.log('Sign in on x.com, then: F12 -> Application -> Cookies -> https://x.com');
    const auth = await ask('auth_token');
    if (!auth) { console.log('nothing pasted'); return 1; }
    const ct0 = await ask('ct0 (blank to let X issue one)');
    const s = await sessionFromCookies(auth, ct0 || undefined);
    saveSession(s);
    console.log('saved to data/news/x-session.json');
    return check();
  }

  /* The password route. Credentials are taken from the environment when they are there, because
     that is how this gets run non-interactively, and asked for otherwise. */
  const username = val('--user') ?? process.env.X_USERNAME ?? await ask('X username or email');
  if (!username) { console.log('no username'); return 1; }
  const password = process.env.X_PASSWORD ?? await askSecret('password');
  if (!password) { console.log('no password'); return 1; }
  const email = val('--email') ?? process.env.X_EMAIL;
  const totpSecret = process.env.X_TOTP_SECRET;

  console.log('signing in...');
  try {
    const s = await loginWithPassword({
      username,
      password,
      ...(email ? { email } : {}),
      ...(totpSecret ? { totpSecret } : {}),
      ask: (what) => ask(`X is asking for ${what}`),
    });
    saveSession(s);
    console.log('saved to data/news/x-session.json');
    return check();
  } catch (e) {
    console.log(`login failed: ${e instanceof Error ? e.message : String(e)}`);
    console.log('If X wanted a captcha or an interstitial, sign in with a browser and use');
    console.log('`npm run x:login -- --cookies` instead. That route does not draw challenges.');
    return 1;
  }
}

/* An exit CODE rather than an exit CALL: node then closes stdin itself, in the order libuv expects.
   process.exit() from a run that had the terminal in raw mode aborts the process on Windows before
   the last line is flushed. */
main()
  .then((code) => { rl?.close(); process.exitCode = code; })
  .catch((e) => { rl?.close(); console.error(e); process.exitCode = 1; });
