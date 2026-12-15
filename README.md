# 🚀 Cloud Dynasty · Infinity Mesh

> **Beyond Boundaries, Beyond Time.**  
> *Built on Vision, United by Purpose, Defined by Infinity.*

---

## 📌 What is this project?

**Infinity Mesh** is a mobile-first, zero-account volunteer computing and distributed AI inference grid designed under the **Cloud Dynasty** architecture. It helps developers and users transform idle computational power across everyday consumer devices—such as Android smartphones, older laptops, desktop browsers, and edge hardware—into an interconnected, sovereign AI supercomputer capable of distributed text embeddings, sentiment classification, matrix mathematics, image upscaling, and partitioned workloads.

---

## 🎯 Problem Statement

Many users and developers face challenges such as:

- **Prohibitive Cloud AI Costs**: Running modern inference workloads on centralized cloud GPUs is expensive and creates heavy vendor lock-in.
- **Untapped Edge Hardware**: Billions of smartphones and personal laptops remain idle for hours daily, their multi-core CPUs, GPUs, and Neural Processing Engines unused.
- **Complex Grid Onboarding**: Traditional volunteer computing networks require invasive native installations, manual account registration, and complex network configurations.
- **Lack of Device Safety & Sovereignty**: Existing systems often throttle hardware without real-time volunteer controls, leading to battery exhaustion and thermal throttling.
- **Absence of Cryptographic Verification**: Centralized systems struggle to verify multi-node correctness without trusted hardware enclaves.

---

## ✨ Features

- **Zero-Account Ephemeral Volunteering**: Instant onboarding via ephemeral UUIDs with explicit human consent lifecycle (Start / Pause / Resume / Stop / Leave).
- **Real-Time Browser AI Workloads**: Off-thread Web Worker execution, compiled WebAssembly kernels, and Transformers.js pipelines (embeddings & sentiment analysis in single and batch modes).
- **WebGPU WGSL Shader Compute**: Hardware-accelerated GPU compute kernel with automatic fallback to Web Workers.
- **Quorum-Based Multi-Node Verification**: Byzantine fault tolerance supporting 1–3x node consensus voting and dissent audits.
- **HMAC-SHA256 Signed Webhooks**: Real-time push callbacks to external services with SSRF-safe URL validation.
- **Running-Job Timeout Recovery**: Automatic recovery and node freeing for stalled or disconnected jobs.
- **Prometheus Observability**: Native exposition of gauges and counters at `GET /api/metrics`.
- **Mobile Hardware Guards**: Screen Wake Lock API integration, battery auto-pause (`minBattery`), CPU limit throttling, and `navigator.connection` Data-Saver detection.
- **Cinematic Swarm Topology**: Real-time canvas visualization with WebRTC DataChannel P2P link overlays.
- **Developer REST API v1**: Complete OpenAPI 3.0.3 spec, SHA-256 hashed API keys with prefix listing and instant revocation.

---

## 🛠️ Tech Stack

- **Runtime & Coordinator**: Node.js 22 LTS, Express 4.21, Socket.IO 4.8
- **Compute Engines**: Transformers.js, WebAssembly (WASM binary kernel), WebGPU (WGSL compute shader), Web Workers
- **Database & Storage**: Atomic JSON persistence (`mesh-state.json`), pluggable PostgreSQL 16 adapter (`pg-store.js`)
- **Pub/Sub Cluster Bus**: In-memory local bus and Redis 7 Pub/Sub relay
- **Frontend & PWA**: Vanilla HTML5, CSS3 (Cloud Dynasty Celestial Sovereignty design system), Web App Manifest, Service Worker (`sw.js`)
- **Testing & Verification**: Pure Node.js unit and integration test harnesses (99 automated test assertions)

---

## 📥 Installation

### Prerequisites
- Node.js 22+ (LTS)
- npm 10+
- (Optional) Docker & Docker Compose for PostgreSQL 16 / Redis 7

### Setup Instructions

