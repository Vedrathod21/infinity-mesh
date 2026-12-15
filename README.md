# Infinity Mesh — Mobile Volunteer Inference Grid

**Cloud Dynasty Edition · Phase 4 + 5 + 6 · v3.0.0**

> Beyond Boundaries. Beyond Time.

## Phases Delivered

| Phase | Focus | Status |
|-------|--------|--------|
| 1 | Foundation PWA + jobs + credits | ✓ |
| 2 | Coordination, claim, progress | ✓ |
| 3 | Real Transformers.js AI jobs | ✓ |
| **4** | **Reputation, anti-fraud, persistence** | ✓ |
| **5** | **Cinematic swarm visualization + analytics** | ✓ |
| **6** | **Open API, job partitioning, video stub, export** | ✓ |

## Phase 4 — Reputation & Trust
- Per-node reputation score (0–100) based on success/fail + compute time
- Anti-fraud signals: too-fast completion, duplicate result fingerprints, low-reputation gate
- Medium signals reduce credits; high signals fail the job
- File persistence of credits, reputation, API keys (`data/mesh-state.json`)

## Phase 5 — Visualization
- Live **swarm canvas** on Control Center (celestial node field)
- Gold = high reputation · Blue = AI capable · Pulse = busy
- `/api/viz/swarm` feeds nodes, links, recent events
- `/api/analytics` — by job type + top nodes

## Phase 6 — Open Platform
- Public developer surface under `/api/v1/*`
- `POST /api/v1/keys` — create optional API key
- Job **partitioning**: one logical job → multiple CPU subtasks
- `video` job type stub
- `GET /api/export` — snapshot for external tools

## Quick Start

```bash
cd backend
node server-simple.js
# http://localhost:3847
```

1. Control Center → submit AI or Partitioned jobs  
2. Second tab → Join as Node  
3. Watch swarm visualization + reputation + credits  

## Key Endpoints

```
GET  /api/health
GET  /api/stats
GET  /api/viz/swarm
GET  /api/analytics
GET  /api/v1/status
POST /api/v1/jobs
POST /api/v1/keys
GET  /api/export
```

## Safety
Explicit join/leave · CPU limit · browser sandbox · no private file access · fraud signals

---

**INFINITY MESH** · Every device can contribute · Cloud Dynasty
