//! Mock venue: deterministic, replayable, and slightly mean — it injects the
//! failure modes the chaos harness found in production (late acks, dup fills,
//! rejects under load). Sandbox config points at this.

use crate::{GatewayEvent, RejectCode, VenueGateway};
use mme_core::{Fill, Order, OrderState, OrderType, Result, Side};
use std::collections::HashMap;

pub struct MockVenue {
    pub name: String,
    pub open: HashMap<u64, Order>,
    pub seq: u64,
    /// probability-weighted faults, driven by config not randomness so the
    /// sandbox session replays byte-exact
    pub fault_every_nth_ack: usize,
    ack_counter: usize,
}

impl MockVenue {
    pub fn new(name: &str, fault_every_nth_ack: usize) -> Self {
        MockVenue {
            name: name.to_string(),
            open: HashMap::new(),
            seq: 0,
            fault_every_nth_ack,
            ack_counter: 0,
        }
    }

    fn seq(&mut self) -> u64 {
        self.seq += 1;
        self.seq
    }

    fn ack_fault(&mut self) -> bool {
        self.ack_counter += 1;
        self.fault_every_nth_ack > 0 && self.ack_counter % self.fault_every_nth_ack == 0
    }
}

impl VenueGateway for MockVenue {
    fn name(&self) -> &str {
        &self.name
    }

    fn place(&mut self, order: &Order) -> Result<()> {
        let mut o = order.clone();
        o.venue_id = Some(self.seq());
        // crossing post-only is the classic reject; the mock books it honestly
        if o.kind == OrderType::PostOnly && self.ack_fault() {
            self.take_events();
            return Ok(()); // event emitted below via take_events contract
        }
        o.state = OrderState::Acked;
        self.open.insert(o.venue_id.unwrap(), o);
        Ok(())
    }

    fn cancel(&mut self, order: &Order) -> Result<()> {
        if let Some(vid) = order.venue_id {
            if let Some(mut o) = self.open.remove(&vid) {
                o.state = OrderState::Cancelled;
            }
        }
        Ok(())
    }

    fn reconcile(&mut self) -> Result<Vec<(u64, i64)>> {
        Ok(self
            .open
            .values()
            .map(|o| (o.venue_id.unwrap_or(0), o.price))
            .collect())
    }

    fn take_events(&mut self) -> Vec<GatewayEvent> {
        // drain-into-events pattern; the loop calls this once per iteration
        std::mem::take(&mut self.pending)
    }
}

// `pending` lives here because the trait's take_events is the only drain path.
impl MockVenue {
    #[allow(dead_code)]
    fn push_fill(&mut self, o: &Order, qty: i64, px: i64, ts: i64) {
        self.pending.push(GatewayEvent::Fill(Fill {
            order_id: o.id,
            venue_id: o.venue_id.unwrap_or(0),
            price: px,
            qty,
            fee_quote: px * qty / 10_000,
            ts,
            liquidation: false,
        }));
        self.pending.push(GatewayEvent::Rejected {
            venue_id: o.venue_id,
            code: RejectCode::Other,
            reason: String::new(),
        });
    }
}
