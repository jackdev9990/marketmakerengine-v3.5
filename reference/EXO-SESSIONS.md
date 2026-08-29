# Session presets: his install against ours

Read from his store on 2026-08-24 (`npm run exo:refresh`). All nine of his are `readonly: true`,
so this is **Exocharts' own built-in session catalogue**, not his personal edits - which makes it
the reference definition rather than one trader's preference.

## His nine

Ranges are in the session's OWN timezone. `[first]` marks the range Exocharts treats as the
session open, which is the one that anchors the day boundary.

| Session | Timezone | Ranges |
|---|---|---|
| Crypto | UTC | Crypto session 00:00-24:00 `[first]` |
| **Tok.Lon.NY.** | UTC (ref America/New_York) | Tokyo 00:00-08:00 `[first]`, London 08:00-14:30, USA 14:30-24:00 |
| London LSE | Europe/London | 00:00-08:00, **London LSE 08:00-16:30** `[first]`, Overnight 16:30-24:00 |
| CME USA | America/Chicago | 00:00-08:30, **CME RTH 08:30-01:00** `[first]`, GLOBEX 15:00-24:00 |
| NASDAQ USA | America/New_York | 00:00-09:30, **Nasdaq RTH 09:30-16:00** `[first]`, Overnight 16:00-24:00 |
| Honk Kong HKEX | Asia/Hong_Kong | 00:00-10:00, **HKEX 10:00-16:00** `[first]`, Overnight 16:00-24:00 |
| Tokyo TSE | Asia/Tokyo | 00:00-09:00, **Tokyo TSE 09:00-15:00** `[first]`, Overnight 15:00-24:00 |
| **Vilnius LT** | Europe/Vilnius | 00:00-10:00, **NASDAQ Baltic 10:00-16:00** `[first]`, Overnight 16:00-24:00 |
| Default UTC | UTC | UTC Open 00:00-24:00 `[first]` |

("Honk Kong" is his install's spelling, not a typo here.)

## Ours

`SESSIONS` in `web/lib/settings.js` - one number per session, an offset in hours from UTC midnight.

## Where we agree

Converting his `[first]` range into UTC **with northern-hemisphere summer DST in force**, our
offsets are correct on all seven sessions we implement:

| Session | His open, local | In UTC (summer) | Our offset | |
|---|---|---|---|---|
| Tokyo TSE | 09:00 JST (UTC+9) | 00:00 | 0 | agrees |
| Hong Kong HKEX | 10:00 HKT (UTC+8) | 02:00 | 2 | agrees |
| London LSE | 08:00 BST (UTC+1) | 07:00 | 7 | agrees |
| NASDAQ USA | 09:30 EDT (UTC-4) | 13:30 | 13.5 | agrees |
| CME USA | 08:30 CDT (UTC-5) | 13:30 | 13.5 | agrees |
| Crypto / Default UTC | 00:00 UTC | 00:00 | 0 | agrees |

## The hazard: our offsets are only right for half the year

**This is the finding, and it is currently invisible.** His sessions carry a real IANA timezone,
so `Europe/London` moves with British Summer Time on its own. Ours are fixed numbers, and the
numbers we hold are the SUMMER ones. Today is August, so everything agrees and nothing looks wrong.

When the clocks go back, our fixed offsets are an hour out and his are not:

| Session | Our offset | Correct in winter | Wrong by |
|---|---|---|---|
| London LSE | 7 | 8 (08:00 GMT) | 1 hour |
| NASDAQ USA | 13.5 | 14.5 (09:30 EST) | 1 hour |
| CME USA | 13.5 | 14.5 (08:30 CST) | 1 hour |

Tokyo and Hong Kong are unaffected - neither Japan nor Hong Kong observes DST, which is why those
two would keep agreeing and could make the others look like isolated glitches.

Everything anchored to the session boundary moves with it. `SESSIONS` is read once in
`web/app.js` as `sessionOffsetMs()` and reaches four places:

- `web/lib/levels.js` - the **auto-markers**: dOpen, dHigh, dLow, dPOC, dVAH/dVAL and their weekly
  siblings. These are the ones verified to match Exocharts exactly, by `npm run verify:levels`.
- `web/lib/profile.js` - which prints fall in which profile period.
- `web/lib/cpr.js` - the composite profiles, including CPL's "Day / Week / Month" periods.
- `web/app.js` - the session grid itself.

The failure is quiet. The chart still draws, the boxes still line up with each other, and the
day markers still sit on a day boundary - just not the venue's. Only a comparison against the
reference tool shows it.

**Who it bites:** the default session is `Default UTC` (offset 0), which has no DST and is
therefore safe year-round. So is Crypto. The exposure is limited to users who pick London LSE,
NASDAQ USA or CME USA - and `verify:levels` runs on the default, so a green gate would not catch
this.

Worth noting the US and European changeover dates differ by a fortnight, so there is a window each
spring and autumn where London is wrong and New York is not, or the reverse.

**Not fixed here on purpose.** Moving from fixed offsets to timezone-aware boundaries touches the
session grid, TPO splitting and marker scoping at once, and load-bearing changes of that shape
deserve their own session rather than being slipped in beside a settings audit.

## What we do not have

- **Tok.Lon.NY.** - the three-way Tokyo/London/USA split. Our model cannot express it at all: a
  single offset has no way to say "three named ranges inside one day". This is the one preset that
  needs a data-model change rather than a new row in the table.
- **Vilnius LT** - NASDAQ Baltic. A row in the table, and honestly a niche one.

Also unmodelled: his `mergeBoth` flag, his separate `refTimeZone` (CME USA runs on
America/Chicago but references America/New_York), and per-range names, which is what lets his
chart label a block "GLOBEX" rather than "Session 3".
