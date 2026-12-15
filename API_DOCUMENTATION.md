# Infinity Mesh API Documentation (v3.6.0)

Base URL: `http://localhost:3000` (or deployment URL)

## Health & Telemetry
- `GET /api/health` — Returns service health, `instanceId`, `storage` driver metadata, `clusterBus` pub/sub status, version, and active phases.
- `GET /api/stats` — Returns node counts (`totalNodes`, `onlineNodes`, `busyNodes`, `pausedNodes`), job counts, `avgComputeMs`, `avgReputation`, and `totalCredits`.
- `GET /api/metrics` — Exposes Prometheus `text/plain; version=0.0.4` cluster gauges and counters (`infinity_mesh_nodes_*`, `infinity_mesh_jobs_*`, `infinity_mesh_credits_total`, `infinity_mesh_avg_compute_ms`, `infinity_mesh_avg_reputation`, `infinity_mesh_http_requests_total`).
- `GET /api/analytics` — Returns success rate, capability summary (`webgpuNodes`, `aiNodes`, `wasmNodes`, `totalCores`), job breakdown by type, and top 10 contributor nodes.
- `GET /api/analytics/history` — Returns up to 60 real sampled time-series telemetry points (`onlineNodes`, `completedJobs`, `avgComputeMs`, `avgReputation`).
- `GET /api/viz/swarm` — Returns live node graph, active coordinator-to-node job links, and recent network events.
- `GET /api/audit` — Returns recent security audit events and operational events.
- `GET /api/export` — Exports a JSON snapshot of network statistics, nodes, and recent jobs.

## Volunteer Node Lifecycle
- `POST /api/nodes/register` — Registers or reconnects a volunteer node (`{ nodeId?, name?, capabilities? }`).
- `POST /api/nodes/heartbeat` — Updates node `lastSeen`, `capabilities`, and `status` (`online` | `paused`).
- `POST /api/nodes/leave` — Gracefully marks a node offline and re-queues any active running job.
- `GET /api/nodes` — Lists all registered nodes with effective status, capabilities, credits, reputation, and success rate.
- `GET /api/credits/:nodeId` — Returns credit balance and reputation details for a node.
- `GET /api/nodes/:nodeId/history` — Returns per-node summary (`credits`, `reputation`, `successCount`, `failCount`, `successRate`, `totalComputeMs`), deterministic verified achievement `badges`, and recent completed/retried/cancelled/dissenting job records (`404` if node unknown).

## Job Coordination
- `POST /api/jobs` — Submits a compute or AI inference job (`type`, `payload`, `priority` 1–10, `parts` 2–8 for partitioned jobs, `quorum` 1–3 for multi-node consensus, optional `webhookUrl` for HMAC-SHA256 signed completion callbacks, `maxRetries` 0–3, `timeoutMs` 200–600000, `deadlineMs`).
  - Allowed types: `cpu`, `wasm`, `webgpu`, `image`, `upscale`, `llm-tiny`, `embedding`, `classify`, `video`, `partitioned`.
  - Batch AI/Text: `llm-tiny`, `embedding`, and `classify` also accept `payload.items` (`string[]`) for multi-item batch execution on a worker node.
- `GET /api/jobs/recent` — Returns up to 30 recent jobs including `result`, `quorum`, `quorumConsensus`, `webhookStatus`, `fraudSignals`, `attempt`, and `parentId`.
- `GET /api/jobs/:id` — Retrieves full job status, quorum consensus summary, webhook delivery status, and aggregated result (for partitioned parent jobs).
- `POST /api/jobs/:id/cancel` — Cancels a pending, running, or partitioned job (freeing assigned worker nodes and returning `409` if already finalized or `404` if missing).
- `POST /api/jobs/claim` — Claims the highest-priority compatible job for a volunteer node (`{ nodeId }`).
- `POST /api/jobs/progress` — Updates running job percentage and status message.
- `POST /api/jobs/result` — Submits job execution result (`{ jobId, nodeId, success, result, computeMs, error }`).

## Open Developer API (`/api/v1/*`)
- `GET /api/v1/status` — Lists open API capabilities and endpoints.
- `GET /api/v1/openapi.json` — Machine-readable OpenAPI 3.0.3 specification.
- `GET /api/v1/nodes` — Lists volunteer nodes.
- `POST /api/v1/jobs` — Submits a job via Open API (supports `X-API-Key` header).
- `GET /api/v1/jobs/:id` — Retrieves job status and result.
- `GET /api/v1/keys` — Lists active API key metadata (`prefix`, `name`, `calls`, `created`, `lastUsedAt` — no raw keys or hashes).
- `POST /api/v1/keys` — Generates a new `im_*` developer API key (raw key returned once; SHA-256 hash persisted server-side).
- `DELETE /api/v1/keys/:prefix` — Revokes a developer API key by prefix (`404` if not found).

## Socket.IO Events
- Client → Server: `node:register`, `node:heartbeat`, `node:pause`, `node:resume`, `node:updateCapabilities`, `job:progress`, `job:result`.
- Server → Client: `node:registered`, `job:assign`, `job:progress`, `job:completed`, `network:state`, `cluster:event`.
