//! Kill switch. Persist-before-pull: the state transition is on the binlog
//! before the first cancel goes out, so a crash mid-pull replays as a
//! tripped switch, not a quoting engine. (v2 did it the other way once.)

use serde::{Deserialize, Serialize};
use std::time::Duration;
use tracing::{error, info};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum KillCause {
    Manual,
    Drawdown { usd: i64, window_s: i64 },
    FatFinger,
    FeedStale { since_ns: i64 },
    PanicHook,
    ReconcileMismatch,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum KillState {
    Live,
    SafeMode,  // no new quotes; resting stays
    Pulling,   // cancels in flight, terminal
    Tripped,   // flat, terminal until operator
}

#[derive(Debug, Clone, Deserialize)]
pub struct KillConfig {
    pub drawdown_usd: i64,
    pub drawdown_window_s: i64,
    pub feed_stale_ms: i64,
    pub cooldown: Option<Duration>,
}

pub struct KillSwitch {
    state: KillState,
    cause: Option<KillCause>,
    pub cfg: KillConfig,
    /// persisted transitions land here first; the loop's binlog drains it
    pub journal: Vec<(i64, KillState, Option<KillCause>)>,
}

impl KillSwitch {
    pub fn new(cfg: KillConfig) -> Self {
        KillSwitch { state: KillState::Live, cause: None, cfg, journal: Vec::new() }
    }

    #[inline]
    pub fn state(&self) -> KillState {
        self.state
    }

    #[inline]
    pub fn tripped(&self) -> bool {
        self.state == KillState::Tripped || self.state == KillState::Pulling
    }

    #[inline]
    pub fn safe_mode(&self) -> bool {
        self.state == KillState::SafeMode
    }

    pub fn safe_mode_on(&mut self, now_ns: i64, why: &str) {
        if self.state == KillState::Live {
            info!(why, "kill switch: entering safe mode");
            self.transition(now_ns, KillState::SafeMode, None);
        }
    }

    pub fn trip(&mut self, now_ns: i64, cause: KillCause) {
        if self.tripped() {
            return;
        }
        error!(?cause, "KILL SWITCH TRIPPED");
        self.transition(now_ns, KillState::Pulling, Some(cause));
    }

    /// The loop calls this after the last cancel-ack (or timeout).
    pub fn pull_complete(&mut self, now_ns: i64) {
        if self.state == KillState::Pulling {
            self.transition(now_ns, KillState::Tripped, self.cause);
        }
    }

    /// Operator action only. Not reachable from strategy code, by review rule.
    pub fn arm(&mut self, now_ns: i64, operator: &str) {
        info!(operator, "kill switch: re-armed by operator");
        self.state = KillState::Live;
        self.cause = None;
        self.transition(now_ns, KillState::Live, None);
    }

    fn transition(&mut self, now_ns: i64, state: KillState, cause: Option<KillCause>) {
        self.state = state;
        if cause.is_some() {
            self.cause = cause;
        }
        // journal BEFORE the loop acts on the new state
        self.journal.push((now_ns, state, self.cause));
    }
}
