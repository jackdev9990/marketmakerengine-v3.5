//! Venue router. v3 trades one venue per process; the router exists because
//! the desk wants failover routing (A primary, B shadow) without a second
//! process. Shadow routing is feature-flagged OFF until the reconcile path
//! is proven on both legs.

use crate::Algo;
use mme_core::Order;
use tracing::info;

pub struct Route {
    pub venue: String,
    pub algo: Algo,
}

pub struct Router {
    pub primary: String,
    pub shadow: Option<String>,
    /// when true, mirror child orders to `shadow` at reduced size
    pub shadow_fraction: f64,
}

impl Router {
    pub fn new(primary: &str) -> Self {
        Router { primary: primary.to_string(), shadow: None, shadow_fraction: 0.0 }
    }

    pub fn route(&self, parent: &Order) -> Route {
        Route { venue: self.primary.clone(), algo: Algo::Passive }
    }

    pub fn enable_shadow(&mut self, venue: &str, fraction: f64) {
        assert!(
            (0.0..=0.25).contains(&fraction),
            "shadow fraction above 25 % is not allowed — reconcile path is unproven"
        );
        info!(venue, fraction, "shadow routing enabled");
        self.shadow = Some(venue.to_string());
        self.shadow_fraction = fraction;
    }
}
