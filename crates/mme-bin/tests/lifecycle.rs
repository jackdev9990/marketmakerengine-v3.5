//! Integration: order lifecycle through the real risk stack against the mock
//! venue. This is the CI "golden sandbox" run — if it fails, main does not
//! merge, full stop.

use mme_core::{Book, OrderId, OrderType, Side, TimeInForce};
use mme_gateway::mock::MockVenue;
use mme_gateway::VenueGateway;
use mme_risk::{KillConfig, KillSwitch, RiskConfig, RiskStack};
use std::time::Duration;

fn risk_cfg() -> RiskConfig {
    RiskConfig {
        max_position: 12_000,
        max_order_notional: 250_000,
        max_open_notional: 2_000_000,
        fat_finger_bps: 150,
        soft_cap_fraction: 0.15,
        dedup_resting: true,
    }
}

fn kill_cfg() -> KillConfig {
    KillConfig {
        drawdown_usd: 50_000,
        drawdown_window_s: 300,
        feed_stale_ms: 4_000,
        cooldown: Some(Duration::from_secs(60)),
    }
}

fn order(price: i64, qty: i64, side: Side, seq: u32) -> mme_core::Order {
    mme_core::Order {
        id: OrderId::new(29_000_000, seq),
        instrument: 0,
        side,
        kind: OrderType::PostOnly,
        tif: TimeInForce::Gtc,
        price,
        qty,
        filled: 0,
        state: mme_core::OrderState::New,
        created_ts: 0,
        venue_id: None,
        parent: None,
    }
}

#[test]
fn place_cancel_roundtrip_updates_open_state() {
    let mut g = MockVenue::new("mock", 0);
    let o = order(6_501_500, 1_000, Side::Bid, 1);
    g.place(&o).expect("place");
    assert_eq!(g.reconcile().expect("reconcile").len(), 1);
    g.cancel(&o).expect("cancel");
    assert_eq!(g.reconcile().expect("reconcile").len(), 0);
}

#[test]
fn risk_stack_rejects_over_cap_and_dedups_resting() {
    let mut stack = RiskStack::new(&[mme_core::Instrument {
        id: 0,
        symbol: "BTC-USDT-PERP".into(),
        venue: "mock".into(),
        price_scale: 4,
        qty_scale: 3,
        tick_size: 500,
        min_qty: 1,
        maker_fee_bps: 1,
        taker_fee_bps: 4,
        inverse: false,
    }]);
    let cfg = risk_cfg();

    // order beyond the position cap: hard reject
    let big = order(6_500_000, 20_000, Side::Bid, 2);
    assert!(matches!(
        stack.check_order(&cfg, &big),
        Some(mme_risk::Violation::Reject("E_POSITION_CAP"))
    ));

    // duplicate resting: second identical quote is rejected
    let first = order(6_500_000, 1_000, Side::Bid, 3);
    let dup = order(6_500_000, 1_000, Side::Bid, 4);
    assert!(stack.check_order(&cfg, &first).is_none());
    stack.on_ack(&first, first.price * first.qty / 10_000);
    assert!(matches!(
        stack.check_order(&cfg, &dup),
        Some(mme_risk::Violation::Reject("E_DUPLICATE_RESTING"))
    ));
}

#[test]
fn kill_switch_persists_transition_before_pull_completes() {
    let mut ks = KillSwitch::new(kill_cfg());
    assert!(!ks.tripped());
    ks.trip(1, KillCause::Manual);
    // journal recorded the PULLING transition BEFORE tripped():
    assert_eq!(ks.journal.len(), 1);
    assert_eq!(ks.journal[0].1, mme_risk::KillState::Pulling);
    assert!(ks.tripped());
    ks.pull_complete(2);
    assert_eq!(ks.state(), mme_risk::KillState::Tripped);
    assert_eq!(ks.journal.len(), 2);
}

#[test]
fn book_applies_and_clears_levels() {
    let mut b = Book::new();
    b.bids.apply(Side::Bid, 6_500_000, 1_000).unwrap();
    b.bids.apply(Side::Bid, 6_501_000, 2_000).unwrap();
    assert_eq!(b.bids.best().unwrap().price, 6_501_000);
    b.bids.apply(Side::Bid, 6_501_000, 0).unwrap();
    assert_eq!(b.bids.best().unwrap().price, 6_500_000);
}
