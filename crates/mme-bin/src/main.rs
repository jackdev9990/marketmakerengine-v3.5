//! marketmakerengine — the binary.
//!
//! Boot order is fixed and checked at startup: config → instruments → risk
//! state (from venue reconcile + binlog tail) → feed → quoting. Quoting
//! before reconciliation is how v2 once worked itself flat twice; the boot
//! gate refuses to arm quoting until the venue's open orders match ours.

mod boot;
mod loop_;
mod sdm;

use anyhow::Context;
use std::path::PathBuf;
use tracing::info;

#[derive(Debug, serde::Deserialize)]
pub struct EngineConfig {
    pub environment: String,
    pub venue: String,
    pub feed_url: String,
    pub order_url: String,
    pub instruments_file: PathBuf,
    pub risk: mme_risk::RiskConfig,
    pub kill: mme_risk::KillConfig,
    pub quoting: mme_strategy::avellaneda::AsParams,
    pub session_dir: PathBuf,
    pub metrics_port: u16,
    pub sdm_port: u16,
}

fn main() -> anyhow::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    let config_path = args
        .iter()
        .position(|a| a == "--config")
        .and_then(|i| args.get(i + 1))
        .cloned()
        .unwrap_or_else(|| "configs/engine.sandbox.yaml".to_string());

    let raw = std::fs::read_to_string(&config_path)
        .with_context(|| format!("reading {}", config_path))?;
    let cfg: EngineConfig = serde_yaml::from_str(&raw).context("parsing engine config")?;

    mme_telemetry::init_tracing(cfg.environment != "dev");

    info!(version = env!("CARGO_PKG_VERSION"), %config_path, env = %cfg.environment, "marketmakerengine boot");

    // panic => kill switch. The hook runs BEFORE unwind starts, so the
    // journal entry is durable even if the unwind itself is interrupted.
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        mme_telemetry::KILL_STATE::get().set(2);
        default_hook(info);
        // loop_'s catch_unwind completes the pull + journal on the way out
    }));

    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(4)
        .thread_name("mme-io")
        .enable_all()
        .build()?;

    runtime.block_on(loop_::run(cfg))?;

    info!("clean shutdown");
    Ok(())
}
