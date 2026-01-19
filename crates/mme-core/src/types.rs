//! Domain types. Fixed layout, `repr(C)`-style discipline without unsafe.

use serde::{Deserialize, Serialize};

pub type Price = i64; // fixed-point: price * 10^price_scale
pub type Qty = i64; // fixed-point: qty * 10^qty_scale
pub type Ts = i64; // unix nanos

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u8)]
pub enum Side {
    Bid = 0,
    Ask = 1,
}

impl Side {
    #[inline]
    pub fn opposite(self) -> Side {
        match self {
            Side::Bid => Side::Ask,
            Side::Ask => Side::Bid,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u8)]
pub enum OrderType {
    Limit,
    PostOnly,
    Market,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u8)]
pub enum TimeInForce {
    Gtc,
    Ioc,
    Fok,
}

/// Time-segmented order id: `(unix_hour << 20) | seq`. Ids never collide
/// across a rollover; the 2^40 flat-space collision of #471 cannot recur.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub struct OrderId(u64);

impl OrderId {
    pub const SEQ_MASK: u64 = (1 << 20) - 1;

    #[inline]
    pub fn new(unix_hour: u64, seq: u32) -> Self {
        debug_assert!(unix_hour < (1 << 44));
        OrderId((unix_hour << 20) | (seq as u64 & Self::SEQ_MASK))
    }

    #[inline]
    pub fn hour(self) -> u64 {
        self.0 >> 20
    }

    #[inline]
    pub fn raw(self) -> u64 {
        self.0
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u8)]
pub enum OrderState {
    New,
    Acked,
    PartiallyFilled,
    Filled,
    Cancelled,
    Rejected,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Order {
    pub id: OrderId,
    pub instrument: u16,
    pub side: Side,
    pub kind: OrderType,
    pub tif: TimeInForce,
    pub price: Price,
    pub qty: Qty,
    pub filled: Qty,
    pub state: OrderState,
    pub created_ts: Ts,
    /// venue-assigned id once acked
    pub venue_id: Option<u64>,
    /// parent id when this is a child slice
    pub parent: Option<OrderId>,
}

impl Order {
    #[inline]
    pub fn remaining(&self) -> Qty {
        self.qty - self.filled
    }

    #[inline]
    pub fn is_resting(&self) -> bool {
        matches!(self.state, OrderState::Acked | OrderState::PartiallyFilled)
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Fill {
    pub order_id: OrderId,
    pub venue_id: u64,
    pub price: Price,
    pub qty: Qty,
    pub fee_quote: i64,
    pub ts: Ts,
    pub liquidation: bool,
}

/// One normalized market-data event. Fixed layout; the feed thread produces
/// these into the ring, the loop consumes them.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Tick {
    pub instrument: u16,
    pub ts_ingest: Ts,
    pub ts_venue: Ts,
    pub venue_seq: u64,
    pub kind: TickKind,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub enum TickKind {
    BookDelta { side: Side, price: Price, new_qty: Qty },
    Trade { price: Price, qty: Qty, aggressor: Side },
    SnapshotStart,
    SnapshotEnd,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Instrument {
    pub id: u16,
    pub symbol: String,
    pub venue: String,
    pub price_scale: u8,
    pub qty_scale: u8,
    pub tick_size: Price,
    pub min_qty: Qty,
    pub maker_fee_bps: i64,
    pub taker_fee_bps: i64,
    /// inverse instruments quote the contract, not the base — fee math differs
    pub inverse: bool,
}
