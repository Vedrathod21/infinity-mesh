# Changelog

## v3.6.0 (Prometheus Metrics, Cross-Instance Cluster Relay, Job Cancellation, Achievement Badges, Data-Saver & CI)
- **Prometheus Metrics & Cluster Relay (`backend/server.js`)**: Added `GET /api/metrics` (`text/plain; version=0.0.4`) exposing real node, job, credit, compute latency, reputation, and `infinity_mesh_http_requests_total` metrics, and wired `clusterBus.subscribe('mesh:events', ...)` to ingest remote-instance events (`cluster:event`).
- **Job Cancellation (`backend/server.js`, `frontend/index.html`, `frontend/js/dashboard.js`)**: Added `POST /api/jobs/:id/cancel` (cancels queued, running, or partitioned jobs, frees assigned nodes, emits `job:completed` & webhooks, and rejects finalized jobs with HTTP `409`), wired to a live **Cancel Job** button inside the Control Center Job Inspector.
- **Verified Achievement Badges & Data-Saver Detection (`backend/server.js`, `frontend/node.html`, `frontend/js/node.js`)**: Derived deterministic `badges` from real verified stats (`First Compute`, `10+ Tasks`, `500+ Credits`, `High Trust (80+)`, `AI / WebGPU Contributor`) in `GET /api/nodes/:nodeId/history` + UI badges on `/node.html`, and added `navigator.connection` (`effectiveType`, `saveData`) detection to defer uncached CDN model downloads when Data Saver is enabled.
- **GitHub Actions CI & Verification (`.github/workflows/ci.yml`, `tests/`)**: Added automated CI workflow (`npm ci`, `npm run lint`, `npm run build`, background coordinator + `npm test`) and expanded `npm test` to **99 passed, 0 failed** (`33` unit + `66` E2E), syncing all Markdown docs and DOCX/PDF deliverables.

## v3.5.0 (Running-Job Timeout Recovery, API Key Revocation, Persisted History & Mobile Wake Lock)
- **Running-Job Timeout Recovery (`backend/server.js`, `backend/lib/security.js`)**: Added `sweepTimedOutJobs()` enforcement for running jobs exceeding `timeoutMs` (validated `200ms–600s`) or `deadlineAt`, freeing hung worker nodes and routing through retry/expiry/webhook pipelines on a 5-second cleaner tick and job status checks.
- **API Key Listing & Revocation (`backend/server.js`, `frontend/index.html`, `frontend/js/dashboard.js`)**: Added `GET /api/v1/keys` (safe prefix/name/calls metadata only) and `DELETE /api/v1/keys/:prefix` (`api_key_revoked` audit log + HTTP `401` on revoked callers), plus live key management UI in the Developer Console.
- **Persisted Contribution History & Mobile Wake Lock (`backend/lib/persistence.js`, `frontend/js/node.js`)**: Persisted per-node `nodeHistory` across coordinator restarts and added Screen Wake Lock + `visibilitychange` background throttling detection for mobile volunteers.
- **Verification & Documentation**: Expanded `npm test` to **92 passed, 0 failed** (`32` unit + `60` E2E), exempted `/api/health` from rate limiting, raised window limit to `600 req/min`, and synced `README.md`, `PROJECT_AUDIT.md`, `ARCHITECTURE.md`, `SECURITY.md`, `API_DOCUMENTATION.md`, `FEATURE_ROADMAP.md`, `TEST_REPORT.md`, and DOCX/PDF deliverables.

## v3.4.0 (Cluster Pub/Sub Bus, Docker Compose, Node Contribution History & Batch AI)
- **Cluster Coordination Bus & Compose Stack (`backend/lib/cluster-bus.js`, `backend/server.js`, `docker-compose.yml`)**: Added `createClusterBus()` supporting `in-memory` local pub/sub and optional `CLUSTER_BUS=redis` multi-coordinator distribution (`REDIS_URL` + `redis` package), exposed `instanceId`/`clusterBus` in `/api/health`, and added `docker-compose.yml` wiring Coordinator, PostgreSQL 16 (with `postgres-schema.sql`), and Redis 7.
- **Per-Node Contribution History (`backend/server.js`, `frontend/node.html`, `frontend/js/node.js`)**: Added `GET /api/nodes/:nodeId/history` returning real per-node job stats (`credits`, `reputation`, `successRate`, `totalComputeMs`) and recent job history, rendered in a new Contribution History card on `/node.html`.
- **Batch Text & AI Inference (`frontend/js/compute-worker.js`, `frontend/js/node.js`, `frontend/index.html`)**: Added `payload.items: string[]` batch processing support across `llm-tiny` (off-thread worker tokenization), `embedding`, and `classify` workloads while keeping single-text compatibility intact.
- **Verification (`tests/unit-tests.js`, `tests/run-tests.js`)**: Added `cluster-bus.js`, batch `llm-tiny`, and node contribution history tests (**84 total passing assertions: 31 unit + 53 E2E**).

