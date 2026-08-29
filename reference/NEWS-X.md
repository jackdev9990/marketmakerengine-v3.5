# Reading X

The news feed has two ways to read an X account and picks by itself.

| | without a session | with a session |
| --- | --- | --- |
| route | `syndication.twitter.com` embed payload | X's own web API, the way x.com reads a profile |
| metered on | this box's IP address | the account |
| spacing between reads | 120s, 20 min after a refusal | 2.5s, widening as the window empties |
| what you get | whatever the widget feels like, which for some handles is a snapshot weeks old | the current timeline, in order, 40 posts a call |
| X accounts in the feed | off, with the reason printed on them | on, automatically |

Everything below is about giving this install a session. Nothing else has to change: the poller
turns the X rows on when it finds one and lets them go dark again when it does not.

## Why a session, and not a guest token

Asked and measured on 2026-08-23, because if X could be read without an account then none of the
risk below would be worth taking.

A GUEST TOKEN STILL WORKS, and that is the trap. One `POST /1.1/guest/activate.json`, no account,
and `UserTweets` answers **200 with 300KB of perfectly well-formed timeline** - a hundred posts,
correct ids, correct links, an avatar, everything this parser needs. `UserByScreenName` answers too.
It looks exactly like success.

Every entry in it is stamped `profile_best_highlights`. It is the account's **greatest hits**, not
its timeline. First Squawk's came back with the newest post nine months old and the oldest from
March 2020, and nothing else in the response says so.

That is the same failure the embed route has - a plausible answer that is quietly years behind - and
it is worse here, because everything else about it is right. So `x.ts` reads that label and treats a
curated answer as an ERROR with its own sentence. It is never a hundred rows the age filter happens
to throw away, because that reads as a quiet account.

`tools/fixtures/x-timeline.json` is three entries of that captured response, kept as the gate's
evidence.

**A session is therefore load-bearing, not a convenience.** There is no free anonymous route to a
current X timeline.

## What it costs

**It is against X's terms.** Automated access with a logged-in account is not permitted, and the
realistic penalty is the ACCOUNT rather than the address: a lock, or a suspension. Use an account
that exists for this and nothing else. Do not use one anybody reaches the business on.

**A session is a login.** `data/news/x-session.json` is written 0600 and `data/` is in
`.gitignore`, but anyone holding that file is signed in as that account. Treat it the way you would
treat a password, because that is what it is.

**Read only.** The module can do exactly two things - resolve a handle to an id, and read a
timeline. It cannot post, follow, like, or open a message, and there is no code path that could.

## Giving it a session

### The cookie route, which is the one to use

Sign in to x.com in a browser, then `F12` -> Application -> Cookies -> `https://x.com`, and copy the
values of `auth_token` and `ct0`.

```
npm run x:login -- --cookies
```

It asks for both, saves them, and immediately proves the session by asking X who it is signed in
as. One paste, no password anywhere near this process, and X sees a session it issued to a real
browser - which is the session least likely to be challenged a week later.

### The password route

```
npm run x:login
```

It walks X's own login: username, password, then whatever X asks for next. It handles the
confirmation code X mails when it does not recognise the address, and a 6-digit authenticator code
(set `X_TOTP_SECRET` to answer that without being asked). If X wants a captcha or an interstitial it
stops and says so, because at that point the honest answer is "X wants a browser" - use the cookie
route instead.

Credentials can come from the environment - `X_USERNAME`, `X_PASSWORD`, `X_EMAIL`, `X_TOTP_SECRET` -
for a run with nobody at the terminal. Typed at a prompt, the password is not echoed and does not
reach the shell's history.

### Checking it

```
npm run x:login -- --check                  which account, and does X still accept it
npm run x:login -- --test FirstSquawk       read one timeline and print what the feed would file
```

`--test` prints the newest post's age, which is the number that matters: it is how far behind the
account this feed is running.

## One session, one account, one machine

The quota belongs to the ACCOUNT, not to the process, so two machines holding the same session
share one budget and neither of them knows it. That happened on the day this shipped: the session
file was left in the working tree, a developer server picked it up alongside production, and the
account was being read 36 times a window instead of 18. Nothing failed. Nothing said anything.

So:

- **On the box, the session file is right.** It lives in `data/`, which deploys do not touch.
- **In a working tree, use the environment instead** - `X_AUTH_TOKEN` and `X_CT0` for the one
  command that needs it. A file in a shared tree is picked up by every server anybody starts in it,
  and deleting the file does not stop a process that has already read it. Restart it.
- The server prints which account it is reading as, and where the session came from, at boot.
  `[news] X: reading 3 accounts as @name (session from ...)`. If two machines print that line, they
  are sharing one budget.

## On the box

The session lives in `data/`, and `deploy/deploy.sh` ships `git archive HEAD` - which does not carry
`data/`, and untars over the top of it rather than replacing it. So a session set up on the box
**survives every deploy** and needs no unit-file change:

```
ssh -i ~/.ssh/atjliquidity_ed25519 root@72.5.42.132
cd /opt/liquiditycharts && npm run x:login -- --cookies
systemctl restart liquiditycharts
```

The restart is what makes the running server pick it up: the session is read once, at boot.

If you would rather hold the cookies in the environment, `X_AUTH_TOKEN` and `X_CT0` are read first
and win over the file. That needs `EnvironmentFile=-/opt/liquiditycharts/.env` adding to
`deploy/liquiditycharts.service`, and the unit copying to `/etc/systemd/system/` by hand -
`deploy.sh` does not install units.

## When it breaks

Everything the lane knows about itself is in `/api/news/sources` under `status.x`, and the settings
panel prints each source's own health beside it. Read that first: a source that stopped because a
cookie expired must never look like a quiet news day.

**"X rejected the session"** - the cookies expired or the account was signed out elsewhere. Get new
ones. This is the normal end of a session's life.

**"the X account is locked"** - X challenged the account. Sign in with a browser, clear the
challenge, take fresh cookies. Do not automate around this; it is X asking whether a person is
there, and answering "no" repeatedly is how an account is lost.

**"rate limited by X"** - the lane parks itself until the window X named reopens, and says how long
in the status. Nothing to do.

**A source suddenly reads nothing, or every X source stops at once** - X shipped a new web client
and rotated the query ids. This heals itself: the ids are read out of the client bundle and
re-read whenever a call 404s. If X ever changes shape faster than that, the override is immediate:

```
X_QID_USERTWEETS=...  X_QID_USERBYSCREENNAME=...
```

Both are visible in a browser's network tab on any profile page, in the request URL:
`/i/api/graphql/<this bit>/UserTweets`.

## Where the code is

| | |
| --- | --- |
| `src/news/x.ts` | session, login, query-id discovery, rate limits, and the parser |
| `src/cli/x-login.ts` | `npm run x:login` |
| `src/news/poller.ts` | the single-file X lane, and the rule that turns the sources on |
| `src/news/sources.ts` | which accounts, and why each one is where it is |
| `tools/verify-x.mjs` | `npm run verify:x`, in `npm run check` |

The gate holds the parser to a payload of X's own shape - repost, reply, thread module, long-form,
quote-post, visibility-limited post - because every one of those, read wrongly, produces a row that
looks fine and is not.
