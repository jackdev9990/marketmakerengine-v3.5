/**
 * A symbol on disk.
 *
 * Every venue here spells its instruments in characters a filesystem is happy with - BTCUSD,
 * BTC-USD, BTCUSD_PERP - so the warehouse and the journal have always put the symbol straight into
 * the path and nobody had to think about it.
 *
 * Hyperliquid's HIP-3 markets broke that. A builder dex namespaces its tickers with a COLON -
 * `xyz:TSLA`, `para:NVDA`, `io:SNDK` - because two dexes can both list Tesla and the prefix is what
 * tells them apart. Dropping the prefix is not an option: it is the difference between two books.
 *
 * A colon is a legal byte in an ext4 filename, so production would have carried on quietly. It is
 * NOT legal on Windows, where the whole tree is developed and where every verify gate runs, and
 * `C:\...\data\bars\hyperliquid\xyz:TSLA` fails at the mkdir with EINVAL. A feature that works in
 * production and cannot be tested is worse than one that works nowhere.
 *
 * So the path spelling and the venue spelling are separated, at the two functions that build a
 * path and the handful of scans that read one back. `~` is the stand-in: legal everywhere, absent
 * from every venue symbol in the catalogue (checked across all 7,428 listings), and visibly not a
 * letter, so `xyz~TSLA` in a directory listing reads as an encoding rather than as a ticker.
 */

/** Venue symbol -> the directory name that holds it. */
export function fsSymbol(symbol: string): string {
  return symbol.replace(/:/g, '~');
}

/** Directory name -> the venue symbol it stands for. */
export function symbolFromPath(name: string): string {
  return name.replace(/~/g, ':');
}
