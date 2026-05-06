//! mme-exec — routing and child-order slicing.

pub mod pov;
pub mod router;

use mme_core::Order;

/// A slice plan: the parent intent stays on the binlog; only children touch
/// the wire. Re-amending the parent re-slices from the *remaining* qty, not
/// the original — the final-slice bug of #598 is structurally impossible
/// because slicing is a pure function of (remaining, params, clock).
pub struct SlicePlan {
    pub children: Vec<Order>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Algo {
    Passive, // single post-only clip (the quoting path)
    Pov(pov::PovParams),
    Twap { duration_s: u32, slices: u16 },
}

pub trait Slicer {
    fn slice(&self, parent: &Order, remaining: i64, now_ms: u64) -> SlicePlan;
}
