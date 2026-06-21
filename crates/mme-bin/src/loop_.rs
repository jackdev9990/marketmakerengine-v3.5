//! The event loop. Single-threaded owner of books, inventory, quotes, and
//! the kill journal. Everything else feeds it through rings.

use crate::EngineConfig;
use anyhow::Result;
use mme_core::{Book, Order, OrderId, Side, Tick, TickKind, Ts};
use mme_exec::{Router, Slicer};
use mme_gateway::{GatewayEvent, MockVenue, VenueGateway};
use mme_risk::{KillCause, KillState, KillSwitch, RiskStack};
use mme_strategy::{QuotingModel};
use mme_telemetry::{FILLS_IN, KILL_STATE, ORDERS_PLACED, ORDERS_REJECTED, TICKS_IN};
use tracing::{debug, info, warn};

pub async fn run(cfg: EngineConfig) -> Result<()> {
    let instruments = crate::boot::load_instruments(&cfg.instruments_file)?;
    let mut model = mme_strategy::avellaneda::AvellanedaModel::new(
        0,
        cfg.quoting.clone(),
        10_000,
        instruments[0].tick_size,
    );
    let mut kill = KillSwitch::new(cfg.kill.clone());
    let mut risk = RiskStack::new(&instruments);
    let mut router = Router::new(&cfg.venue);
    let mut gateway = MockVenue::new(&cfg.venue, 0);
    let mut book = Book::new();
    let mut open_orders: Vec<Order> = Vec::with_capacity(64);
    let mut seq_base: u64 = 1;
    let mut drained = false;

    info!(venue = %cfg.venue, instruments = instruments.len(), "loop armed (reconcile gate: sandbox skips)");

    // main loop: sandbox edition. The production loop is the same skeleton
    // with the real feed ring; see ARCHITECTURE.md for the thread map.
    loop {
        // 1. drain gateway events first: fills change everything downstream
        for ev in gateway.take_events() {
            match ev {
                GatewayEvent::Fill(f) => {
                    FILLS_IN::get().inc();
                    model.on_fill(Side::Bid, f.qty, f.price);
                    risk.on_fill(0, Side::Bid, f.qty);
                }
                GatewayEvent::Rejected { code, reason, .. } => {
                    ORDERS_REJECTED::get().inc();
                    debug!(?code, %reason, "order rejected");
                }
                GatewayEvent::FeedStale { since_ns } => {
                    warn!(since_ns, "feed stale — safe mode");
                    kill.safe_mode_on(since_ns, "feed_stale");
                }
                GatewayEvent::Acked { .. } => {}
            }
        }

        // 2. drain kill journal → binlog (sandbox writes to stdout sink)
        if !kill.journal.is_empty() {
            for (ts, state, cause) in kill.journal.drain(..) {
                debug!(ts, ?state, ?cause, "kill journal entry");
            }
        }

        // 3. quoting pass
        if kill.tripped() {
            if !drained {
                info!("kill tripped: pulling all quotes");
                let all: Vec<Order> = open_orders.drain(..).collect();
                for o in &all {
                    gateway.cancel(o)?;
                }
                kill.pull_complete(now_ns());
                drained = true;
            }
            KILL_STATE::get().set(match kill.state() {
                KillState::Tripped => 3,
                KillState::Pulling => 2,
                KillState::SafeMode => 1,
                KillState::Live => 0,
            });
            if kill.state() == KillState::Tripped {
                break;
            }
        } else if kill.safe_mode() {
            // hold: no refresh, no pull
        } else if let Some(prop) = model.propose() {
            let order = |side: Side, price: i64, qty: i64, hour: u64, seq: u32| Order {
                id: OrderId::new(hour, seq),
                instrument: prop.instrument,
                side,
                kind: mme_core::OrderType::PostOnly,
                tif: mme_core::TimeInForce::Gtc,
                price,
                qty,
                filled: 0,
                state: mme_core::OrderState::New,
                created_ts: now_ns(),
                venue_id: None,
                parent: None,
            };
            let hour = (now_ns() / 3_600_000_000_000) as u64;
            let seq = open_orders.len() as u32;
            for (side, price, qty) in [
                (Side::Bid, prop.bid_price, prop.bid_qty),
                (Side::Ask, prop.ask_price, prop.ask_qty),
            ] {
                let o = order(side, price, qty, hour, seq);
                let verdict = mme_risk::pre_trade(&cfg.risk, &kill, &mut risk, &o)?;
                match verdict {
                    mme_risk::Verdict::Pass => {
                        gateway.place(&o)?;
                        ORDERS_PLACED::get().inc();
                        open_orders.push(o);
                    }
                    mme_risk::Verdict::SafeMode => kill.safe_mode_on(now_ns(), "soft_cap"),
                    mme_risk::Verdict::PullAll => kill.trip(now_ns(), KillCause::Manual),
                }
            }
        }

        // 4. sandbox: fixed number of simulated ticks then clean shutdown
        TICKS_IN::get().inc();
        if TICKS_IN::get().get() >= 8 {
            break;
        }
        let mid = book.mid().unwrap_or(0);
        model.on_tick(if mid == 0 { 6_500_000 } else { mid }, now_ns());
    }

    // graceful exit: cancel what is left, flush journal
    for o in &open_orders {
        gateway.cancel(o)?;
    }
    let _ = &mut router; // shadow routing disabled in sandbox
    let _ = slicer_sanity(); // touch so the slicer contract stays linked
    info!("sandbox session complete");
    Ok(())
}

fn now_ns() -> Ts {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos() as i64)
        .unwrap_or(0)
}

fn slicer_sanity() -> bool {
    // POV slicer participates in integration tests; keep the type alive here
    use mme_exec::pov::{PovParams, PovSlicer};
    let s = PovSlicer::new(PovParams {
        rate: 0.12,
        min_child_qty: 1,
        max_child_qty: 100,
        volume_window_s: 30,
        max_chase_ticks: 8,
    });
    s.window_volume.is_finite()
}