1. **Clone the repository:**
   ```bash
   git clone https://github.com/Vedrathod21/infinity-mesh.git
   cd infinity-mesh
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Start the development server:**
   ```bash
   npm start
   ```

4. **Access the application:**
   - **Control Center**: [http://localhost:3000](http://localhost:3000)
   - **Volunteer Node Client**: [http://localhost:3000/node.html](http://localhost:3000/node.html)
   - **Prometheus Metrics**: [http://localhost:3000/api/metrics](http://localhost:3000/api/metrics)
   - **OpenAPI Specification**: [http://localhost:3000/api/v1/openapi.json](http://localhost:3000/api/v1/openapi.json)

### Docker Deployment
```bash
docker compose -f docker/docker-compose.yml up --build
```

### Vercel Serverless Deployment
1. Link your GitHub repository to [Vercel](https://vercel.com).
2. The project uses zero-config `vercel.json` and `api/index.js` bridge.
3. Static assets are served directly from Vercel Global Edge CDN, while `/api/*` endpoints run as serverless functions.
4. (Optional) Set environment variables in Vercel project settings:
   - `STORAGE_DRIVER=postgres` and `DATABASE_URL=...` (for Vercel Postgres / Neon / Supabase).
   - `WEBHOOK_SECRET=...` (for deterministic HMAC webhook signing).

---

## 🚀 How to Use

### 1. As a Volunteer Contributor
1. Open [http://localhost:3000/node.html](http://localhost:3000/node.html) on any smartphone, tablet, or laptop.
2. Click **Detect Capabilities** to view your CPU cores, WebAssembly, WebGPU, and battery status.
3. Set your preferred CPU throttle limit (e.g. 50%) and battery auto-pause threshold (e.g. 20%).
4. Click **Start Computing**. Your device will now execute tasks in the background and earn credits.

### 2. Submitting Compute & AI Jobs
From the Control Center (or programmatically via `POST /api/v1/jobs`):
```bash
curl -X POST http://localhost:3000/api/jobs \
  -H "Content-Type: application/json" \
  -d '{
    "type": "embedding",
    "payload": {
      "items": [
        "Cloud Dynasty: Beyond Boundaries, Beyond Time.",
        "Infinity Mesh distributed AI volunteer grid."
      ]
    },
    "priority": 8,
    "quorum": 1
  }'
```

---

## 🏗️ Project Architecture

The project follows a modular, resilient layered architecture:

- **Input Layer**: Web browsers, smartphones, PWA Control Center UI, and external REST API clients submitting compute requests or volunteer node signals.
- **Processing Layer**: Dedicated off-thread Web Worker sandboxes (`compute-worker.js`), Transformers.js ONNX runtime, Canvas 2x upscalers, and WebGPU WGSL compute shader passes.
- **Logic Layer**: Weighted capability scheduling (`scheduler.js`), sliding-window rate limiting, SHA-256 API key authentication, multi-signal anti-fraud heuristics (`security.js`), and running-job timeout sweeps.
- **Output Layer**: Real-time Socket.IO event streams, Prometheus telemetry metrics (`/api/metrics`), HMAC-SHA256 signed webhooks, JSON analytics, and atomic state storage (`persistence.js` / `pg-store.js`).

---

## 💡 Why use this project?

- **Zero Friction**: No account creation, no password management, and no native app stores needed.
- **Democratized AI Computing**: Shifts AI processing power from centralized monopolies to community-powered swarms.
- **Mobile First & Battery Safe**: Respects battery levels, thermal constraints, and network Data-Saver preferences.
- **Enterprise-Ready Contracts**: Built with strict input validation, Quorum consensus, replay protection, and HMAC-signed webhooks.
- **Aesthetic Excellence**: Built with Cloud Dynasty's eternal luxury and celestial futurism design system.

---

## ❓ Frequently Asked Questions (FAQ)

### What is this project?
Infinity Mesh is an open-source distributed AI inference and computing grid built under the Cloud Dynasty architecture. It enables volunteer devices to execute AI and mathematical workloads securely in web browsers.

### Is this project free?
Yes! Infinity Mesh is 100% free and open-source under the MIT License.

### How can I install it?
Simply run `git clone https://github.com/Vedrathod21/infinity-mesh.git`, `npm install`, and `npm start`. See [Installation](#-installation) above for details.

### Can developers contribute?
Yes! We welcome contributions across frontend, backend, security, AI models, and documentation. Check out our [Contributing Guidelines](CONTRIBUTING.md).

### Is it suitable for beginners?
Yes. The codebase uses clean, vanilla modern JavaScript with clear modular separation, comprehensive test suites, and extensive documentation.

---

## 🤝 Contributing

Contributions are what make the open-source community such an amazing place to learn, inspire, and create. Any contributions you make are **greatly appreciated**.

Please review [CONTRIBUTING.md](CONTRIBUTING.md) for full details on code guidelines, workflow, and testing.

---

## 🐛 Issues and Feedback

Encountered a bug or have a suggestion?
- Report issues via our [Bug Report Template](.github/ISSUE_TEMPLATE/bug_report.md).
- Check existing solutions in [FAQ.md](FAQ.md).

---

## 📄 License

Distributed under the **MIT License**. See `LICENSE` for more information.

---

## ⭐ Support

If you find this project useful, please consider giving it a star on GitHub!

For questions, partnerships, or collaborations, connect with the creator:
- **Author**: Rathod Ved Manishkumar
- **Profile & Contact**: [AUTHOR/ABOUT.md](AUTHOR/ABOUT.md)
- **GitHub**: [@Vedrathod21](https://github.com/Vedrathod21)
- **LinkedIn**: [Ved Rathod](https://www.linkedin.com/in/ved-rathod-583b6b37a)
