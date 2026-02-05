//! mme-strategy — quoting models.
//!
//! One model per instrument, one decision per tick. The model never sends:
//! it proposes, risk disposes.

pub mod avellaneda;

use mme_core::{Price, Side};

/// A proposed two-sided quote, in engine fixed-point.
#[derive(Debug, Clone, Copy)]
pub struct QuoteProposal {
    pub instrument: u16,
    pub bid_price: Price,
    pub ask_price: Price,
    pub bid_qty: i64,
    pub ask_qty: i64,
    /// why we quoted — logged on the binlog's annotation stream
    pub reason: QuoteReason,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum QuoteReason {
    Normal,
    SkewOnly,       // one side pulled, skew adjusted the other
    VolSpike,       // widened, size cut
    SoftCapClamp,   // position approaching cap
    FeedStale,      // holding last quote frozen
}

/// Model output contract. v2's async tree of strategies is gone: one struct,
/// one call, allocation-free.
pub trait QuotingModel: Send {
    fn on_tick(&mut self, mid: Price, ts_ns: i64);
    fn on_fill(&mut self, side: Side, qty: i64, price: Price);
    fn on_position(&mut self, position_qty: i64);
    fn propose(&self) -> Option<QuoteProposal>;
    fn feed_is_live(&self) -> bool;
}
