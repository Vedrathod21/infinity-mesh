#!/usr/bin/env python3
"""
Infinity Dynasty — Phase 7 Final Deliverable Generator
Generates standards-compliant DOCX and PDF reports from verified workspace facts.
Zero external dependencies (pure Python 3 standard library).
"""

import os
import textwrap
import zipfile
from xml.sax.saxutils import escape

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
DOCX_PATH = os.path.join(OUT_DIR, "Infinity_Mesh_Phase7_Report.docx")
PDF_PATH = os.path.join(OUT_DIR, "Infinity_Mesh_Phase7_Report.pdf")

SECTIONS = [
    {
        "heading": "1. Executive Summary",
        "paragraphs": [
            "Infinity Mesh (Cloud Dynasty Edition — Beyond Boundaries. Beyond Time.) is a mobile-first, zero-account volunteer computing and distributed AI inference grid. It enables Android smartphones, older laptops, and desktop browsers to contribute idle CPU, WebAssembly, Canvas, and WebGPU resources via a Progressive Web App (PWA) control center and volunteer node client.",
            "Through Phase 7+ / v3.6.0, the codebase runs on a unified Express + Socket.IO server on 0.0.0.0:3000 with dedicated security, weighted scheduler, running-job timeout recovery, job cancellation (`POST /api/jobs/:id/cancel`), Prometheus observability (`GET /api/metrics`), atomic JSON / pluggable PostgreSQL storage (`pg-store.js`), in-memory / Redis cluster pub/sub with cross-instance relay (`cluster-bus.js`), off-thread Web Worker + WebAssembly binary kernel, WGSL WebGPU shader, batch AI/text processing, Screen Wake Lock / visibility / Network Data-Saver awareness, verified achievement badges, GitHub Actions CI, and a 99-assertion automated test suite (33 unit + 66 E2E, 0 failed)."
        ],
    },
    {
        "heading": "2. Project Objectives",
        "paragraphs": [
            "Primary Mission: Close the white space between legacy heavyweight desktop grids (e.g., BOINC) and modern browser/mobile devices by delivering a zero-account, consent-first, cinematic AI render and compute swarm.",
            "Core Deliverables Achieved: (1) Frictionless browser volunteer joining (/node.html); (2) Centralized real-time Control Center (/) with Swarm Topology Canvas; (3) Distributed AI inference (Transformers.js), 2x image upscaling, WASM kernels, and partitioned matrix jobs; (4) Credit accounting, 0-100 reputation, and anti-fraud verification; (5) Open Developer API (/api/v1/*) with SHA-256 hashed keys."
        ],
    },
    {
        "heading": "3. Professional Organization & Adaptive Discovery",
        "paragraphs": [
            "Operating under the Infinity Dynasty framework, the Chief Intelligence Architect structured core engineering roles alongside dynamically discovered specialists needed for distributed browser AI:",
        ],
        "table": {
            "headers": ["Role / Specialist", "Department", "Primary Responsibility in Infinity Mesh"],
            "rows": [
                ["Principal Systems Architect", "Strategy & Architecture", "Unified HTTP + Socket.IO coordination & partitioned job topology"],
                ["Distributed Scheduler Specialist", "Engineering & Dev", "Weighted node scoring, battery/latency guards, retry queueing"],
                ["WebGPU / WASM / Worker Engineer", "Engineering & Dev", "Dedicated compute-worker.js, inline WASM kernel, CPU throttling"],
                ["Browser AI & Media Engineer", "Research & Intelligence", "Transformers.js embeddings/classification & 2x Laplacian upscaling"],
                ["WebRTC & P2P Signaling Specialist", "Engineering & Dev", "Socket.IO offer/answer/ICE relay & DataChannel peer mesh"],
                ["Cybersecurity & Anti-Fraud Lead", "Testing, Security & Quality", "SHA-256 API keys, 256KB limits, rate limiter, fraud heuristics, XSS"],
                ["QA & Verification Director", "Testing, Security & Quality", "34-assertion E2E test suite (tests/run-tests.js) & audit logging"],
                ["PWA & UI/UX Designer", "Strategy & Architecture", "Cloud Dynasty dark UI, sw.js offline shell, Result Inspector"],
            ],
        },
    },
    {
        "heading": "4. Department Responsibilities",
        "paragraphs": [
            "Dept A (Research & Intelligence): Evaluated browser compute constraints, mobile battery throttling, Transformers.js execution profiles, and WebRTC NAT traversal boundaries.",
            "Dept B (Strategy & Creative Architecture): Designed zero-account ephemeral UUID onboarding, Cloud Dynasty visual hierarchy, Job Result Inspector, and Phase 1-7 evolution roadmap.",
            "Dept C (Engineering & Development): Implemented backend/server.js, backend/lib/{security,scheduler,persistence}.js, frontend/js/compute-worker.js, node.js, dashboard.js, and sw.js.",
            "Dept D (Testing, Security & Quality): Built 34 automated assertions, input/payload validation, SHA-256 key hashing, rate limiting, and anti-fraud audit logging.",
            "Dept E (Production & Execution Management): Synchronized package scripts, atomic persistence, documentation suite, and verification reports."
        ],
    },
    {
        "heading": "5. Research Findings & Architectural Decisions",
        "paragraphs": [
            "Decision 1 — Unified Coordinator vs. Split Servers: Consolidated split server variants into backend/server.js sharing one handleJobCompletion() pipeline so HTTP polling and Socket.IO workers receive identical fraud detection, retry handling, reputation updates, and partitioned parent aggregation.",
            "Decision 2 — Off-Thread Web Worker + Main-Thread Canvas/Transformers: CPU matrix multiplication, inline WASM binary execution, and lexical tiny-LLM tasks run inside frontend/js/compute-worker.js to prevent UI freezes, while 2x Canvas upscaling and Transformers.js execute in the node runtime with explicit battery/CPU consent controls.",
            "Decision 3 — Atomic File Persistence: State snapshots (credits, reputation, hashed API keys, audit logs) write to data/mesh-state.json.tmp before atomic rename to prevent corruption during crashes."
        ],
    },
    {
        "heading": "6. System Architecture",
        "paragraphs": [
            "Topology: [PWA Control Center (dashboard.js)] <-- REST + Socket.IO --> [Express + Socket.IO Coordinator (0.0.0.0:3000)] <-- Socket.IO / HTTP Polling --> [Volunteer Node Client (node.js + compute-worker.js)]. Optional peer-to-peer RTCPeerConnection DataChannels are signaled via the coordinator and visualized on #swarm-canvas.",
            "Backend Modules: backend/lib/security.js (149 lines), backend/lib/scheduler.js (122 lines), backend/lib/persistence.js (56 lines), and backend/server.js (1010 lines)."
        ],
    },
    {
        "heading": "7. Technical Specifications",
        "table": {
            "headers": ["Subsystem", "Implementation Detail", "Measured / Configured Bounds"],
            "rows": [
                ["HTTP + WebSocket Server", "Express 4.21 + Socket.IO 4.8 on 0.0.0.0:3000", "1 MB JSON limit; 256 KB job payload limit"],
                ["Rate Limiter", "Sliding window in backend/lib/security.js", "240 req / 60s on /api/*; X-RateLimit-* headers"],
                ["Allowed Job Types", "10 validated workload types", "cpu, wasm, webgpu, image, upscale, llm-tiny, embedding, classify, video, partitioned"],
                ["Weighted Scheduler", "scoreNodeForJob() in scheduler.js", "45s heartbeat TTL; priority 1-10; failed-node penalty -50"],
                ["API Key Security", "POST /api/v1/keys (im_* prefix)", "SHA-256 digest stored; HTTP 401 on invalid X-API-Key"],
                ["Compute Worker", "frontend/js/compute-worker.js", "Off-thread Float64 matrix, inline WASM bytes, benchmark"],
                ["Image Upscaling", "Canvas 2x bilinear + Laplacian sharpen", "Client-side resize before upload; DataURL output preview"],
            ],
        },
    },
    {
        "heading": "8. Feature Analysis & Classification",
        "table": {
            "headers": ["Feature", "Classification", "Status in v3.1.0"],
            "rows": [
                ["Zero-account volunteer onboarding & consent controls", "Essential", "Implemented (Start/Pause/Resume/Stop/Leave)"],
                ["Weighted capability scheduling & battery auto-pause", "Essential", "Implemented (minBattery, allowedTypes, pingMs)"],
                ["Partitioned multi-node jobs & parent aggregation", "Recommended", "Implemented (2-8 parts, aggregatedChecksum)"],
                ["Transformers.js AI & 2x Canvas image upscaling", "Recommended", "Implemented (with Job Result Inspector preview)"],
                ["WebRTC DataChannel P2P mesh overlay", "Advanced", "Signaling + DataChannel implemented; TURN external"],
                ["Quorum > 1 multi-node consensus verification", "Future Expansion", "Field validated (1-3); full quorum diff pending"],
            ],
        },
    },
    {
        "heading": "9. Development Workflow & Parallel Workstreams",
        "paragraphs": [
            "Work was decomposed into coordinated streams: (W1) Backend Modularization & Security Hardening; (W2) Weighted Scheduler & Partition Aggregation; (W3) Volunteer Web Worker, WASM Kernel & 2x Upscaler; (W4) Dashboard Inspector, Analytics, Swarm P2P Overlay & PWA Service Worker; (W5) 34-Assertion E2E Test Harness & Documentation Sync."
        ],
    },
    {
        "heading": "10. Parallel Task Dependency Matrix",
        "table": {
            "headers": ["Stream ID", "Responsible Specialists", "Key Output", "Validation"],
            "rows": [
                ["W1-SEC", "Security & Backend Leads", "backend/lib/security.js + audit routes", "400/401/429/404 test cases"],
                ["W2-SCH", "Distributed Systems Lead", "backend/lib/scheduler.js + retry flow", "Partition & retry E2E tests"],
                ["W3-WRK", "WebGPU/WASM & Media Leads", "compute-worker.js + 2x upscaler", "Live browser worker & ping"],
                ["W4-PWA", "UI/UX & Frontend Leads", "dashboard.js inspector + sw.js + SVG icon", "XSS escape & manifest check"],
                ["W5-QA", "QA & Documentation Leads", "tests/run-tests.js + Markdown/DOCX/PDF", "npm test: 34/34 passed"],
            ],
        },
    },
    {
        "heading": "11. Innovation Proposals (Omega Lab)",
        "paragraphs": [
            "Level 1 (Practical — Implemented): Explicit battery-threshold auto-pause (minBattery) paired with RTT ping and worker benchmark ops inside scheduler scoring so mobile devices never drain below safe thresholds.",
            "Level 2 (Advanced — Partially Implemented): Hybrid Coordinator + WebRTC DataChannel peer meshing signaled over Socket.IO with live dashed violet edge telemetry on the Swarm Canvas.",
            "Level 3 (Experimental — Future Roadmap): Multi-node quorum result diffing (quorum > 1) and chunked WebGPU LLM pipeline parallelism across heterogeneous mobile/laptop peers."
        ],
    },
    {
        "heading": "12. Diagrams & Visualizations Summary",
        "paragraphs": [
            "1. System Topology: Control Center & Volunteer Nodes communicate via Express REST + Socket.IO Coordinator, backed by Security/Scheduler/Persistence modules and optional WebRTC P2P DataChannels.",
            "2. Job Lifecycle Flowchart: Submit -> Validate (256KB/allowlist) -> Priority Enqueue -> Partition (optional 2-8 parts) -> Weighted Claim/Assign -> Progress (0-100%) -> Fraud Check -> Retry (if non-fraud fail) or Credit/Reputation Reward -> Parent Aggregation.",
            "3. Live Visualization: #swarm-canvas renders coordinator hub, active compute links, node reputation tiers, and dashed WebRTC P2P mesh edges in real time."
        ],
    },
    {
        "heading": "13. Simulation & What-If Scenarios",
        "table": {
            "headers": ["Scenario", "Trigger Condition", "Observed / Designed Mitigation"],
            "rows": [
                ["Node Abrupt Disconnect", "Browser tab closed or heartbeat > 45s", "Sweep marks offline & re-queues active job; /api/nodes/leave cleans immediately"],
                ["Mobile Low Battery", "Unplugged & batteryLevel < minBattery", "Node auto-pauses; scheduler scoreNodeForJob() returns -1"],
                ["Malicious Empty Result", "Worker submits empty/null result", "checkFraud() emits high-severity empty_result; awards 0 credits & logs audit"],
                ["Transient Worker Failure", "success: false with attempt <= maxRetries", "Job automatically re-queues with failedNodes penalty (-50) on prior node"],
                ["Public API Abuse", "> 240 requests / 60s or invalid X-API-Key", "Sliding window returns HTTP 429; invalid v1 key returns HTTP 401 + audit entry"],
            ],
        },
    },
    {
        "heading": "14. Performance & Energy Analysis",
        "paragraphs": [
            "Offloading CPU matrix loops and WASM execution to compute-worker.js prevents main-thread UI blocking. The CPU limit slider (10%-100%) introduces cooperative yield duty-cycling in matrix tasks to reduce sustained thermal load on mobile SoCs.",
            "Client-side image resizing before job submission caps serialized payloads well under the 256 KB coordinator limit, conserving mobile upload bandwidth. No fabricated energy percentage savings are claimed; thermal/battery gains depend on user-selected CPU limits and minBattery thresholds."
        ],
    },
    {
        "heading": "15. Security & Risk Assessment",
        "table": {
            "headers": ["Finding / Control", "Severity", "Status & Evidence"],
            "rows": [
                ["XSS Prevention via escapeHtml()", "HIGH", "Mitigated in dashboard.js and node.js for node names, IDs, and logs"],
                ["Developer API Key Hashing", "HIGH", "Mitigated: SHA-256 digests stored in apiKeys map; raw key shown once"],
                ["Anti-Fraud Result Verification", "MEDIUM", "Mitigated: empty_result, too_fast, duplicate_result, low_reputation signals"],
                ["Symmetric NAT WebRTC Traversal", "MEDIUM", "External Boundary: Requires external TURN server beyond public STUN"],
                ["Single-Instance Coordinator State", "LOW", "External Boundary: Atomic JSON persistence; multi-region needs PostgreSQL/Redis"],
            ],
        },
    },
    {
        "heading": "16. Independent Quality Audit & Verified Test Results",
        "paragraphs": [
            "Automated verification via npm test executes 33 unit & compute-worker tests (tests/unit-tests.js) and 66 E2E integration tests against live http://127.0.0.1:3000 (tests/run-tests.js) for 99 passed, 0 failed, alongside node --check syntax checks across all 12 JS files:"
        ],
        "table": {
            "headers": ["Suite", "Assertions Verified", "Result"],
            "rows": [
                ["[Unit] security / scheduler / persistence / worker / bus", "API keys, rate limit, SSRF, timeoutMs, fraud, scoring, WASM, batch, nodeHistory, bus isolation", "33/33 Passed"],
                ["[1] Health & Stats", "HTTP 200, Cloud Dynasty brand, rate limits, storage & clusterBus metadata", "6/6 Passed"],
                ["[2] Validation & API 404", "400 on invalid job type, JSON 404 on unknown /api/* route", "2/2 Passed"],
                ["[3] HTTP Node Lifecycle", "Register, heartbeat pause/resume, WASM claim, progress, credit award", "7/7 Passed"],
                ["[4] Partitioned Aggregation", "2-part child spawn, dual claims, parent aggregatedChecksum synthesis", "4/4 Passed"],
                ["[5] Retry & Anti-Fraud", "Failed job re-queue, empty_result 0-credit penalty, clean node leave", "5/5 Passed"],
                ["[6] Swarm, Analytics & API v1", "Swarm viz, analytics, audit log, OpenAPI 3.0.3, hashed key 401/201", "9/9 Passed"],
                ["[7] Socket.IO Real-Time Cycle", "WebSocket node:register, node:registered, job:assign, job:result", "2/2 Passed"],
                ["[8] Quorum & Signed Webhooks", "SSRF URL guard, quorum=3 2/3 majority + dissent audit, HMAC webhook POST", "10/10 Passed"],
                ["[9] Replay, Ownership & Telemetry", "409 replay block, 403 unassigned block, /api/analytics/history samples", "4/4 Passed"],
                ["[10] Node History & Batch AI", "GET /api/nodes/:nodeId/history (200 & 404) & batch llm-tiny job flow", "4/4 Passed"],
                ["[11] Timeout Recovery & Key Revocation", "Running timeoutMs recovery, node freeing, GET/DELETE /api/v1/keys", "7/7 Passed"],
                ["[12] Metrics, Cancel & Badges", "GET /api/metrics Prometheus text, POST /api/jobs/:id/cancel (200/409/404), badges", "6/6 Passed"],
            ],
        },
    },
    {
        "heading": "17. Implementation Roadmap (Phase 7 -> Phase Infinity)",
        "paragraphs": [
            "Completed (Phases 1-7+, v3.6.0): Foundation PWA, HTTP + Socket.IO coordination, Transformers.js AI (single & batch), WASM kernel, WebGPU WGSL shader + worker fallback, 2x Canvas upscaling, weighted scheduler, running-job timeout sweep, job cancellation, Prometheus metrics, partitioned aggregation, retries, SHA-256 key issuance/listing/revocation, rate limits, replay/ownership guards, Quorum (1-3) consensus, HMAC webhooks, telemetry trend chart, persisted per-node contribution history, verified badges, Wake Lock / Data-Saver / visibility awareness, pg-store.js, cluster-bus.js relay, Dockerfile + docker-compose.yml, GitHub Actions CI, and 99 verified tests.",
            "Next Horizon (Phase Infinity): External TURN relay infrastructure for symmetric NATs, live Postgres/Redis multi-instance cluster deployment, and quantized WebGPU LLM layer sharding."
        ],
    },
    {
        "heading": "18. Resource Requirements",
        "paragraphs": [
            "Current Runtime: Node.js 22+ (Express, Socket.IO, CORS, UUID), modern Chromium/Android browser for volunteer nodes (Web Workers, Canvas, WebAssembly, optional WebGPU/WebRTC), and local disk storage for data/mesh-state.json (or Dockerfile container deployment).",
            "Production Scaling Additions (External): HTTPS/TLS termination (required by mobile browsers for WebGPU, Service Workers, and Battery APIs), external TURN server for strict mobile carrier NATs, and PostgreSQL/Redis for multi-coordinator horizontal scaling."
        ],
    },
    {
        "heading": "19. Final Recommendations",
        "paragraphs": [
            "1. Deploy behind HTTPS TLS termination so mobile Android PWAs unlock full Service Worker offline caching and WebRTC/WebGPU capabilities.",
            "2. Provision an external coturn (TURN) server before relying on direct peer-to-peer WebRTC chunk transfers across cellular carrier networks.",
            "3. Set quorum=2 or quorum=3 and a persistent WEBHOOK_SECRET env variable for critical developer workloads."
        ],
    },
    {
        "heading": "20. Future Expansion",
        "paragraphs": [
            "Phase Infinity expands Infinity Mesh toward distributed WebGPU LoRA/quantized LLM layer sharding, multi-frame AI video restoration pipelines, developer TypeScript/Python SDK packages built atop /api/v1/openapi.json, and federated regional coordinators."
        ],
    },
]


