const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
        Header, Footer, AlignmentType, HeadingLevel, BorderStyle, WidthType,
        ShadingType, PageNumber, LevelFormat } = require('/tmp/docx-build/node_modules/docx');
const fs = require('fs');

const GOLD = "C8A96B";
const NAVY = "080F1D";
const IVORY = "F4F3EF";
const MUTED = "929CAB";
const BORDER = "252F3D";

const border = { style: BorderStyle.SINGLE, size: 4, color: BORDER };
const borders = { top: border, bottom: border, left: border, right: border };
const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };

function cell(text, opts = {}) {
  return new TableCell({
    borders: opts.noBorder ? noBorders : borders,
    width: { size: opts.width || 2340, type: WidthType.DXA },
    shading: opts.shading ? { type: ShadingType.CLEAR, fill: opts.shading } : undefined,
    children: [new Paragraph({
      children: [new TextRun({ text, bold: opts.bold, color: opts.color || "333333", size: opts.size || 20, font: "Arial" })]
    })]
  });
}

const doc = new Document({
  styles: {
    default: { document: { run: { font: "Arial", size: 22 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 36, bold: true, font: "Arial", color: "1a1a2e" },
        paragraph: { spacing: { before: 360, after: 200 }, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 28, bold: true, font: "Arial", color: "2d2d44" },
        paragraph: { spacing: { before: 280, after: 140 }, outlineLevel: 1 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 24, bold: true, font: "Arial", color: "3d3d5c" },
        paragraph: { spacing: { before: 200, after: 100 }, outlineLevel: 2 } },
    ]
  },
  numbering: {
    config: [
      { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
      { reference: "numbers", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
    ]
  },
  sections: [{
    properties: {
      page: {
        size: { width: 12240, height: 15840 },
        margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 }
      }
    },
    headers: {
      default: new Header({
        children: [new Paragraph({
          children: [
            new TextRun({ text: "INFINITY MESH  ·  Cloud Dynasty", size: 16, color: MUTED, font: "Arial" }),
            new TextRun({ text: "                                                                                          ", size: 16 }),
            new TextRun({ text: "CONFIDENTIAL MVP", size: 16, color: GOLD, font: "Arial" })
          ]
        })]
      })
    },
    footers: {
      default: new Footer({
        children: [new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({ text: "Beyond Boundaries · Beyond Time  |  Page ", size: 16, color: MUTED }),
            new TextRun({ children: [PageNumber.CURRENT], size: 16, color: MUTED }),
            new TextRun({ text: "  |  Infinity Dynasty", size: 16, color: MUTED })
          ]
        })]
      })
    },
    children: [
      // COVER
      new Paragraph({ spacing: { before: 1200 }, children: [] }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: "CLOUD DYNASTY", size: 20, color: GOLD, font: "Arial", bold: true })]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 200 },
        children: [new TextRun({ text: "INFINITY MESH", size: 56, bold: true, font: "Arial", color: "1a1a2e" })]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 80 },
        children: [new TextRun({ text: "Mobile Volunteer Inference Grid", size: 28, font: "Arial", color: "444466" })]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 400 },
        children: [new TextRun({ text: "Technical Architecture, MVP Implementation & Verification Report", size: 22, font: "Arial", color: MUTED })]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 600 },
        children: [new TextRun({ text: "Version 1.0.0-MVP  ·  December 2026", size: 20, font: "Arial" })]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 100 },
        children: [new TextRun({ text: "Prepared by INFINITY DYNASTY", size: 20, font: "Arial", color: GOLD })]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 80 },
        children: [new TextRun({ text: "Beyond Boundaries. Beyond Time.", size: 18, italics: true, font: "Arial", color: MUTED })]
      }),

      // 1 EXEC SUMMARY
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("1. Executive Summary")] }),
      new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: "Infinity Mesh is a decentralized, mobile-first volunteer computing ecosystem that turns Android smartphones, legacy laptops and desktop browsers into a collaborative distributed AI inference grid. The MVP delivered in this release establishes the foundational control plane, zero-account node onboarding, job distribution, capability-aware scheduling, result collection and compute-credit accounting — all under the Cloud Dynasty visual and brand system.", size: 22 })] }),
      new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: "Key outcomes of this milestone:", size: 22 })] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Working PWA Control Center with Cloud Dynasty design tokens")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Volunteer node client with capability detection (CPU cores, WebGPU, WASM, battery)")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("REST job queue + node registry (stdlib simple server + Socket.IO full server)")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("CPU / image-proxy / tiny-transform job types with credit rewards")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Safety model: explicit consent, user start/stop, configurable CPU limit")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Verified via live HTTP API tests against running server")] }),

      // 2 TEAM
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("2. Professional Organization")] }),
      new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: "Activated under the Infinity Dynasty multi-professional engine with the Infinity Mesh Engineering & Innovation Team structure:", size: 22 })] }),
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Departments Activated")] }),
      new Paragraph({ numbering: { reference: "numbers", level: 0 }, children: [new TextRun({ text: "Research & Innovation", bold: true }), new TextRun(" — distributed AI, WebGPU/WASM, edge inference, quantization")] }),
      new Paragraph({ numbering: { reference: "numbers", level: 0 }, children: [new TextRun({ text: "Concept & Creative Design", bold: true }), new TextRun(" — Cloud Dynasty identity system, PWA UX, zero-account onboarding")] }),
      new Paragraph({ numbering: { reference: "numbers", level: 0 }, children: [new TextRun({ text: "Technical Engineering", bold: true }), new TextRun(" — distributed systems, browser runtime, job queue, credit engine")] }),
      new Paragraph({ numbering: { reference: "numbers", level: 0 }, children: [new TextRun({ text: "Testing, Safety & Quality", bold: true }), new TextRun(" — consent model, resource limits, API verification")] }),
      new Paragraph({ numbering: { reference: "numbers", level: 0 }, children: [new TextRun({ text: "Production & Project Management", bold: true }), new TextRun(" — MVP scope, roadmap, documentation")] }),

      // 3 ARCHITECTURE
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("3. System Architecture")] }),
      new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: "High-level flow implemented in the MVP:", size: 22 })] }),
      new Paragraph({ spacing: { after: 80 }, children: [new TextRun({ text: "PWA Control Dashboard → Job Submission API → Job Scheduler / Queue → Node Coordination → Volunteer Nodes (Browser / Android WebView) → CPU / WASM Compute Runtime → Result Validator → Credit Engine", size: 20, font: "Courier New" })] }),
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Core Components")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "Control Center (index.html + dashboard.js)", bold: true }), new TextRun(" — real-time stats, job form, node list, system log")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "Volunteer Node (node.html + node.js)", bold: true }), new TextRun(" — capability detection, join/leave, job execution, credit display")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "Coordination Server", bold: true }), new TextRun(" — server-simple.js (stdlib) and server.js (Socket.IO)")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "Compute Path", bold: true }), new TextRun(" — matrix multiply (CPU), canvas filter proxy (image), text transform (llm-tiny)")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "Credit Engine", bold: true }), new TextRun(" — base + time factor + capability bonus on successful completion")] }),

      // 4 BRANDING
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("4. Cloud Dynasty Brand Application")] }),
      new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: "The entire UI implements the Cloud Dynasty design constitution:", size: 22 })] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Infinite Black #030509 / Midnight Navy #080F1D backgrounds")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Dynasty Gold #C8A96B accents for prestige and CTAs")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Cosmic Blue #315D91 / Nebula Violet #6550A0 secondary accents")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Typography: Cormorant Garamond (headings), Manrope (body), IBM Plex Mono (labels)")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Glass surfaces, platinum borders, refined hover states, reduced-motion respect")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Signature tagline: Beyond Boundaries · Beyond Time")] }),

      // 5 IMPLEMENTATION
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("5. Technical Implementation")] }),
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Backend")] }),
      new Paragraph({ spacing: { after: 100 }, children: [new TextRun({ text: "Two servers are provided. server-simple.js uses only Node.js standard library (http, fs, crypto) and is the verified runnable path. server.js targets Socket.IO for real-time WebSocket coordination once dependencies resolve.", size: 22 })] }),
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Frontend")] }),
      new Paragraph({ spacing: { after: 100 }, children: [new TextRun({ text: "Static PWA assets with progressive enhancement. Capability detection uses navigator.gpu, hardwareConcurrency, deviceMemory, getBattery and connection APIs. Jobs execute on the node with explicit progress and credit feedback.", size: 22 })] }),
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Job Types (MVP)")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "cpu / wasm", bold: true }), new TextRun(" — dense matrix multiply workload (size × iterations)")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "image", bold: true }), new TextRun(" — canvas-based filter proxy (placeholder for future upscaling)")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "llm-tiny", bold: true }), new TextRun(" — lightweight text transform (placeholder for Transformers.js / ONNX)")] }),

      // 6 VERIFICATION
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("6. Testing & Verification")] }),
      new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: "The following were executed against a live server-simple.js instance on port 3847:", size: 22 })] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "GET /api/health", bold: true }), new TextRun(" → 200, service=Infinity Mesh, brand=Cloud Dynasty")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "GET /api/stats", bold: true }), new TextRun(" → node/job counters")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "POST /api/nodes/register", bold: true }), new TextRun(" → nodeId + credits issued")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "POST /api/jobs", bold: true }), new TextRun(" → jobId, status=running when free node exists")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "POST /api/jobs/claim + /api/jobs/result", bold: true }), new TextRun(" → full claim → execute → credit cycle path")] }),
      new Paragraph({ spacing: { before: 120, after: 120 }, children: [new TextRun({ text: "Status: MVP control plane and node lifecycle verified via live API. Browser multi-tab manual validation of UI and job execution is recommended by the operator.", size: 22 })] }),

      // 7 SAFETY
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("7. Safety & Risk")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Explicit join required before any compute")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Leave Swarm immediately stops work and disconnects")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("CPU limit slider (10–100%) exposed to user")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("No filesystem or private data access")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Android background execution not guaranteed — foreground + consent model used")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("WebGPU detection is non-blocking; WASM/CPU fallback always available")] }),

      // 8 ROADMAP
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("8. Implementation Roadmap")] }),
      new Paragraph({ numbering: { reference: "numbers", level: 0 }, children: [new TextRun({ text: "Phase 1 (Complete)", bold: true }), new TextRun(" — PWA, registration, basic jobs, credits, Cloud Dynasty UI")] }),
      new Paragraph({ numbering: { reference: "numbers", level: 0 }, children: [new TextRun({ text: "Phase 2", bold: true }), new TextRun(" — Full WebSocket / WebRTC coordination, multi-device stress")] }),
      new Paragraph({ numbering: { reference: "numbers", level: 0 }, children: [new TextRun({ text: "Phase 3", bold: true }), new TextRun(" — Transformers.js / ONNX Runtime Web, quantized models, image upscale")] }),
      new Paragraph({ numbering: { reference: "numbers", level: 0 }, children: [new TextRun({ text: "Phase 4", bold: true }), new TextRun(" — Reputation, anti-fraud, verified contribution proofs")] }),
      new Paragraph({ numbering: { reference: "numbers", level: 0 }, children: [new TextRun({ text: "Phase 5", bold: true }), new TextRun(" — Cinematic swarm visualization, analytics")] }),
      new Paragraph({ numbering: { reference: "numbers", level: 0 }, children: [new TextRun({ text: "Phase 6", bold: true }), new TextRun(" — Model partitioning, video, open developer API")] }),

      // 9 DELIVERABLES
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("9. Deliverables")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "Source code", bold: true }), new TextRun(" — backend (simple + full), frontend PWA, tests, README")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "Demo package", bold: true }), new TextRun(" — infinity-mesh-mvp-demo.zip")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "This report", bold: true }), new TextRun(" — DOCX + PDF")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun({ text: "Verified APIs", bold: true }), new TextRun(" — health, stats, register, jobs, claim, result")] }),

      // 10 LIMITATIONS
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("10. Known Limitations & Next Steps")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Full Socket.IO path requires completed npm dependency install in target environment")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Real LLM / image-upscale models deferred to Phase 3 (proxies used in MVP)")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("WebRTC P2P data channels not yet implemented")] }),
      new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("Multi-region coordinator and persistence (Redis/Postgres) planned for scaling phase")] }),
      new Paragraph({ spacing: { before: 200 }, children: [new TextRun({ text: "Operator action: extract the zip, run node backend/server-simple.js, open the Control Center and a Node tab, submit jobs, observe credits.", size: 22 })] }),

      // CLOSE
      new Paragraph({ spacing: { before: 400 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: "— END OF REPORT —", size: 20, color: MUTED })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 100 }, children: [new TextRun({ text: "INFINITY MESH  ·  CLOUD DYNASTY  ·  INFINITY DYNASTY", size: 18, color: GOLD })] }),
    ]
  }]
});

Packer.toBuffer(doc).then(buffer => {
  fs.writeFileSync('/home/workdir/artifacts/infinity-mesh/docs/Infinity_Mesh_MVP_Report.docx', buffer);
  console.log('DOCX written');
});
