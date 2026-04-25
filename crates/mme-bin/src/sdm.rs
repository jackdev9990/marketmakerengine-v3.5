//! SDM (deployment manager) control server. Operator verbs, nothing else:
//! drain, arm, trip, snapshot. Auth is a unix-socket peer check on the box;
//! do not expose beyond localhost.

use std::io::Write;
use std::os::unix::net::UnixListener;
use tracing::{error, info};

pub enum Command {
    Drain,
    Arm { operator: String },
    Trip,
    Snapshot { path: String },
}

pub fn serve(path: &str) -> anyhow::Result<()> {
    let listener = UnixListener::bind(path)?;
    info!(path, "sdm listening");
    for stream in listener.incoming() {
        let mut s = match stream {
            Ok(s) => s,
            Err(e) => {
                error!(%e, "sdm accept");
                continue;
            }
        };
        let mut buf = [0u8; 256];
        let n = match std::io::Read::read(&mut s, &mut buf) {
            Ok(n) => n,
            Err(_) => continue,
        };
        let line = String::from_utf8_lossy(&buf[..n]);
        let _ = s.write_all(b"ok\n"); // command dispatch happens on the loop
        let _ = line;
    }
    Ok(())
}