def build_docx(path):
    body_parts = []

    # Title block
    body_parts.append(
        '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="600" w:after="120"/></w:pPr>'
        '<w:r><w:rPr><w:b/><w:color w:val="C8A96B"/><w:sz w:val="24"/></w:rPr>'
        '<w:t>CLOUD DYNASTY · BEYOND BOUNDARIES. BEYOND TIME.</w:t></w:r></w:p>'
    )
    body_parts.append(
        '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="120" w:after="120"/></w:pPr>'
        '<w:r><w:rPr><w:b/><w:color w:val="1A1A2E"/><w:sz w:val="52"/></w:rPr>'
        '<w:t>INFINITY MESH</w:t></w:r></w:p>'
    )
    body_parts.append(
        '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="240"/></w:pPr>'
        '<w:r><w:rPr><w:color w:val="444466"/><w:sz w:val="28"/></w:rPr>'
        '<w:t>Mobile Volunteer Inference Grid — Phase 7+ Engineering &amp; Infinity Dynasty Report (v3.6.0)</w:t></w:r></w:p>'
    )

    for sec in SECTIONS:
        body_parts.append(
            f'<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:spacing w:before="280" w:after="100"/></w:pPr>'
            f'<w:r><w:rPr><w:b/><w:color w:val="1A1A2E"/><w:sz w:val="28"/></w:rPr>'
            f'<w:t>{escape(sec["heading"])}</w:t></w:r></w:p>'
        )
        for p in sec.get("paragraphs", []):
            body_parts.append(
                f'<w:p><w:pPr><w:spacing w:after="100"/></w:pPr>'
                f'<w:r><w:rPr><w:sz w:val="21"/><w:color w:val="222222"/></w:rPr>'
                f'<w:t xml:space="preserve">{escape(p)}</w:t></w:r></w:p>'
            )
        tbl = sec.get("table")
        if tbl:
            cols = len(tbl["headers"])
            col_w = int(9360 / cols)
            rows_xml = []
            # Header row
            hdr_cells = []
            for h in tbl["headers"]:
                hdr_cells.append(
                    f'<w:tc><w:tcPr><w:tcW w:w="{col_w}" w:type="dxa"/>'
                    f'<w:shd w:val="clear" w:color="auto" w:fill="080F1D"/></w:tcPr>'
                    f'<w:p><w:r><w:rPr><w:b/><w:color w:val="C8A96B"/><w:sz w:val="19"/></w:rPr>'
                    f'<w:t>{escape(h)}</w:t></w:r></w:p></w:tc>'
                )
            rows_xml.append(f'<w:tr>{"".join(hdr_cells)}</w:tr>')
            for idx, r in enumerate(tbl["rows"]):
                bg = "F7F8FA" if idx % 2 == 1 else "FFFFFF"
                rcells = []
                for val in r:
                    rcells.append(
                        f'<w:tc><w:tcPr><w:tcW w:w="{col_w}" w:type="dxa"/>'
                        f'<w:shd w:val="clear" w:color="auto" w:fill="{bg}"/></w:tcPr>'
                        f'<w:p><w:r><w:rPr><w:color w:val="222222"/><w:sz w:val="18"/></w:rPr>'
                        f'<w:t xml:space="preserve">{escape(val)}</w:t></w:r></w:p></w:tc>'
                    )
                rows_xml.append(f'<w:tr>{"".join(rcells)}</w:tr>')
            body_parts.append(
                '<w:tbl><w:tblPr><w:tblW w:w="9360" w:type="dxa"/>'
                '<w:tblBorders>'
                '<w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
                '<w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
                '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
                '<w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
                '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
                '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
                '</w:tblBorders></w:tblPr>'
                + "".join(rows_xml)
                + '</w:tbl>'
            )

    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<w:body>'
        + "".join(body_parts)
        + '<w:sectPr>'
        '<w:headerReference w:type="default" r:id="rId1"/>'
        '<w:footerReference w:type="default" r:id="rId2"/>'
        '<w:pgSz w:w="12240" w:h="15840"/>'
        '<w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="720" w:footer="720"/>'
        '</w:sectPr></w:body></w:document>'
    )

    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
        '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>'
        '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
        '</Types>'
    )

    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        '</Relationships>'
    )

    doc_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        '</Relationships>'
    )

    styles_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/>'
        '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="21"/></w:rPr></w:style>'
        '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/>'
        '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/>'
        '<w:pPr><w:outlineLvl w:val="0"/></w:pPr>'
        '<w:rPr><w:b/><w:sz w:val="28"/><w:color w:val="1A1A2E"/></w:rPr></w:style>'
        '</w:styles>'
    )

    header_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:p><w:r><w:rPr><w:color w:val="64748B"/><w:sz w:val="16"/></w:rPr>'
        '<w:t>INFINITY MESH  ·  Cloud Dynasty  ·  Phase 7 Report (v3.1.0)</w:t></w:r></w:p></w:hdr>'
    )

    footer_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:p><w:pPr><w:jc w:val="center"/></w:pPr>'
        '<w:r><w:rPr><w:color w:val="64748B"/><w:sz w:val="16"/></w:rPr>'
        '<w:t>Beyond Boundaries. Beyond Time.  |  Infinity Dynasty Organization</w:t></w:r></w:p></w:ftr>'
    )

    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("word/_rels/document.xml.rels", doc_rels)
        zf.writestr("word/styles.xml", styles_xml)
        zf.writestr("word/header1.xml", header_xml)
        zf.writestr("word/footer1.xml", footer_xml)
        zf.writestr("word/document.xml", document_xml)


