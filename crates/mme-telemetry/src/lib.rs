//! mme-telemetry — metrics, tracing, realtime PnL.
//!
//! The counters live behind lazy statics; the loop updates them inline (an
//! atomic add is cheaper than a channel hop) and the scrape server runs on
//! the telemetry thread.

pub mod pnl;

use prometheus::{
    Encoder, Histogram, HistogramOpts, IntCounter, IntGauge, Opts, Registry, TextEncoder,
};
use std::sync::OnceLock;

static REG: OnceLock<Registry> = OnceLock::new();

pub fn registry() -> &'static Registry {
    REG.get_or_init(Registry::new)
}

macro_rules! counter {
    ($name:ident, $cname:expr, $help:expr) => {
        static $name: OnceLock<IntCounter> = OnceLock::new();
        impl $name {
            pub fn get() -> &'static IntCounter {
                $name.get_or_init(|| {
                    let c = IntCounter::with_opts(Opts::new($cname, $help)).unwrap();
                    registry().register(Box::new(c.clone())).unwrap();
                    c
                })
            }
        }
    };
}

macro_rules! gauge {
    ($name:ident, $gname:expr, $help:expr) => {
        static $name: OnceLock<IntGauge> = OnceLock::new();
        impl $name {
            pub fn get() -> &'static IntGauge {
                $name.get_or_init(|| {
                    let g = IntGauge::with_opts(Opts::new($gname, $help)).unwrap();
                    registry().register(Box::new(g.clone())).unwrap();
                    g
                })
            }
        }
    };
}

macro_rules! histogram {
    ($name:ident, $hname:expr, $help:expr, $buckets:expr) => {
        static $name: OnceLock<Histogram> = OnceLock::new();
        impl $name {
            pub fn get() -> &'static Histogram {
                $name.get_or_init(|| {
                    let h =
                        Histogram::with_opts(HistogramOpts::new($hname, $help).buckets($buckets))
                            .unwrap();
                    registry().register(Box::new(h.clone())).unwrap();
                    h
                })
            }
        }
    };
}

counter!(TICKS_IN, "mme_ticks_in_total", "ticks consumed by the loop");
counter!(ORDERS_PLACED, "mme_orders_placed_total", "orders sent to gateways");
counter!(ORDERS_REJECTED, "mme_orders_rejected_total", "orders rejected (risk or venue)");
counter!(FILLS_IN, "mme_fills_total", "fills received");
gauge!(KILL_STATE, "mme_kill_state", "0 live 1 safe 2 pulling 3 tripped");
histogram!(
    TICK_TO_QUOTE,
    "mme_tick_to_quote_seconds",
    "tick ingest to quote proposal",
    [1e-6, 2e-6, 5e-6, 1e-5, 2e-5, 5e-5, 1e-4]
);
histogram!(
    QUOTE_TO_WIRE,
    "mme_quote_to_wire_seconds",
    "quote proposal to order sent",
    [1e-6, 2e-6, 5e-6, 1e-5, 2e-5, 5e-5, 1e-4]
);

/// Render the exposition format. Called from the telemetry thread only.
pub fn render_metrics() -> String {
    let mut buf = Vec::with_capacity(16 * 1024);
    let enc = TextEncoder::new();
    enc.encode(&registry().gather(), &mut buf).expect("text encode");
    String::from_utf8(buf).expect("metrics utf8")
}

pub fn init_tracing(json: bool) {
    let filter = tracing_subscriber::EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info"));
    let fmt = tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(false);
    if json {
        fmt.json().init();
    } else {
        fmt.init();
    }
}
