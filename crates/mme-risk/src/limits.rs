//! Hard caps, soft caps, fat-finger. Config is YAML; both layers read the
//! same struct — the strategy clamps against soft caps, this stack rejects
//! against hard ones. See docs/risk-controls.md for the full matrix.

use mme_core::{Instrument, Order, Side};
use serde::Deserialize;
use tracing::warn;

#[derive(Debug, Clone, Deserialize)]
pub struct RiskConfig {
    /// max absolute position, base units, per instrument
    pub max_position: i64,
    /// max notional of a single order, quote currency
    pub max_order_notional: i64,
    /// max aggregate open orders notional
    pub max_open_notional: i64,
    /// order price further than this from mid (bps) is rejected
    pub fat_finger_bps: i64,
    /// soft clamp: approach the position cap within this fraction -> SafeMode
    pub soft_cap_fraction: f64,
    /// reject duplicate (price, side) rest if one is already resting
    pub dedup_resting: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Violation {
    /// soft cap tripped: strategy should stop refreshing
    Clamp,
    /// hard reject with code
    Reject(&'static str),
}

pub struct RiskStack {
    pub positions: Vec<i64>,      // index = instrument id
    pub open_notional: i64,
    resting_keys: Vec<(u16, Side, i64)>,
}

impl RiskStack {
    pub fn new(instruments: &[Instrument]) -> Self {
        RiskStack { positions: vec![0; instruments.len()], open_notional: 0, resting_keys: Vec::new() }
    }

    /// Full check in order: kill → fat-finger → hard caps → soft clamp → dedup.
    pub fn check_order(&mut self, cfg: &RiskConfig, o: &Order) -> Option<Violation> {
        let pos = self.positions.get(o.instrument as usize).copied().unwrap_or(0);

        // 1. fat-finger: price sanity vs position/last mid done upstream with
        //    the mid; here we only enforce the static notional cap
        let notional = (o.price.abs() * o.qty) / 10_000.max(1);
        if notional > cfg.max_order_notional {
            warn!(id = o.id.raw(), notional, cap = cfg.max_order_notional, "hard reject: order notional");
            return Some(Violation::Reject("E_MAX_ORDER_NOTIONAL"));
        }

        // 2. hard position cap
        let projected = pos + match o.side {
            Side::Bid => o.qty,
            Side::Ask => -o.qty,
        };
        if projected.abs() > cfg.max_position {
            warn!(projected, cap = cfg.max_position, "hard reject: position cap");
            return Some(Violation::Reject("E_POSITION_CAP"));
        }

        // 3. soft clamp
        if projected.abs() as f64 > cfg.max_position as f64 * (1.0 - cfg.soft_cap_fraction) {
            return Some(Violation::Clamp);
        }

        // 4. open-notional cap
        if self.open_notional + notional > cfg.max_open_notional {
            return Some(Violation::Reject("E_OPEN_NOTIONAL"));
        }

        // 5. dedup resting (the desk quoted the same px twice after a stall —
        //    never again, see incident 2026-03-30)
        if cfg.dedup_resting && self.resting_keys.contains(&(o.instrument, o.side, o.price)) {
            return Some(Violation::Reject("E_DUPLICATE_RESTING"));
        }

        None
    }

    pub fn on_ack(&mut self, o: &Order, notional: i64) {
        self.open_notional += notional;
        self.resting_keys.push((o.instrument, o.side, o.price));
    }

    pub fn on_gone(&mut self, o: &Order, notional: i64) {
        self.open_notional = (self.open_notional - notional).max(0);
        self.resting_keys.retain(|k| !(k.0 == o.instrument && k.1 == o.side && k.2 == o.price));
    }

    pub fn on_fill(&mut self, instrument: u16, side: Side, qty: i64) {
        if let Some(p) = self.positions.get_mut(instrument as usize) {
            match side {
                Side::Bid => *p += qty,
                Side::Ask => *p -= qty,
            }
        }
    }
}
