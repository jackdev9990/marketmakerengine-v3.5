//! mme-core — domain types and order book primitives.
//!
//! Everything in here is layout-stable: the event loop journals and replays
//! these types byte-for-byte, so any field change is a binlog version bump.
#![forbid(unsafe_code)]

pub mod book;
pub mod error;
pub mod types;

pub use book::{Book, Level};
pub use error::{CoreError, Result};
pub use types::{Fill, Instrument, Order, OrderId, OrderState, OrderType, Side, Tick, TimeInForce};

/// Binlog schema this crate is compatible with. Bump on any types.rs change.
pub const BINLOG_VERSION: u32 = 4;
