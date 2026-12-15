# Architecture Specification: Infinity Mesh (Cloud Dynasty · v3.6.0)

## 1. System Topology
```
[ PWA Control Center ] <──── Socket.IO + REST ────> [ Express + Socket.IO Coordinator (0.0.0.0:3000) ]
  (dashboard.js)                                      ├─ Security & Anti-Fraud (backend/lib/security.js)
                                                      ├─ Weighted Scheduler    (backend/lib/scheduler.js)
[ Volunteer Node Client ] <─ Socket.IO / Polling ───> ├─ Cluster Pub/Sub Bus   (backend/lib/cluster-bus.js)
  (node.js + Web Worker + WebGPU)                     └─ Storage Adapter       (persistence.js / pg-store.js)
       │                                                        │
       └─────── WebRTC DataChannel P2P Mesh ───────> [ JSON Snapshot / PostgreSQL 16 + Redis 7 ]
             (Signaled via Coordinator Socket.IO)
```

## 2. Core Subsystems
1. **Coordination Engine (`backend/server.js`)**: Zero-account node registration, heartbeat monitoring, unified HTTP/Socket.IO job dispatch, running-job timeout sweep (`sweepTimedOutJobs`), job cancellation (`POST /api/jobs/:id/cancel`), Prometheus exposition (`GET /api/metrics`), automatic retry recovery, `quorum` (`1–3`) consensus voting, HMAC-SHA256 webhook callbacks, partitioned job splitting/aggregation, per-node contribution history & verified badges (`GET /api/nodes/:nodeId/history`), API key lifecycle (`GET`/`POST`/`DELETE /api/v1/keys`), audit logging, and WebRTC signaling.
2. **Weighted Scheduler (`backend/lib/scheduler.js`)**: Ranks eligible nodes via `scoreNodeForJob()` using CPU cores, device memory, WebGPU & Transformers.js availability, battery/charging/`minBattery` status, measured RTT latency (`pingMs`), worker benchmark ops, workload filters (`allowedTypes`), distinct quorum slot exclusion, reputation score, and failed-node avoidance.
3. **Security & Anti-Fraud (`backend/lib/security.js`)**: Enforces sliding-window rate limits, input/payload validation (`256 KB` limit, allowlisted job types, priority `1–10`, bounded `timeoutMs`), SSRF-safe webhook URL validation, SHA-256 API key hashing, and multi-signal fraud detection (`empty_result`, `too_fast`, `duplicate_result`, `low_reputation`).
4. **Persistence & Cluster Bus (`backend/lib/persistence.js`, `pg-store.js`, `cluster-bus.js`)**: Atomically persists `credits`, `reputation`, `apiKeys`, `nodeHistory`, `auditLog`, and `webhookSecret` to `data/mesh-state.json` (or PostgreSQL 16 when `STORAGE_DRIVER=postgres`), while publishing and subscribing to `mesh:events` via `cluster-bus.js` (`in-memory` or `CLUSTER_BUS=redis`) to relay remote coordinator events over Socket.IO (`cluster:event`).
5. **Volunteer Compute Runtime (`frontend/js/node.js` & `frontend/js/compute-worker.js`)**: Executes Float64 matrix multiplication, compiled WebAssembly kernels, single & batch (`payload.items`) `llm-tiny` lexical tokenization, and benchmarks off-thread in a dedicated Web Worker; runs WGSL WebGPU compute shaders (with worker fallback), Canvas 2x upscaling + Laplacian edge sharpening, and single & batch Transformers.js inference alongside explicit consent, Wake Lock, visibility, and `navigator.connection` Data-Saver guards plus verified achievement badges.
6. **Swarm Visualization & Inspector (`frontend/js/dashboard.js`)**: Renders real-time node topology, reputation colors, coordinator connections, dashed WebRTC P2P links on `#swarm-canvas`, inline SVG telemetry history chart, clickable Job Result Inspector with Cancel Job action, Analytics & Leaderboard, and Developer API key management console.

## 3. Data Flow
- **Job Submission**: Dashboard or API v1 client sends `POST /api/jobs` (or `/api/v1/jobs` with optional `X-API-Key`) -> Validated & priority-enqueued -> Partitioned jobs split into subtasks.
- **Claim & Execution**: Eligible node claims job via `POST /api/jobs/claim` or receives Socket.IO `job:assign` -> Executes locally (WebGPU / Web Worker / Canvas / Transformers.js, supporting batch `payload.items`) while reporting progress (`0–100%`).
- **Timeout Recovery, Verification & Reward**: Unacknowledged jobs exceeding `timeoutMs` or `deadlineAt` are swept cleanly (`sweepTimedOutJobs()`), freeing the worker node and triggering retry/expiry; valid completions run fraud checks, replay/ownership guards, quorum voting, credit & reputation updates, `nodeHistory` recording, partitioned parent aggregation, and signed webhook delivery.
