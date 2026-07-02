//! mme-gateway — venue traits, feed transport, order entry.
//!
//! A gateway owns exactly two things: the order-entry channel and the feed
//! connection. It never computes; it marshals. Business rules live upstream
//! (risk), models live upstream (strategy).

pub mod feed;
pub mod mock;

use mme_core::{Fill, Order, Result};
use tokio::sync::mpsc;

/// What the engine needs from a venue. Implementations: `mock::MockVenue`
/// (deterministic, replayable) and the per-venue adapters built on
/// `feed::WsFeed` (each behind a feature flag; not open-sourced here).
pub trait VenueGateway: Send {
    fn name(&self) -> &str;

    /// Send an order. Returns the engine-side id context; acks arrive on the
    /// event channel. Must not block the loop — call from the order ring task.
    fn place(&mut self, order: &Order) -> Result<()>;

    fn cancel(&mut self, order: &Order) -> Result<()>;

    /// Amend (cancel+replace where the venue lacks native amend).
    fn amend(&mut self, order: &Order, new_price: i64) -> Result<()> {
        let mut o = order.clone();
        o.price = new_price;
        self.cancel(order)?;
        self.place(&o)
    }

    /// Snapshot of open orders + positions for boot reconciliation.
    fn reconcile(&mut self) -> Result<Vec<(u64, i64)>>;

    /// Downstream events: acks, fills, rejects.
    fn take_events(&mut self) -> Vec<GatewayEvent>;
}

#[derive(Debug, Clone)]
pub enum GatewayEvent {
    Acked { venue_id: u64, engine_hour: u64, engine_seq: u32 },
    Fill(Fill),
    Rejected { venue_id: Option<u64>, code: RejectCode, reason: String },
    FeedStale { since_ns: i64 },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RejectCode {
    RiskVenue,      // venue-side margin/rate limit
    PostOnlyWouldCross,
    UnknownOrder,
    Duplicated,
    Other,
}

/// Order entry uses a bounded channel; when full, the loop must back off —
/// dropping orders is never acceptable, so the ring applies backpressure.
pub type OrderTx = mpsc::Sender<Order>;
pub type OrderRx = mpsc::Receiver<Order>;
