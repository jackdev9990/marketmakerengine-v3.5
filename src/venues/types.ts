import type { Trade } from '../types.js';

/** What a venue can be asked for. Backfill and live are deliberately separate capabilities:
 *  Coinbase publishes no bulk archive, so it implements `live` only. */
export interface Venue {
  readonly id: string;

  /** Contract families this venue exposes, e.g. 'inverse' | 'linear' | 'spot'. */
  readonly markets: readonly string[];

  /**
   * Stream one UTC day of trades, calling `onTrade` per record.
   * Resolves to the number of trades read, or `null` if that day is not published.
   * Implementations MUST stream: single days can exceed 400 MB compressed.
   */
  streamDay?(symbol: string, date: string, onTrade: (t: Trade) => void): Promise<number | null>;

  /** Earliest date with published bulk data, ISO `YYYY-MM-DD`. */
  readonly archiveStart?: string;

  /**
   * Is `streamDay` reading a PUBLISHED FILE, or walking the venue's API a page at a time?
   *
   * Every venue here but one hands over a day as a single gzip download - a couple of minutes,
   * one request, and nothing the venue would mind. Coinbase publishes nothing, so its day is
   * 1,330 sequential REST calls and about eight minutes. That is a fine price for a backfill
   * somebody chose to start. It is NOT a fine price for a panel opening: one click on Big Trades
   * over a cold Coinbase day would put the server into a twenty-minute request storm against the
   * venue, and a person clicking through a week would start seven of them.
   *
   * So a caller that is serving a request rather than running a backfill checks this and reaches
   * for what is already on disk instead. Absent means published, which is what every venue that
   * has not thought about it should get.
   */
  readonly bulkArchive?: boolean;
}

/** ISO date helpers - everything in this project is UTC, no exceptions. */
export const utcDate = (d: Date): string => d.toISOString().slice(0, 10);

export function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  const d = new Date(`${start}T00:00:00Z`);
  const stop = new Date(`${end}T00:00:00Z`);
  while (d <= stop) {
    out.push(utcDate(d));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