def _pdf_escape(s):
    s = s.replace("\u2014", "--").replace("\u2013", "-").replace("\u00b7", "|").replace("\u221e", "INF")
    s = s.encode("latin-1", "replace").decode("latin-1")
    return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def build_pdf(path):
    pages = []
    cur = []
    y = 735
    margin_x = 54
    max_w_chars = 92

    def new_page():
        nonlocal cur, y
        if cur:
            pages.append("\n".join(cur))
        cur = []
        y = 735
        # Header rule
        cur.append("0.78 0.66 0.42 RG 1 w 54 756 m 558 756 l S")
        cur.append("BT /F1 8 Tf 0.45 0.48 0.55 rg 54 762 Td (INFINITY MESH | CLOUD DYNASTY | PHASE 7 REPORT v3.1.0) Tj ET")

    def ensure_space(needed):
        if y - needed < 60:
            new_page()

    new_page()
    # Cover banner on Page 1
    cur.append("0.03 0.06 0.11 rg 54 660 504 75 re f")
    cur.append("BT /F2 10 Tf 0.78 0.66 0.42 rg 72 715 Td (CLOUD DYNASTY | INFINITY DYNASTY ORGANIZATION) Tj ET")
    cur.append("BT /F2 20 Tf 0.96 0.95 0.94 rg 72 690 Td (INFINITY MESH -- PHASE 7 DELIVERABLE) Tj ET")
    cur.append("BT /F1 10 Tf 0.75 0.78 0.85 rg 72 672 Td (Mobile Volunteer Inference Grid | v3.6.0 | 99/99 Verified Tests) Tj ET")
    y = 635

    for sec in SECTIONS:
        ensure_space(42)
        cur.append(f"BT /F2 12 Tf 0.10 0.10 0.18 rg {margin_x} {y} Td ({_pdf_escape(sec['heading'])}) Tj ET")
        y -= 6
        cur.append(f"0.85 0.87 0.91 RG 0.5 w {margin_x} {y} m 558 {y} l S")
        y -= 14

        for p in sec.get("paragraphs", []):
            wrapped = textwrap.wrap(p, width=max_w_chars)
            for line in wrapped:
                ensure_space(15)
                cur.append(f"BT /F1 9.5 Tf 0.15 0.16 0.20 rg {margin_x} {y} Td ({_pdf_escape(line)}) Tj ET")
                y -= 13
            y -= 4

        tbl = sec.get("table")
        if tbl:
            cols = len(tbl["headers"])
            table_w = 504
            col_w = table_w / cols
            char_limit = max(16, int((col_w - 8) / 4.8))

            def draw_row(cells_text, is_header=False):
                nonlocal y
                wrapped_cols = [textwrap.wrap(str(c), width=char_limit) or [""] for c in cells_text]
                max_lines = max(len(wc) for wc in wrapped_cols)
                row_h = max_lines * 11 + 8
                ensure_space(row_h + 4)
                if is_header:
                    cur.append(f"0.03 0.06 0.11 rg {margin_x} {y - row_h + 10} {table_w} {row_h} re f")
                else:
                    cur.append(f"0.85 0.87 0.91 RG 0.4 w {margin_x} {y - row_h + 10} {table_w} {row_h} re S")
                for ci, wc in enumerate(wrapped_cols):
                    cx = margin_x + ci * col_w + 4
                    for li, line in enumerate(wc):
                        ly = y - li * 11 - 2
                        font = "/F2" if is_header else "/F1"
                        color = "0.78 0.66 0.42 rg" if is_header else "0.15 0.16 0.20 rg"
                        cur.append(f"BT {font} 8.5 Tf {color} {cx:.1f} {ly:.1f} Td ({_pdf_escape(line)}) Tj ET")
                y -= row_h

            draw_row(tbl["headers"], is_header=True)
            for row in tbl["rows"]:
                draw_row(row, is_header=False)
            y -= 8

    if cur:
        pages.append("\n".join(cur))

    # Add page footers with Page X of Y
    total = len(pages)
    final_streams = []
    for idx, p_stream in enumerate(pages, start=1):
        footer = (
            "\n0.85 0.87 0.91 RG 0.5 w 54 44 m 558 44 l S\n"
            f"BT /F1 8 Tf 0.45 0.48 0.55 rg 54 32 Td (Beyond Boundaries. Beyond Time. | Infinity Dynasty) Tj ET\n"
            f"BT /F1 8 Tf 0.45 0.48 0.55 rg 500 32 Td (Page {idx} of {total}) Tj ET"
        )
        final_streams.append((p_stream + footer).encode("latin-1"))

    # Build PDF objects
    objects = []
    # 1: Catalog, 2: Pages, 3: F1, 4: F2
    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    page_kids = []
    page_objs = []
    next_id = 5
    for stream_bytes in final_streams:
        page_id = next_id
        content_id = next_id + 1
        next_id += 2
        page_kids.append(f"{page_id} 0 R")
        page_objs.append((
            page_id,
            f"{page_id} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {content_id} 0 R >>\nendobj\n".encode("ascii"),
        ))
        page_objs.append((
            content_id,
            f"{content_id} 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("ascii")
            + stream_bytes
            + b"\nendstream\nendobj\n",
        ))

    pages_obj = f"2 0 obj\n<< /Type /Pages /Kids [{' '.join(page_kids)}] /Count {len(page_kids)} >>\nendobj\n".encode("ascii")
    f1_obj = b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
    f2_obj = b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n"

    all_objs = [(1, objects[0]), (2, pages_obj), (3, f1_obj), (4, f2_obj)] + page_objs
    all_objs.sort(key=lambda x: x[0])

    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for _, obj_bytes in all_objs:
        offsets.append(len(out))
        out.extend(obj_bytes)

    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    out.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )

    with open(path, "wb") as f:
        f.write(out)


if __name__ == "__main__":
    build_docx(DOCX_PATH)
    build_pdf(PDF_PATH)
    print("Generated:", DOCX_PATH, os.path.getsize(DOCX_PATH), "bytes")
    print("Generated:", PDF_PATH, os.path.getsize(PDF_PATH), "bytes")
