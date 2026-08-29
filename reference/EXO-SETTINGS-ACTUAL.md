# Gustav's actual Exocharts settings, read from his install

> **SUPERSEDED for coverage, 2026-08-24.** This file records about fifteen parity-critical
> values. The complete dump - roughly 2,000 settings across 25 chart tabs, plus the DOM, both
> hotkey maps and the drawing tools - is in **EXO-SETTINGS-FULL.md**, regenerated from a fresh
> snapshot. Read that first. This file is kept for its reasoning, which the generated one has
> no room for: why the imbalance ratio matters, and what must not be taken from the store.


Read 2026-08-19 from `C:\Exocharts\dao\exo_one.mv.db` (H2 MVStore), working on a **copy** taken
while Exocharts was closed. The original was never opened or modified.

## How to read it again

CORRECTED 2026-08-23: the earlier note here claimed `java.exe` was stripped from the jpackage
runtime and that H2 own tools could not be run. That was wrong.
`C:\Exocharts\system\bin\Exocharts.exe` IS the JDK 25 launcher - it answers `-version` and runs
`org.h2.tools.Shell` / `org.h2.tools.Script` against `lib\h2-1.4.200.jar`. Use it: the SQL route
yields TABLE NAMES, so each settings blob can be attributed to the entity that owns it, which the
blob scan alone cannot do.

The connection is `jdbc:h2:file:<db>`, user `SA`, no password, no cipher (read from
`C:\Exocharts\log\Exocharts_runtime.log`). Always open a COPY with `ACCESS_MODE_DATA=r`.

The blob scan still works and is kept as a cross-check: MVStore keeps these blobs as uncompressed
JSON, so a balanced-brace scan recovers them without H2. If the two routes disagree on a value,
that is a bug to investigate, not a number to average.

The database is exclusively locked while Exocharts runs, so the snapshot must be taken with the
app closed. `tools/exo-snapshot.ps1` waits for exit, copies, and relaunches via Safe Launch.

Result: **64 JSON blobs, 1,957 distinct setting keys, 23 chart-tab settings objects.**

## The parity-critical values

Values are given with their spread across all 23 tabs, because several differ per tab. The
majority value is what the product should default to.

| Setting | Exo key | Value | Spread across 23 tabs |
|---|---|---|---|
| **Imbalance ratio** | `imbalancePerc` | **250** (= 250% = **2.5x**) | 250 x22, 244 x1 |
| Imbalance box | `imbalanceBox` | true | true x22 |
| Imbalance ignore zeros | `imbalanceNoZero` | false | false x23 |
| **Stacked imbalance min count** | `stackedImbalancesSettings.minStack` | **3** | 3 x23 |
| Stacked imbalance min volume | `.minImbalanceVol` | 1 | x23 |
| Stacked imbalance enabled | `showStackedImbalances` | **false** | x23 |
| **Value area %** | `VAPerc` | **68** | 68 x20, 60 x3 |
| TPO value area % | `TPO_VAPerc` | **70** | 70 x15, 68 x8 |
| Cluster mode | `chartType` | Delta Ladder Profile | DLP x9, Delta Cluster x9, Void x4, Volume Cluster x1 |
| Cluster text mode | `textType` | Bid-Ask | Bid-Ask x19, None x4 |
| Tick multiplier | `clusterMultiplier` | per tab | 8 x9, 1 x6, 20 x5, 250/10/50 x1 each |
| Raw POC | `rawPoc` | false | x23 |
| POC border | `pocBorder` / `pocBorderWidth` / `pocBorderFullSpan` | true / 1 / true | x23 |
| TPO split | `TPOMode` | Split by Session | Session x16, UTC+00 x4, Day/Week/Month x1 each |

### Two things worth flagging

1. **The imbalance ratio was wrong in our config.** It was set to 3.0 as a placeholder; the real
   value is **2.5**. Every imbalance and stacked-imbalance marking would have been computed against
   the wrong threshold.
2. **`minStack: 3` is not documented anywhere public.** Exocharts' own manual has a
   `Stacked Imbalance > Main settings` article whose body is literally empty - confirmed through two
   separate Zendesk API paths. The value only exists inside the app.

## Full stacked-imbalance object

```json
{"minStack":3,"minImbalanceVol":1,"dataLimitOffset":100000,"strokeWidth":1,
 "showB":true,"showA":true,"showBothImbalanced":true,"customDash":false,
 "strokeDasharray":"Solid","customDashWidth":6,"globalAlpha":0.3,
 "fadeByVolume":false,"nakedSIB":true,"minWidth":5}
```

Colour values are deliberately omitted - see below.

## What NOT to take from this file

- **No colours.** The store carries Exo's full palette, including per-feature stroke colours. Those
  are trade dress and stay out of the product entirely, along with their bundled font.
- **No personal data.** The blobs also contain Position Tool risk settings (`accountEquity` and
  similar). Those are his, irrelevant to the build, and are not recorded here or in the repo.
- **Structure, not expression.** What we take is the *functional* configuration: thresholds,
  counts, percentages, modes. That is how the tool behaves, not how it looks.
