# Infinity Mesh Security & Trust Architecture (v3.5.0)

## 1. Volunteer Safety & Consent
- **Explicit Consent**: Browser nodes never execute workloads until the user explicitly clicks **Start Computing** on `/node.html`.
- **Granular Controls**: Volunteers can **Pause**, **Resume**, **Stop**, or **Leave Network** at any time. Leaving notifies `/api/nodes/leave` and cleanly re-queues active tasks.
- **Resource, Battery & Background Guards**: Configurable CPU limit slider (`10%–100%`), allowed workload filters (AI, Image/Video, CPU/WASM), automatic battery-level pause threshold (`minBattery`), Screen Wake Lock support, and `visibilitychange` background throttling notices protect volunteer devices.
- **Browser Sandbox**: CPU, WASM, and text compute execute inside a dedicated Web Worker (`frontend/js/compute-worker.js`) with no filesystem or private user data access.

## 2. API & Input Hardening
- **Input Validation**: `backend/lib/security.js` enforces strict type checks, job type allowlists, priority bounds (`1–10`), `timeoutMs` bounds (`200ms–600s`), `256 KB` payload size caps, and SSRF-safe `validateWebhookUrl()` checks (blocking credentials, non-HTTP schemes, `0.0.0.0`, and cloud metadata ranges).
- **Hashed Developer API Keys & Revocation**: `POST /api/v1/keys` generates `im_*` tokens and persists only their SHA-256 digests (`hashApiKey`). `GET /api/v1/keys` exposes prefix/name/usage metadata only (never secrets or hashes), and `DELETE /api/v1/keys/:prefix` revokes keys immediately (`api_key_revoked` audit entry + HTTP `401` on subsequent calls).
- **Rate Limiting**: Sliding-window rate limiter on `/api/*` emits `X-RateLimit-Limit` and `X-RateLimit-Remaining` headers and returns HTTP `429` when exceeded.
- **Replay Protection & Ownership Validation**: Finalized jobs reject duplicate result submissions with HTTP `409`, and unassigned nodes attempting to submit results for another node's job are blocked with HTTP `403` and logged to `/api/audit`.
- **XSS Prevention**: All dynamic node names, job IDs, API key labels, history rows, and log strings in `dashboard.js` and `node.js` pass through `escapeHtml()` before DOM insertion.

## 3. Anti-Fraud, Quorum Consensus & Signed Webhooks
- **Heuristic Verification**: `checkFraud()` flags `empty_result` (high severity — fails job and withholds credits), `too_fast` AI completions, cross-job `duplicate_result` fingerprints, and `low_reputation` nodes.
- **Multi-Node Quorum Consensus (`quorum` 1–3)**: Distinct volunteer nodes submit independent SHA-256 result fingerprints; majority agreement awards consensus nodes while dissenting workers receive `0` credits, reputation penalties, and `quorum_mismatch` entries in `/api/audit`.
- **HMAC-SHA256 Signed Webhooks**: Job completion/failure callbacks include `X-InfinityMesh-Signature: sha256=<hmac>` generated from a persisted or env-configured `WEBHOOK_SECRET`.
- **Audit Logging**: High-severity fraud, replay/ownership violations, quorum mismatches, webhook failures, and API key lifecycle events are recorded in `/api/audit` and persisted atomically.
