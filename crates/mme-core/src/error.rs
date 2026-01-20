//! Error type for the core crate. The loop treats `BookFull` as a warn +
//! level-drop; everything else propagates and trips the kill switch on unwind.

use crate::types::Price;
use thiserror::Error;

pub type Result<T> = std::result::Result<T, CoreError>;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("book deeper than MAX_LEVELS at price {0}")]
    BookFull(Price),
    #[error("seq gap: expected {expected}, got {got}")]
    SeqGap { expected: u64, got: u64 },
    #[error("instrument {0} unknown")]
    UnknownInstrument(u16),
    #[error("fixed-point overflow converting {0}")]
    Overflow(String),
}
