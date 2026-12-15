# Feature Roadmap: Infinity Mesh (Phase 7 → Phase Infinity)

## 1. Prioritization Framework
- **P0**: Security hardening, input validation, and data integrity.
- **P1**: Distributed reliability, fault tolerance, and node recovery.
- **P2**: Advanced AI workload execution, capability scheduling, and partitioning.
- **P3**: Enhanced analytics, swarm visualization, and node benchmarking.
- **P4/P5**: Developer platform APIs, P2P meshing, and multi-region infrastructure.

## 2. Roadmap Milestones

### Milestone 1: Core Reliability & Security (P0/P1)
- [x] Unified Express + Socket.IO server on `0.0.0.0:3000`
- [x] Atomic state persistence (`data/mesh-state.json` via temp-file rename)
- [x] Sliding-window rate limiting on `/api/*` (`X-RateLimit-*`, HTTP 429)
- [x] SHA-256 hashed developer API keys (`POST /api/v1/keys`) & `/api/audit` log
- [x] Input validation (256 KB cap, allowlists, XSS `escapeHtml()`)
- [x] Automatic retry on non-fraud failure, running-job `timeoutMs` sweep, job cancellation (`POST /api/jobs/:id/cancel`), & clean `/api/nodes/leave` re-queueing
- [x] Quorum-based multi-node result verification (`quorum` 1–3, consensus & mismatch audit)

### Milestone 2: Advanced AI, Compute & Scheduling (P2)
- [x] Transformers.js embedding & sentiment classification (single & `payload.items` batch)
- [x] Dedicated Web Worker (`compute-worker.js`) for matrix math, inline WASM kernel & batch `llm-tiny`
- [x] Real 2x Canvas image upscaling + Laplacian sharpening (`outputImage` preview)
- [x] Weighted capability-based scheduling (`scoreNodeForJob`, battery/latency/workload guards)
- [x] Partitioned multi-node job splitting and parent checksum aggregation
- [ ] Streaming multi-chunk LLM/video pipeline across P2P WebRTC DataChannels

### Milestone 3: Analytics & Swarm Intelligence (P3)
- [x] Cinematic swarm visualization canvas (`/api/viz/swarm`) with P2P link overlay
- [x] Node reputation (`0–100`) and anti-fraud signal reporting
- [x] Network analytics, leaderboard (`/api/analytics`), Prometheus `/api/metrics`, RTT ping & worker benchmark
- [x] In-process real-time telemetry history (`/api/analytics/history` + SVG trend chart)
- [x] Per-node contribution history (`/api/nodes/:nodeId/history`), verified achievement badges, Wake Lock, visibility & Network Data-Saver awareness

### Milestone 4: Developer Ecosystem & Scaling (P4/P5)
- [x] Open Developer API (`/api/v1/*`), OpenAPI 3.0.3 spec, key listing/revocation (`DELETE /api/v1/keys/:prefix`), and data export (`/api/export`)
- [x] Socket.IO WebRTC signaling & optional `RTCPeerConnection` DataChannel P2P mesh
- [x] PWA Service Worker (`sw.js`) & offline app shell caching
- [x] HMAC-SHA256 signed webhook notification dispatch on job completion (`webhookUrl`)
- [x] Pluggable PostgreSQL adapter (`pg-store.js`), cluster pub/sub bus (`cluster-bus.js` + cross-instance relay), `Dockerfile`, `docker-compose.yml`, & GitHub Actions CI (`.github/workflows/ci.yml`)
- [ ] External TURN server relay & multi-region live Redis/Postgres production deployment
