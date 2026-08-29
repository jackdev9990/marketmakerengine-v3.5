# orderflow-mobile

Mobile-first order-flow viewer (footprint + OI + CVD) for Bybit inverse BTCUSD.
Greenfield TypeScript. Architecture inspired by Exocharts (Windows-only), rebuilt to run
on a VPS and be read from an iPhone.

## Architecture (4 layers)

1. **Ingest** - normalize every trade to `{ ts, price, size, side, venue, symbol }`.
   - Backfill: Bybit public daily trade dumps (`public.bybit.com/trading/BTCUSD/`).
   - Live (next): Bybit v5 public WS `publicTrade.BTCUSD` + `tickers.BTCUSD` (OI).
2. **Raw + warehouse** - NDJSON (always) plus a DuckDB columnar warehouse (`data/orderflow.duckdb`).
3. **Aggregate** - footprint engine: `Map<priceLevel -> { bidVol, askVol, delta, trades }>` per
   (bar, tickSize). Buy aggressor -> ask volume, sell aggressor -> bid volume. Plus POC + running CVD.
4. **Render** (next) - React mobile footprint / tape / OI / CVD view over a WS/REST API.

## Run

```
npm install
npm run backfill 30     # backfill last 30 UTC days of BTCUSD
npm run stats           # verify + summarize the DuckDB warehouse
npm run typecheck
```

Output lands in `data/` (gitignored): `footprint_bars.ndjson` + `orderflow.duckdb`
(tables `footprint_bars`, `footprint_cells`).

## Settings: match Exocharts 1:1 (TODO)

`src/config.ts` holds PLACEHOLDER footprint params (tick size, timeframe, imbalance
ratio, value-area %). The real values live in the user's Exocharts DB
(`C:\Exocharts\dao\exo_one.mv.db`, H2 MVStore) which is locked while Exocharts runs.
To capture them 1:1: close Exocharts briefly and read the DB, or enter them by hand.

## Roadmap

- [x] Bybit backfill ingester + footprint/CVD aggregator + DuckDB warehouse
- [ ] Pull real Exocharts settings into `config.ts` (1:1)
- [ ] Open Interest: v5 REST history + live `tickers` OI
- [ ] Live WS tail (continuous append)
- [ ] Diagonal / stacked imbalance detection at the configured ratio
- [ ] WS/REST API
- [ ] React mobile footprint + tape + OI + CVD UI
