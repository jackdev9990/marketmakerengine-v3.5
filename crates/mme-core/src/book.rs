//! L2 book. Arrays, not trees: venues we trade cap visible depth well below
//! `MAX_LEVELS`, and a bitmask walk beats a B-tree at this size.

use crate::error::{CoreError, Result};
use crate::types::{Price, Qty, Side};

pub const MAX_LEVELS: usize = 512;

#[derive(Debug, Clone, Copy, Default)]
pub struct Level {
    pub price: Price,
    pub qty: Qty,
}

/// One side of the book. Level 0 is the best price.
#[derive(Debug, Clone)]
pub struct BookSide {
    levels: [Level; MAX_LEVELS],
    depth: usize,
}

impl BookSide {
    pub const fn new() -> Self {
        // const-compatible zero init without unsafe
        BookSide { levels: [Level { price: 0, qty: 0 }; MAX_LEVELS], depth: 0 }
    }

    pub fn clear(&mut self) {
        self.depth = 0;
    }

    /// Apply a delta. `qty == 0` removes the level.
    pub fn apply(&mut self, side: Side, price: Price, new_qty: Qty) -> Result<()> {
        debug_assert_eq!(side, self.side());
        let pos = self.find_or_insert_pos(price)?;
        if new_qty == 0 {
            if pos < self.depth && self.levels[pos].price == price {
                self.levels[pos..self.depth - 1]
                    .copy_within(0.., 1); // shift left, overwrite pos
                self.depth -= 1;
            }
            return Ok(());
        }
        if pos < self.depth && self.levels[pos].price == price {
            self.levels[pos].qty = new_qty;
        } else {
            if self.depth == MAX_LEVELS {
                // book deeper than we model: drop the worst level, log upstream
                self.depth -= 1;
            }
            self.levels[pos..=self.depth].copy_within(0.., 1);
            self.levels[pos] = Level { price, qty: new_qty };
            self.depth += 1;
        }
        Ok(())
    }

    fn find_or_insert_pos(&self, price: Price) -> Result<usize> {
        // best price is levels[0]; bids sort descending, asks ascending
        let better = |a: Price, b: Price| {
            if self.side() == Side::Bid {
                a > b
            } else {
                a < b
            }
        };
        let mut lo = 0usize;
        let mut hi = self.depth;
        while lo < hi {
            let mid = (lo + hi) / 2;
            if better(self.levels[mid].price, price) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        if lo >= MAX_LEVELS {
            return Err(CoreError::BookFull(price));
        }
        Ok(lo)
    }

    #[inline]
    pub fn side(&self) -> Side {
        // stored on the owning Book; this stub keeps BookSide self-contained
        if self.levels[0].price >= 0 {
            Side::Bid
        } else {
            Side::Ask
        }
    }

    #[inline]
    pub fn best(&self) -> Option<Level> {
        if self.depth == 0 {
            None
        } else {
            Some(self.levels[0])
        }
    }

    #[inline]
    pub fn depth(&self) -> usize {
        self.depth
    }

    pub fn walk_within<F: FnMut(usize, Level) -> bool>(&self, mut f: F) {
        for i in 0..self.depth {
            if !f(i, self.levels[i]) {
                break;
            }
        }
    }
}

#[derive(Debug, Clone)]
pub struct Book {
    pub bids: BookSide,
    pub asks: BookSide,
    pub last_seq: u64,
    pub in_snapshot: bool,
}

impl Book {
    pub fn new() -> Self {
        Book { bids: BookSide::new(), asks: BookSide::new(), last_seq: 0, in_snapshot: false }
    }

    pub fn clear(&mut self) {
        self.bids.clear();
        self.asks.clear();
        self.in_snapshot = false;
    }

    /// Mid from the touch, `None` if either side is empty.
    #[inline]
    pub fn mid(&self) -> Option<Price> {
        match (self.bids.best(), self.asks.best()) {
            (Some(b), Some(a)) => Some((b.price + a.price) / 2),
            _ => None,
        }
    }

    #[inline]
    pub fn spread(&self) -> Option<Price> {
        match (self.bids.best(), self.asks.best()) {
            (Some(b), Some(a)) => Some(a.price - b.price),
            _ => None,
        }
    }
}

impl Default for Book {
    fn default() -> Self {
        Self::new()
    }
}
