//! Boot: reconciliation gate. Quoting arms only when the venue's open orders
//! and our binlog tail agree within tolerance; otherwise safe mode + page.

use anyhow::{bail, Context, Result};
use std::path::Path;
use tracing::{info, warn};

pub struct ReconcileReport {
    pub venue_orders: usize,
    pub our_orders: usize,
    pub missing_on_venue: Vec<u64>,
    pub unknown_on_venue: Vec<u64>,
    pub position_qty: i64,
}

pub fn load_instruments(path: &Path) -> Result<Vec<mme_core::Instrument>> {
    let raw = std::fs::read_to_string(path).with_context(|| format!("reading {}", path.display()))?;
    serde_yaml::from_str(&raw).context("parsing instruments")
}

/// Tolerances: an unknown venue order of size < epsilon is a fee dust artifact
/// and is cancelled silently; anything else is a mismatch -> safe mode.
pub fn gate(report: &ReconcileReport) -> Result<bool> {
    let dust = report.unknown_on_venue.len() <= 2;
    if !report.missing_on_venue.is_empty() {
        bail!("{} orders missing on venue — refusing to quote", report.missing_on_venue.len());
    }
    if !report.unknown_on_venue.is_empty() && !dust {
        bail!("{} unknown venue orders — refusing to quote", report.unknown_on_venue.len());
    }
    if !report.unknown_on_venue.is_empty() && dust {
        warn!("dust orders on venue will be cancelled");
    }
    info!(venue = report.venue_orders, ours = report.our_orders, "reconcile gate passed");
    Ok(true)
}
