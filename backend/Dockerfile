FROM rust:1.86-slim-bookworm AS builder
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends pkg-config ca-certificates && rm -rf /var/lib/apt/lists/*

COPY Cargo.toml Cargo.lock ./
COPY migrations ./migrations
COPY src ./src

RUN cargo build --release --locked

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 10001 replay

WORKDIR /app
COPY --from=builder /app/target/release/replay-backend /usr/local/bin/replay-backend
RUN mkdir -p /data/replays && chown -R replay:replay /data/replays

USER replay
EXPOSE 8080
CMD ["replay-backend"]