## v3.3.0 (Security Hardening, Telemetry History, PostgreSQL Adapter & Worker Execution Tests)
- **Replay & Ownership Security (`backend/server.js`)**: Blocked duplicate result replays on finalized jobs with HTTP `409` and unauthorized unassigned node submissions with HTTP `403` + `/api/audit` logging.
- **Historical Telemetry & Chart (`backend/server.js`, `frontend/index.html`, `frontend/js/dashboard.js`)**: Added `GET /api/analytics/history` (up to 60 real sampled snapshots) and an inline SVG Throughput & Latency Trend chart on the Control Center.
- **Concrete PostgreSQL Adapter (`backend/lib/pg-store.js`, `backend/lib/persistence.js`)**: Implemented parameterized SQL persistence (`initSchema`, `loadState`, `saveState`) wired into `STORAGE_DRIVER=postgres`.
- **Compute-Worker Execution & Security E2E Tests (`tests/unit-tests.js`, `tests/run-tests.js`)**: Added VM execution tests for `frontend/js/compute-worker.js` (compiled WASM binary, partitioned matrix, `llm-tiny`, benchmark) plus replay/ownership/telemetry E2E assertions (**75 total passing assertions**).

## v3.2.0 (WebGPU WGSL Kernel, Persistent Secrets, Containerization & Unit Tests)
- **WebGPU Compute Shader (`frontend/js/node.js`, `frontend/index.html`)**: Implemented real WGSL `@compute @workgroup_size(8, 8)` matrix multiplication kernel for `webgpu` jobs with automatic fallback to off-thread `compute-worker.js` when WebGPU is unavailable; added `WebGPU WGSL Matrix Shader` option to Control Center.
- **Persistent Webhook Secrets & Pluggable Storage (`backend/lib/persistence.js`, `backend/server.js`)**: Persisted coordinator `webhookSecret` across restarts, added `STORAGE_DRIVER` (`json` | `postgres` config validation), and exposed `storage` metadata on `/api/health`.
- **Containerization (`Dockerfile`, `.dockerignore`, `.env.example`)**: Added Node 22 Alpine container definition with `/api/health` healthcheck and updated environment template.
- **Module Unit Tests (`tests/unit-tests.js`)**: Added 22 unit assertions covering `security.js`, `scheduler.js`, and `persistence.js`, integrated into `npm test` and `npm run lint`.

## v3.1.1 (Quorum Verification & Signed Webhooks)
- **Multi-Node Quorum Consensus (`quorum` 1–3)**: Added distinct-node slot tracking in `backend/lib/scheduler.js` and SHA-256 fingerprint majority voting in `backend/server.js`, awarding credits to matching nodes while flagging dissenting nodes (`quorum_mismatch`) in `/api/audit`.
- **HMAC-SHA256 Webhook Notifications (`webhookUrl`)**: Added SSRF-safe URL validation in `backend/lib/security.js` (`validateWebhookUrl`), signed completion/failure `POST` callbacks (`X-InfinityMesh-Signature`), delivery status tracking (`job.webhookStatus`), and dashboard Job Control / Result Inspector controls.
- **Verification**: Expanded `tests/run-tests.js` to **44 assertions** (44 passed, 0 failed).

## v3.1.0 (Phase 7 — Hardening, Worker Offloading & Analytics)
- **Backend Modularization**: Split security (`backend/lib/security.js`), scheduling & partitioned aggregation (`backend/lib/scheduler.js`), and atomic persistence (`backend/lib/persistence.js`) out of `backend/server.js`.
- **Unified HTTP + Socket.IO Coordination**: Unified fraud detection, credit calculation, automatic job retries, and partitioned parent result aggregation across both HTTP polling and Socket.IO workers.
- **Security**: Added SHA-256 API key hashing (`POST /api/v1/keys`), `X-API-Key` validation, rate limiting, strict input/payload validation, `/api/audit` logging, and XSS `escapeHtml()` sanitization across frontend UIs.
- **Volunteer Node Upgrade**: Added dedicated Web Worker (`frontend/js/compute-worker.js`) with inline WebAssembly kernel execution, off-thread matrix compute, local benchmarking, battery-aware auto-pause, workload type filters, and explicit Start/Pause/Resume/Stop/Leave controls.
- **Control Center & PWA**: Added real-time Socket.IO dashboard updates, clickable Job Result Inspector, Analytics & Leaderboard panel, Developer API Console, Service Worker (`frontend/sw.js`), and valid SVG app icon (`frontend/icons/icon-192.svg`).
