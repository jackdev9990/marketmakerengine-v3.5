//! Avellaneda–Stoikov quoting with EWMA volatility and inventory skew v2.
//!
//! r(s,t)  = s − γ·σ²·(T−t)/(2·(1−γ)) · inv_norm     (reserve price)
//! δ_bid   = r − half_spread,  δ_ask = r + half_spread
//! half_spread = γ·σ²·(T−t)/2 + (2/γ)·ln(1 + γ/κ)
//!
//! We drop the explicit T (session horizon) in favor of a tuned `decay`
//! term — the desk found the horizon parameter did nothing but fight the
//! skew model. Comment kept because every quant asks.

use crate::{QuoteProposal, QuoteReason, QuotingModel};
use mme_core::{Price, Side};

#[derive(Debug, Clone, serde::Deserialize)]
pub struct AsParams {
    /// risk aversion — inventory penalty per unit of squared position
    pub gamma: f64,
    /// fill intensity decay (execution liquidity)
    pub kappa: f64,
    /// EWMA halflife for sigma, seconds
    pub sigma_halflife_s: f64,
    /// skew v2: decay of realized-notional memory, seconds (#587)
    pub skew_halflife_s: f64,
    /// skew strength, in tick sizes per unit position
    pub skew_ticks_per_unit: f64,
    /// hard floor/ceiling on the quoted spread, in ticks
    pub spread_floor_ticks: i64,
    pub spread_ceiling_ticks: i64,
    /// size per side, base units
    pub clip_qty: i64,
    /// widen + shrink thresholds for the vol-spike state
    pub vol_spike_sigma_mult: f64,
    pub sigma_floor: f64,
    pub sigma_cap: f64,
}

pub struct AvellanedaModel {
    pub instrument: u16,
    pub p: AsParams,
    pub price_scale: i64,
    pub tick: Price,

    mid: f64,
    sigma_ewma: f64,
    sigma_halflife_inv: f64,
    skew_halflife_inv: f64,
    position: f64,
    realized_notional: f64,
    last_ts: i64,
    feed_live: bool,
    last: Option<QuoteProposal>,
}

impl AvellanedaModel {
    pub fn new(instrument: u16, p: AsParams, price_scale: i64, tick: Price) -> Self {
        let ln2 = std::f64::consts::LN_2;
        AvellanedaModel {
            instrument,
            p,
            price_scale,
            tick,
            mid: 0.0,
            sigma_ewma: p.sigma_floor,
            sigma_halflife_inv: ln2 / p.sigma_halflife_s.max(0.001),
            skew_halflife_inv: ln2 / p.skew_halflife_s.max(0.001),
            position: 0.0,
            realized_notional: 0.0,
            last_ts: 0,
            feed_live: false,
            last: None,
        }
    }

    /// Optimal half-spread in ticks (A–S, horizon-free form).
    fn half_spread_ticks(&self) -> f64 {
        let g = self.p.gamma.max(1e-9);
        let k = self.p.kappa.max(1e-9);
        let sig2 = self.sigma_ewma * self.sigma_ewma;
        (g * sig2 * 0.5 + (2.0 / g) * (1.0 + g / k).ln())
            .max(self.p.spread_floor_ticks as f64)
            .min(self.p.spread_ceiling_ticks as f64)
    }

    /// Inventory skew in ticks: positive position → lean the reserve down
    /// (quote cheaper on the bid side is wrong way round; we *raise* the
    /// reserve to shed long inventory by making asks aggressive).
    fn skew_ticks(&self) -> f64 {
        let unit = self.p.skew_ticks_per_unit * self.position;
        // decay memory of realized notional so the skew relaxes after flow
        let decay = (-self.realized_notional * self.skew_halflife_inv).exp();
        unit * decay
    }

    fn vol_spike(&self) -> bool {
        self.sigma_ewma > self.p.sigma_floor * self.p.vol_spike_sigma_mult
    }
}

impl QuotingModel for AvellanedaModel {
    fn on_tick(&mut self, mid: Price, ts_ns: i64) {
        if self.last_ts != 0 {
            let dt = (ts_ns - self.last_ts) as f64 / 1e9;
            if dt > 0.0 {
                // EWMA on squared mid returns; mid is fixed-point, scale once
                let ret = (mid as f64 / self.price_scale as f64
                    - self.mid / self.price_scale as f64)
                    / (self.mid / self.price_scale as f64).max(1e-12);
                self.sigma_ewma = (self.sigma_ewma.powi(2)
                    * (-(dt * self.sigma_halflife_inv)).exp()
                    + ret * ret * (1.0 - (-(dt * self.sigma_halflife_inv)).exp()))
                .sqrt();
                self.sigma_ewma = self.sigma_ewma.clamp(self.p.sigma_floor, self.p.sigma_cap);
                self.realized_notional *= (-(dt * self.skew_halflife_inv)).exp();
            }
        }
        self.mid = mid as f64;
        self.last_ts = ts_ns;
        self.feed_live = true;
    }

    fn on_fill(&mut self, side: Side, qty: i64, price: Price) {
        let signed = match side {
            Side::Bid => qty as f64,
            Side::Ask => -(qty as f64),
        };
        self.position += signed;
        self.realized_notional += qty as f64 * (price as f64 / self.price_scale as f64);
    }

    fn on_position(&mut self, position_qty: i64) {
        self.position = position_qty as f64;
    }

    fn propose(&self) -> Option<QuoteProposal> {
        if !self.feed_live || self.mid <= 0.0 {
            return None;
        }
        let hs = self.half_spread_ticks();
        let skew = self.skew_ticks();
        let reserve = self.mid / self.price_scale as f64 + skew * self.tick as f64 / self.price_scale as f64;

        let bid = ((reserve - hs * self.tick as f64 / self.price_scale as f64)
            * self.price_scale as f64) as Price;
        let ask = ((reserve + hs * self.tick as f64 / self.price_scale as f64)
            * self.price_scale as f64) as Price;

        // vol spike: widen is already in the spread model; here we cut size
        let qty = if self.vol_spike() {
            self.p.clip_qty / 2
        } else {
            self.p.clip_qty
        };

        let reason = if self.vol_spike() {
            QuoteReason::VolSpike
        } else if self.position.abs() > f64::EPSILON {
            QuoteReason::SkewOnly
        } else {
            QuoteReason::Normal
        };

        Some(QuoteProposal {
            instrument: self.instrument,
            bid_price: bid,
            ask_price: ask,
            bid_qty: qty,
            ask_qty: qty,
            reason,
        })
    }

    fn feed_is_live(&self) -> bool {
        self.feed_live
    }
}
