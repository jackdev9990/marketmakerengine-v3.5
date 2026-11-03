# build stage: pinned toolchain from rust-toolchain.toml
FROM rust:1.79.0-slim AS build
WORKDIR /src
RUN apt-get update && apt-get install -y --no-install-recommends pkg-config && rm -rf /var/lib/apt/lists/*
COPY . .
RUN cargo build --release -p mme-bin

# runtime: the engine needs nothing but libc and the configs
FROM debian:12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build /src/target/release/marketmakerengine /usr/local/bin/marketmakerengine
COPY configs/ /app/configs/
COPY pyctl/ /app/pyctl/
WORKDIR /app
USER 65534:65534
ENTRYPOINT ["marketmakerengine", "--config", "configs/engine.sandbox.yaml"]
