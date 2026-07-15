//! Feed transport: websocket reader with seq-gap detection and the
//! reconnect policy that respects venue maintenance windows (#540).

use std::time::Duration;
use tokio_tungstenite::tungstenite::Message;
use tracing::{info, warn};

#[derive(Debug, Clone)]
pub struct FeedPolicy {
    /// base reconnect delay, doubles up to max
    pub backoff_base: Duration,
    pub backoff_max: Duration,
    /// hard stall threshold: no frame for this long -> FeedStale event
    pub stale_after: Duration,
    /// during this UTC window, reconnects wait for the window to end
    pub maintenance_utc: Option<(u8, u8)>, // (start_hour, end_hour)
    pub max_rate_per_min: u32,
}

impl Default for FeedPolicy {
    fn default() -> Self {
        FeedPolicy {
            backoff_base: Duration::from_millis(250),
            backoff_max: Duration::from_secs(30),
            stale_after: Duration::from_secs(4),
            maintenance_utc: None,
            max_rate_per_min: 12,
        }
    }
}

pub struct ReconnectGuard {
    policy: FeedPolicy,
    attempt: u32,
    recent: Vec<std::time::Instant>,
}

impl ReconnectGuard {
    pub fn new(policy: FeedPolicy) -> Self {
        ReconnectGuard { policy, attempt: 0, recent: Vec::with_capacity(16) }
    }

    /// Next wait before a reconnect. `None` = inside a maintenance window,
    /// sleep until it ends (checked every 15 s, not a busy loop).
    pub async fn wait(&mut self, now_utc_hour: u8) -> Duration {
        self.attempt += 1;
        let delay = self
            .policy
            .backoff_base
            .saturating_mul(2u32.saturating_pow(self.attempt.saturating_sub(1) % 6))
            .min(self.policy.backoff_max);

        if let Some((start, end)) = self.policy.maintenance_utc {
            // ring-compare hour window
            let in_window = if start <= end {
                now_utc_hour >= start && now_utc_hour < end
            } else {
                now_utc_hour >= start || now_utc_hour < end
            };
            if in_window {
                warn!(hour = now_utc_hour, "feed reconnect inside venue maintenance window — holding");
                return Duration::from_secs(15);
            }
        }

        // rate cap: if we already reconnected max_rate_per_min in the last
        // minute, wait for the oldest to age out
        let now = std::time::Instant::now();
        self.recent.retain(|t| now.duration_since(*t) < Duration::from_secs(60));
        if self.recent.len() >= self.policy.max_rate_per_min as usize {
            let oldest = self.recent[0];
            let wait = Duration::from_secs(60) - now.duration_since(oldest);
            warn!(?wait, "reconnect rate cap hit — waiting");
            return wait;
        }
        self.recent.push(now);
        info!(attempt = self.attempt, ?delay, "feed reconnect scheduled");
        delay
    }

    pub fn reset(&mut self) {
        self.attempt = 0;
    }
}

/// Frames we accept from any venue after normalization.
pub enum Frame {
    BookDelta { side: u8, price: i64, qty: i64, seq: u64, venue_ts_ns: i64 },
    Trade { price: i64, qty: i64, aggressor_buy: bool, seq: u64, venue_ts_ns: i64 },
    Snapshot { levels: Vec<(u8, i64, i64)>, seq: u64 },
}

/// Detects missing seqs. Venues with independent per-stream seqs need one
/// guard per stream — the normalizer owns that mapping.
pub struct SeqGuard {
    next: u64,
    resyncs: u64,
}

impl SeqGuard {
    pub fn new(start: u64) -> Self {
        SeqGuard { next: start, resyncs: 0 }
    }

    /// `true` = accept and advance; `false` = gap, caller must resnapshot.
    pub fn accept(&mut self, seq: u64) -> bool {
        if seq < self.next {
            return true; // old/dup frame: drop silently (feed replays on sub)
        }
        if seq > self.next {
            self.resyncs += 1;
            warn!(expected = self.next, got = seq, resyncs = self.resyncs, "feed seq gap — resnapshot required");
            self.next = seq + 1;
            return false;
        }
        self.next = seq + 1;
        true
    }

    pub fn resyncs(&self) -> u64 {
        self.resyncs
    }
}

/// Decode a normalized text frame. Kept `pub(crate)` until the venue adapters
/// ship in this crate; the mock venue feeds `Frame`s directly.
pub fn decode_frame(_raw: &Message) -> Option<Frame> {
    None // venue adapters are feature-gated; see docs/runbook.md "feeds"
}
