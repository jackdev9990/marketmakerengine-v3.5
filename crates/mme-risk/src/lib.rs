//! mme-risk — pre-trade checks and the kill switch.
//!
//! Order of checks is load-bearing and MUST NOT change without a replay of
//! the golden session: cheap+deterministic first (fat-finger), stateful last
//! (exposure). Reordering changes which limit trips first on a bad day, and
//! the binlog annotation stream will disagree with the incident report.

pub mod kill;
pub mod limits;

use mme_core::{Order, Result};

pub use kill::{KillCause, KillSwitch};
pub use limits::{RiskConfig, RiskStack, Violation};

/// The verdict the loop acts on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    Pass,
    /// quote nothing new; resting orders stay
    SafeMode,
    /// pull everything now
    PullAll,
}

pub fn pre_trade(cfg: &RiskConfig, ks: &KillSwitch, stack: &mut RiskStack, o: &Order) -> Result<Verdict> {
    if ks.tripped() {
        return Ok(Verdict::PullAll);
    }
    if ks.safe_mode() {
        return Ok(Verdict::SafeMode);
    }
    stack.check_order(cfg, o).map(|v| match v {
        None => Verdict::Pass,
        Some(Violation::Clamp) => Verdict::SafeMode,
        Some(Violation::Reject(_)) => Verdict::Pass, // reject logged upstream
    })
}
