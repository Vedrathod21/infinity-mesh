# Frequently Asked Questions (FAQ)

Find answers to common questions about **Cloud Dynasty · Infinity Mesh**.

---

## General Questions

### What is Infinity Mesh?
Infinity Mesh is a mobile-first, zero-account volunteer computing and distributed AI inference grid created under the **Cloud Dynasty** architecture (*Beyond Boundaries, Beyond Time*). It allows everyday consumer hardware—such as Android smartphones, older laptops, desktops, and edge devices—to pool idle CPU, WebAssembly, Canvas, and WebGPU compute capacity into a sovereign, collaborative AI supercomputer.

### Why was this project created?
Traditional distributed grids (like BOINC or specialized cluster software) often require heavy desktop software, complex setup, and rigid account systems. Infinity Mesh was designed to prove that modern browsers and mobile phones can participate in real AI inference (Transformers.js embeddings, sentiment classification, matrix operations, and image upscaling) using a zero-account, consent-driven Progressive Web App (PWA).

### Who can use this project?
- **Volunteers & Contributors**: Anyone with a smartphone, tablet, laptop, or desktop browser who wants to contribute unused computing power with explicit start/pause/resume/stop controls.
- **Developers & AI Researchers**: Engineers looking to submit, distribute, and verify parallel compute jobs using the open REST API (`/api/v1/*`), HMAC-SHA256 signed webhooks, and Quorum consensus.
- **Students & Innovators**: Anyone interested in distributed systems, Web Workers, WebGPU, WebAssembly, and decentralized AI.

---

## Installation Questions

### How do I install this project?
1. Clone the repository:
   ```bash
   git clone https://github.com/Vedrathod21/infinity-mesh.git
   cd infinity-mesh
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the coordinator:
   ```bash
   npm start
   ```
   Open `http://localhost:3000` in your browser.

Alternatively, run with Docker Compose:
```bash
docker compose up --build
```

### What are the requirements?
- **Coordinator Server**: Node.js 22+ (LTS) on Linux, macOS, or Windows.
- **Volunteer Node**: Any modern web browser supporting Web Workers and WebAssembly (Chromium, Firefox, Safari, Edge). WebGPU is supported where available with automatic Web Worker fallback.
- **Optional Storage / Cluster**: PostgreSQL 16+ and Redis 7+ when running multi-instance cluster configurations.

---

## Technical Questions

### Which technologies are used?
- **Backend & Network**: Node.js 22, Express, Socket.IO, REST API v1, Cluster Pub/Sub Bus, Prometheus metrics exposition.
- **Compute Runtime**: Transformers.js, WebAssembly binary kernels, Web Workers, Canvas 2x upscaling + Laplacian edge sharpening, and WebGPU WGSL compute shaders.
- **Storage & State**: Atomic JSON snapshots (`mesh-state.json`) and pluggable PostgreSQL adapter (`pg-store.js`).
- **Frontend & PWA**: Vanilla HTML5, CSS3 (Cloud Dynasty Celestial Sovereignty design system), Service Worker (`sw.js`), and HTML5 Canvas Swarm visualizer.

### Can I modify the source code?
Yes. The codebase is fully modular, open-source, and structured into cleanly decoupled libraries:
- `backend/lib/security.js`: Rate limiting, API key hashing, fraud heuristics, and validation.
- `backend/lib/scheduler.js`: Capability scoring, battery guards, and partitioned job aggregation.
- `backend/lib/persistence.js` & `backend/lib/pg-store.js`: Storage adapters.
- `backend/lib/cluster-bus.js`: In-memory and Redis pub/sub bus.
- `frontend/js/compute-worker.js`: Dedicated off-thread worker.

### Does it support APIs?
Yes. Infinity Mesh exposes an Open Developer API under `/api/v1/*`:
- OpenAPI 3.0.3 specification at `/api/v1/openapi.json`.
- Job submission at `POST /api/v1/jobs` (with optional `X-API-Key`).
- Job status and result tracking at `GET /api/v1/jobs/:id`.
- Job cancellation at `POST /api/jobs/:id/cancel`.
- Prometheus metrics at `GET /api/metrics`.
- HMAC-SHA256 signed webhooks via `webhookUrl`.

---

## Contribution Questions

### How can I contribute?
We warmly welcome contributions! Please follow our [Contributing Guidelines](CONTRIBUTING.md):
1. Fork the repository.
2. Create a feature branch (`git checkout -b feature/amazing-feature`).
3. Commit your changes and ensure `npm test` passes.
4. Open a Pull Request.

### How can I report bugs?
Please submit bugs via our [GitHub Issue Template](.github/ISSUE_TEMPLATE/bug_report.md) with steps to reproduce, expected behavior, and environment details.

### Support
If you have questions, feedback, or need assistance:
- Check the [API Documentation](API_DOCUMENTATION.md) and [Architecture](ARCHITECTURE.md).
- Open a GitHub Discussion or Issue.
- Connect with the author via [AUTHOR/ABOUT.md](AUTHOR/ABOUT.md).
