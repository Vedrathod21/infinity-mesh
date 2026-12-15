/**
 * Infinity Mesh — Smart Volunteer Node Client (Phases 1–7)
 * Cloud Dynasty Edition
 *
 * - Explicit consent lifecycle: Start / Pause / Resume / Stop / Leave
 * - Dedicated Web Worker offloading for CPU / WASM / Text tasks
 * - Transformers.js CDN for real AI embedding & classification
 * - Socket.IO live signaling + HTTP polling fallback + RTT latency check
 */

const API = window.location.origin;
let nodeId = localStorage.getItem('im_node_id') || null;
let capabilities = {};
let joined = false;
let paused = false;
let currentJobId = null;
let cpuLimit = 50;
let minBattery = 20;
let pollTimer = null;
let heartbeatTimer = null;
let transformersReady = false;
let pipelineCache = {};
let worker = null;
let socket = null;
let wakeLockSentinel = null;

const $ = id => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function log(msg, type = 'info') {
  const el = $('node-log');
  if (!el) return;
  const time = new Date().toLocaleTimeString();
  const cls = type === 'ok' ? 'log-ok' : type === 'err' ? 'log-err' : type === 'warn' ? 'log-warn' : '';
  el.innerHTML = `<div class="log-entry"><span class="log-time">${escapeHtml(time)}</span><span class="${cls}">${escapeHtml(msg)}</span></div>` + el.innerHTML;
}

function getAllowedTypes() {
  const allowed = [];
  if ($('pref-ai')?.checked) allowed.push('embedding', 'classify');
  if ($('pref-img')?.checked) allowed.push('image', 'upscale', 'video');
  if ($('pref-cpu')?.checked) allowed.push('cpu', 'wasm', 'webgpu', 'llm-tiny', 'partitioned');
  return allowed;
}

function setWorkStatus(status, text) {
  const badge = $('work-status');
  const info = $('work-info');
  badge.className = 'badge ' + (
    status === 'busy' ? 'badge-busy'
      : status === 'online' ? 'badge-online'
        : status === 'paused' ? 'badge-pending'
          : 'badge-offline'
  );
  badge.textContent = status === 'busy' ? 'Working'
    : status === 'online' ? 'Ready'
      : status === 'paused' ? 'Paused'
        : 'Idle';
  if (text) info.textContent = text;
}

function setProgress(pct, msg) {
  const bar = $('work-progress');
  const fill = $('work-progress-fill');
  if (pct <= 0) {
    bar.classList.add('hidden');
    fill.style.width = '0%';
    return;
  }
  bar.classList.remove('hidden');
  fill.style.width = Math.min(100, pct) + '%';
  if (msg) $('work-info').textContent = msg;
}

function ensureWorker() {
  if (worker || typeof Worker === 'undefined') return worker;
  try {
    worker = new Worker('/js/compute-worker.js');
  } catch (e) {
    log('Web Worker unavailable, using main-thread fallback', 'warn');
  }
  return worker;
}

function runInWorker(jobId, type, payload, onProgress) {
  return new Promise((resolve, reject) => {
    const w = ensureWorker();
    if (!w) return reject(new Error('Web Worker unsupported'));

    const onMsg = (e) => {
      const msg = e.data || {};
      if (msg.jobId !== jobId) return;
      if (msg.type === 'progress') {
        if (onProgress) onProgress(msg.progress, msg.message);
      } else if (msg.type === 'done') {
        w.removeEventListener('message', onMsg);
        w.removeEventListener('error', onErr);
        if (msg.success) resolve({ output: msg.result, computeMs: msg.computeMs });
        else reject(new Error(msg.error || 'Worker execution error'));
      }
    };
    const onErr = (err) => {
      w.removeEventListener('message', onMsg);
      w.removeEventListener('error', onErr);
      reject(new Error(err.message || 'Worker crashed'));
    };

    w.addEventListener('message', onMsg);
    w.addEventListener('error', onErr);
    w.postMessage({ jobId, type, payload, cpuLimit });
  });
}

async function runBenchmark() {
  log('Running local compute benchmark…');
  try {
    const res = await runInWorker('bench-' + Date.now(), 'benchmark', {});
    const ops = res.output?.opsPerSec || 0;
    capabilities.benchmarkOps = Math.round(ops / 10000);
    renderCaps(capabilities);
    log(`Benchmark complete: ${(ops / 1e6).toFixed(2)} M ops/sec (score ${capabilities.benchmarkOps})`, 'ok');
    if (joined && socket?.connected) {
      socket.emit('node:updateCapabilities', { benchmarkOps: capabilities.benchmarkOps });
    }
  } catch (e) {
    log('Benchmark failed: ' + e.message, 'warn');
  }
}

async function detectCapabilities() {
  log('Detecting device capabilities…');
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
  const caps = {
    cores: navigator.hardwareConcurrency || 2,
    deviceMemory: navigator.deviceMemory || null,
    memoryGB: navigator.deviceMemory || null,
    platform: navigator.platform || 'unknown',
    webgpu: false,
    wasm: typeof WebAssembly !== 'undefined',
    webWorkers: typeof Worker !== 'undefined',
    canvas: !!document.createElement('canvas').getContext,
    transformers: false,
    batteryLevel: null,
    charging: null,
    pingMs: null,
    wakeLock: 'wakeLock' in navigator,
    backgrounded: document.visibilityState === 'hidden',
    networkType: conn && conn.effectiveType ? conn.effectiveType : null,
    saveData: Boolean(conn && conn.saveData),
    screen: screen.width + 'x' + screen.height
  };

  if (caps.saveData) {
    log('Data-Saver mode detected — uncached large model downloads will be deferred', 'warn');
  }

  try {
    const t0 = performance.now();
    await fetch(API + '/api/health');
    caps.pingMs = Math.round(performance.now() - t0);
  } catch {}

  try {
    if (navigator.gpu) {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        caps.webgpu = true;
        const info = await (adapter.requestAdapterInfo ? adapter.requestAdapterInfo() : Promise.resolve({}));
        caps.gpuVendor = info.vendor || 'unknown';
      }
    }
  } catch (e) { caps.webgpuError = String(e.message || e); }

  try {
    if (navigator.getBattery) {
      const bat = await navigator.getBattery();
      caps.batteryLevel = Math.round(bat.level * 100);
      caps.charging = bat.charging;
    }
  } catch {}

  if (!caps.saveData) {
    try {
      await loadTransformers();
      caps.transformers = transformersReady;
    } catch (e) {
      log('Transformers.js loading or offline: ' + (e.message || e), 'warn');
    }
  }

  capabilities = { ...capabilities, ...caps };
  renderCaps(capabilities);
  log(`Caps · cores=${caps.cores} · WebGPU=${caps.webgpu} · WASM=${caps.wasm} · Net=${caps.networkType || 'n/a'} · Ping=${caps.pingMs ?? '?'}ms`, 'ok');
  $('btn-join').disabled = false;
  return capabilities;
}

function renderCaps(caps) {
  const el = $('caps-display');
  const netStr = caps.networkType
    ? `${caps.networkType}${caps.saveData ? ' (Data Saver)' : ''}`
    : (caps.saveData ? 'Data Saver Active' : 'n/a');
  const rows = [
    ['CPU Cores', caps.cores],
    ['Memory', caps.memoryGB ? caps.memoryGB + ' GB' : 'n/a'],
    ['WebGPU', caps.webgpu ? '✓ Available' : '✗ Not available'],
    ['WebAssembly', caps.wasm ? '✓ Kernel Ready' : '✗'],
    ['Web Workers', caps.webWorkers ? '✓ Off-thread' : '✗'],
    ['Transformers.js', caps.transformers ? '✓ Ready (Phase 3)' : (caps.saveData ? 'deferred (Data Saver)' : 'loading / fallback')],
    ['Network Latency', caps.pingMs != null ? caps.pingMs + ' ms' : 'n/a'],
    ['Network Link', netStr],
    ['Benchmark Score', caps.benchmarkOps != null ? caps.benchmarkOps + ' pts' : 'not run'],
    ['Battery', caps.batteryLevel != null ? caps.batteryLevel + '%' + (caps.charging ? ' ⚡' : '') : 'n/a'],
    ['Wake Lock API', caps.wakeLock ? '✓ Supported' : '✗ Browser throttles background tabs'],
    ['Platform', caps.platform]
  ];
  el.innerHTML = rows.map(r => (
    '<div style="display:flex;justify-content:space-between;padding:0.35rem 0;border-bottom:1px solid var(--cd-border);font-size:0.85rem;">' +
    `<span class="muted">${escapeHtml(r[0])}</span><span>${escapeHtml(r[1])}</span></div>`
  )).join('');
}

async function loadTransformers() {
  if (window.transformers) {
    transformersReady = true;
    return;
  }
  return new Promise((resolve, reject) => {
    if (document.getElementById('tf-cdn')) {
      const check = setInterval(() => {
        if (window.transformers) {
          clearInterval(check);
          transformersReady = true;
          resolve();
        }
      }, 300);
      setTimeout(() => { clearInterval(check); reject(new Error('timeout')); }, 20000);
      return;
    }
    const s = document.createElement('script');
    s.id = 'tf-cdn';
    s.type = 'module';
    s.textContent = "import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.3'; env.allowLocalModels = false; env.useBrowserCache = true; window.transformers = { pipeline, env }; window.dispatchEvent(new Event('transformers-ready'));";
    s.onerror = () => reject(new Error('CDN load failed'));
    document.head.appendChild(s);
    window.addEventListener('transformers-ready', () => {
      transformersReady = true;
      log('Transformers.js loaded from CDN', 'ok');
      if (capabilities) {
        capabilities.transformers = true;
        renderCaps(capabilities);
      }
      resolve();
    }, { once: true });
    setTimeout(() => reject(new Error('Transformers load timeout')), 25000);
  });
}

async function getPipeline(task, model) {
  const key = task + '::' + model;
  if (pipelineCache[key]) return pipelineCache[key];
  if (capabilities.saveData && !window.transformers) {
    throw new Error('Data-Saver mode enabled: skipping uncached AI model download');
  }
  await loadTransformers();
  const pipeline = window.transformers.pipeline;
  log(`Loading AI model ${model}… (first download cached in browser)`, 'warn');
  setProgress(15, `Loading AI model ${model}…`);
  const pipe = await pipeline(task, model, {
    device: capabilities.webgpu ? 'webgpu' : 'wasm',
    dtype: 'q8'
  });
  pipelineCache[key] = pipe;
  setProgress(40, 'Model ready · running inference');
  return pipe;
}

async function executeJob(job) {
  const start = performance.now();
  const payload = job.payload || {};
  let output;

  async function report(pct, msg) {
    setProgress(pct, msg);
    if (socket?.connected) {
      socket.emit('job:progress', { jobId: job.id, progress: pct, message: msg });
    } else {
      fetch(API + '/api/jobs/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: job.id, progress: pct, message: msg })
      }).catch(() => {});
    }
  }

  if (job.type === 'embedding') {
    await report(10, 'Preparing embedding pipeline…');
    const batchItems = Array.isArray(payload.items) && payload.items.length
      ? payload.items.slice(0, 32).map(item => String(item ?? ''))
      : null;
    const text = payload.text || payload.prompt || 'Infinity Mesh distributed inference';
    const model = payload.model || 'Xenova/all-MiniLM-L6-v2';

    if (batchItems) {
      try {
        const pipe = await getPipeline('feature-extraction', model);
        const results = [];
        for (let i = 0; i < batchItems.length; i++) {
          await report(Math.round(20 + ((i + 1) / batchItems.length) * 70), `Embedding batch item ${i + 1}/${batchItems.length}…`);
          const resVec = await pipe(batchItems[i], { pooling: 'mean', normalize: true });
          const data = resVec.data || resVec;
          results.push({
            index: i,
            input: batchItems[i].slice(0, 80),
            dims: data.length,
            preview: Array.from(data).slice(0, 12).map(v => Number(v.toFixed(5)))
          });
        }
        output = {
          type: 'embedding',
          batch: true,
          batchSize: batchItems.length,
          model,
          results,
          note: 'Batch Transformers.js embeddings'
        };
      } catch (e) {
        output = {
          type: 'embedding',
          batch: true,
          batchSize: batchItems.length,
          fallback: true,
          error: String(e.message || e),
          results: batchItems.map((item, i) => ({
            index: i,
            input: item.slice(0, 80),
            preview: Array.from({ length: 8 }, () => Number((Math.random() * 2 - 1).toFixed(4)))
          })),
          note: 'Batch model load failed — synthetic embedding fallback'
        };
      }
    } else {
      try {
        const pipe = await getPipeline('feature-extraction', model);
        await report(50, 'Running embedding…');
        const result = await pipe(text, { pooling: 'mean', normalize: true });
        const data = result.data || result;
        const vec = Array.from(data).slice(0, 32);
        output = {
          type: 'embedding',
          model,
          dims: data.length,
          preview: vec.map(v => Number(v.toFixed(5))),
          input: text.slice(0, 120),
          note: 'Real Transformers.js embedding'
        };
      } catch (e) {
        output = {
          type: 'embedding',
          fallback: true,
          error: String(e.message || e),
          note: 'Model load failed — synthetic embedding fallback',
          preview: Array.from({ length: 8 }, () => Number((Math.random() * 2 - 1).toFixed(4)))
        };
      }
    }
  } else if (job.type === 'classify') {
    await report(10, 'Preparing classification pipeline…');
    const batchItems = Array.isArray(payload.items) && payload.items.length
      ? payload.items.slice(0, 32).map(item => String(item ?? ''))
      : null;
    const text2 = payload.text || 'This is a great distributed computing project';
    const model2 = payload.model || 'Xenova/distilbert-base-uncased-finetuned-sst-2-english';

    if (batchItems) {
      try {
        const pipe2 = await getPipeline('sentiment-analysis', model2);
        const results = [];
        for (let i = 0; i < batchItems.length; i++) {
          await report(Math.round(20 + ((i + 1) / batchItems.length) * 70), `Classifying batch item ${i + 1}/${batchItems.length}…`);
          const r = await pipe2(batchItems[i]);
          results.push({
            index: i,
            input: batchItems[i].slice(0, 80),
            prediction: Array.isArray(r) ? r[0] : r
          });
        }
        output = {
          type: 'classify',
          batch: true,
          batchSize: batchItems.length,
          model: model2,
          results,
          note: 'Batch Transformers.js classification'
        };
      } catch (e) {
        output = {
          type: 'classify',
          batch: true,
          batchSize: batchItems.length,
          fallback: true,
          error: String(e.message || e),
          results: batchItems.map((item, i) => ({
            index: i,
            input: item.slice(0, 80),
            prediction: { label: 'POSITIVE', score: 0.5 }
          })),
          note: 'Batch fallback classification'
        };
      }
    } else {
      try {
        const pipe2 = await getPipeline('sentiment-analysis', model2);
        await report(55, 'Classifying…');
        const result2 = await pipe2(text2);
        output = {
          type: 'classify',
          model: model2,
          input: text2.slice(0, 150),
          result: Array.isArray(result2) ? result2 : [result2],
          note: 'Real Transformers.js classification'
        };
      } catch (e) {
        output = {
          type: 'classify',
          fallback: true,
          error: String(e.message || e),
          result: [{ label: 'POSITIVE', score: 0.5 }],
          note: 'Fallback classification'
        };
      }
    }
  } else if (job.type === 'image' || job.type === 'upscale' || job.type === 'video') {
    await report(20, `${job.type} pixel processing…`);
    const scale = job.type === 'upscale' ? 2 : 1;
    const srcCanvas = document.createElement('canvas');
    let srcW = Math.min(Number(payload.width) || 96, 160);
    let srcH = Math.min(Number(payload.height) || 96, 160);

    if (payload.imageDataUrl && typeof payload.imageDataUrl === 'string' && payload.imageDataUrl.startsWith('data:image/')) {
      const imgEl = await new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error('Invalid input image'));
        im.src = payload.imageDataUrl;
      });
      srcW = Math.min(imgEl.naturalWidth || 96, 160);
      srcH = Math.min(imgEl.naturalHeight || 96, 160);
      srcCanvas.width = srcW;
      srcCanvas.height = srcH;
      srcCanvas.getContext('2d').drawImage(imgEl, 0, 0, srcW, srcH);
    } else {
      srcCanvas.width = srcW;
      srcCanvas.height = srcH;
      const sCtx = srcCanvas.getContext('2d');
      const grad = sCtx.createLinearGradient(0, 0, srcW, srcH);
      grad.addColorStop(0, '#080F1D');
      grad.addColorStop(0.5, '#315D91');
      grad.addColorStop(1, '#C8A96B');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, srcW, srcH);
      sCtx.strokeStyle = 'rgba(244,243,239,0.65)';
      sCtx.lineWidth = 2;
      sCtx.beginPath();
      sCtx.arc(srcW / 2, srcH / 2, Math.min(srcW, srcH) * 0.28, 0, Math.PI * 2);
      sCtx.stroke();
    }

    await report(50, job.type === 'upscale' ? 'Running 2x bicubic/sharpen upscale…' : 'Applying convolution filter…');
    const outW = srcW * scale;
    const outH = srcH * scale;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d');
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(srcCanvas, 0, 0, outW, outH);

    // Unsharp mask / contrast enhancement pass
    const imgData = outCtx.getImageData(0, 0, outW, outH);
    const d = imgData.data;
    const copy = new Uint8ClampedArray(d);
    const w4 = outW * 4;
    for (let y = 1; y < outH - 1; y++) {
      for (let x = 1; x < outW - 1; x++) {
        const i = (y * outW + x) * 4;
        for (let c = 0; c < 3; c++) {
          const sharp = 5 * copy[i + c] - copy[i - 4 + c] - copy[i + 4 + c] - copy[i - w4 + c] - copy[i + w4 + c];
          d[i + c] = Math.min(255, Math.max(0, Math.round(copy[i + c] * 0.65 + sharp * 0.35)));
        }
      }
    }
    outCtx.putImageData(imgData, 0, 0);

    const outputImage = outCanvas.toDataURL('image/jpeg', 0.78);
    output = {
      type: job.type,
      inputSize: `${srcW}x${srcH}`,
      outputSize: `${outW}x${outH}`,
      scale,
      outputImage,
      note: job.type === 'upscale' ? '2x high-quality canvas upscale + Laplacian sharpen' : 'Canvas filter processing'
    };
  } else if (job.type === 'webgpu') {
    let gpuOutput = null;
    if (typeof navigator !== 'undefined' && navigator.gpu) {
      try {
        await report(20, 'Initializing WebGPU WGSL compute shader…');
        const adapter = await navigator.gpu.requestAdapter();
        if (adapter) {
          const device = await adapter.requestDevice();
          const size = Math.min(Number(payload.size) || 64, 256);
          const count = size * size;
          const byteSize = count * 4;
          const a = new Float32Array(count);
          const b = new Float32Array(count);
          for (let i = 0; i < count; i++) {
            a[i] = (i % 97) / 97;
            b[i] = (i % 53) / 53 + 0.1;
          }

          const uniformBuf = device.createBuffer({
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
          });
          device.queue.writeBuffer(uniformBuf, 0, new Uint32Array([size, size, size, 0]));

          const aBuf = device.createBuffer({ size: byteSize, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
          const bBuf = device.createBuffer({ size: byteSize, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
          const cBuf = device.createBuffer({ size: byteSize, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
          const readBuf = device.createBuffer({ size: byteSize, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
          device.queue.writeBuffer(aBuf, 0, a);
          device.queue.writeBuffer(bBuf, 0, b);

          const wgsl = `
            struct Dims { M: u32, N: u32, K: u32, _pad: u32 };
            @group(0) @binding(0) var<uniform> dims: Dims;
            @group(0) @binding(1) var<storage, read> A: array<f32>;
            @group(0) @binding(2) var<storage, read> B: array<f32>;
            @group(0) @binding(3) var<storage, read_write> C: array<f32>;
            @compute @workgroup_size(8, 8)
            fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
              let row = gid.x;
              let col = gid.y;
              if (row >= dims.M || col >= dims.N) { return; }
              var sum: f32 = 0.0;
              for (var k: u32 = 0u; k < dims.K; k = k + 1u) {
                sum = sum + A[row * dims.K + k] * B[k * dims.N + col];
              }
              C[row * dims.N + col] = sum;
            }
          `;
          const shaderModule = device.createShaderModule({ code: wgsl });
          const pipeline = device.createComputePipeline({
            layout: 'auto',
            compute: { module: shaderModule, entryPoint: 'main' }
          });
          const bindGroup = device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: { buffer: uniformBuf } },
              { binding: 1, resource: { buffer: aBuf } },
              { binding: 2, resource: { buffer: bBuf } },
              { binding: 3, resource: { buffer: cBuf } }
            ]
          });

          await report(60, `Dispatching WebGPU ${size}x${size} WGSL kernel…`);
          const encoder = device.createCommandEncoder();
          const pass = encoder.beginComputePass();
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, bindGroup);
          pass.dispatchWorkgroups(Math.ceil(size / 8), Math.ceil(size / 8));
          pass.end();
          encoder.copyBufferToBuffer(cBuf, 0, readBuf, 0, byteSize);
          device.queue.submit([encoder.finish()]);

          await readBuf.mapAsync(GPUMapMode.READ);
          const resArr = new Float32Array(readBuf.getMappedRange());
          let checksum = 0;
          for (let i = 0; i < resArr.length; i++) checksum += resArr[i];
          readBuf.unmap();
          uniformBuf.destroy();
          aBuf.destroy();
          bBuf.destroy();
          cBuf.destroy();
          readBuf.destroy();

          gpuOutput = {
            type: 'webgpu',
            size,
            checksum: Number(checksum.toFixed(4)),
            runtime: 'WebGPU-WGSL',
            note: 'Executed via WGSL @compute shader on GPU adapter'
          };
        }
      } catch (e) {
        log('WebGPU compute failed, falling back to Web Worker: ' + (e.message || e), 'warn');
      }
    }
    if (gpuOutput) {
      output = gpuOutput;
    } else {
      const workerRes = await runInWorker(job.id, 'cpu', payload, (pct, msg) => report(pct, msg));
      output = { ...workerRes.output, type: 'webgpu', fallback: true, runtime: 'WebWorker-Fallback' };
    }
  } else {
    // Offload CPU / WASM / llm-tiny to dedicated Web Worker
    const workerRes = await runInWorker(job.id, job.type, payload, (pct, msg) => {
      report(pct, msg);
    });
    output = workerRes.output;
  }

  const computeMs = Math.max(1, Math.round(performance.now() - start));
  await report(100, 'Done');
  return { output, computeMs };
}

async function processJob(job) {
  if (!joined || paused || currentJobId) return;
  currentJobId = job.id || job.jobId;
  job.id = currentJobId;

  setWorkStatus('busy', `Executing ${job.type} · ${job.id.slice(0, 8)}`);
  log(`Job claimed: ${job.type} · ${job.id.slice(0, 8)}`, 'warn');

  try {
    const result = await executeJob(job);
    const r = await fetch(API + '/api/jobs/result', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobId: job.id,
        nodeId,
        success: true,
        result: result.output,
        computeMs: result.computeMs
      })
    });
    const rr = await r.json();
    log(`Job ${job.id.slice(0, 8)} completed in ${result.computeMs}ms · +${rr.creditsAwarded || 0} credits`, 'ok');
    if (rr.totalCredits != null) $('my-credits').textContent = rr.totalCredits;
    if (rr.reputation != null) $('my-reputation').textContent = rr.reputation;
  } catch (err) {
    await fetch(API + '/api/jobs/result', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobId: job.id,
        nodeId,
        success: false,
        error: String(err.message || err),
        computeMs: 0
      })
    }).catch(() => {});
    log('Job failed: ' + err.message, 'err');
  } finally {
    currentJobId = null;
    if (joined && !paused) setWorkStatus('online', 'Ready for next job');
    else if (paused) setWorkStatus('paused', 'Paused by volunteer');
    setTimeout(() => setProgress(0), 900);
    refreshContributionHistory().catch(() => {});
  }
}

async function claimAndRun() {
  if (!joined || paused || !nodeId || currentJobId) return;
  try {
    const res = await fetch(API + '/api/jobs/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodeId })
    });
    const data = await res.json();
    if (data.job) await processJob(data.job);
  } catch {}
}

const peerConnections = new Map();

function reportP2PStatus() {
  if (!socket?.connected) return;
  const openPeers = [];
  for (const [peerId, entry] of peerConnections) {
    if (entry.channel && entry.channel.readyState === 'open') {
      openPeers.push(peerId);
    }
  }
  socket.emit('node:p2p-status', { peers: openPeers });
}

function createPeerConnection(peerId, initiator) {
  if (typeof RTCPeerConnection === 'undefined' || peerConnections.has(peerId)) return null;
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
  const entry = { pc, channel: null };
  peerConnections.set(peerId, entry);

  const wireChannel = (dc) => {
    entry.channel = dc;
    dc.onopen = () => {
      log(`WebRTC P2P link open with ${peerId.slice(0, 8)}`, 'ok');
      reportP2PStatus();
      dc.send(JSON.stringify({ type: 'ping', from: nodeId, t: Date.now() }));
    };
    dc.onclose = () => reportP2PStatus();
  };

  if (initiator) {
    wireChannel(pc.createDataChannel('infinity-mesh'));
  } else {
    pc.ondatachannel = (ev) => wireChannel(ev.channel);
  }

  pc.onicecandidate = (ev) => {
    if (ev.candidate && socket?.connected) {
      socket.emit('webrtc:ice', { targetNodeId: peerId, candidate: ev.candidate });
    }
  };

  if (initiator) {
    pc.createOffer()
      .then(offer => pc.setLocalDescription(offer).then(() => offer))
      .then(offer => socket?.emit('webrtc:offer', { targetNodeId: peerId, offer }))
      .catch(() => {});
  }
  return entry;
}

function closeAllPeers() {
  for (const [, entry] of peerConnections) {
    try { entry.channel?.close(); } catch {}
    try { entry.pc?.close(); } catch {}
  }
  peerConnections.clear();
}

function connectSocket() {
  if (typeof io === 'undefined' || socket) return;
  socket = io(API, { transports: ['websocket', 'polling'] });
  socket.on('connect', () => {
    if (joined && nodeId) {
      socket.emit('node:register', {
        nodeId,
        name: $('node-name').value.trim() || undefined,
        capabilities: buildPayloadCaps()
      });
    }
  });
  socket.on('job:assign', (job) => {
    processJob(job);
  });
  socket.on('webrtc:peers', (data) => {
    (data?.peers || []).slice(0, 4).forEach(peerId => createPeerConnection(peerId, true));
  });
  socket.on('webrtc:offer', async ({ fromNodeId, offer }) => {
    const entry = createPeerConnection(fromNodeId, false) || peerConnections.get(fromNodeId);
    if (!entry) return;
    try {
      await entry.pc.setRemoteDescription(offer);
      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      socket.emit('webrtc:answer', { targetNodeId: fromNodeId, answer });
    } catch {}
  });
  socket.on('webrtc:answer', async ({ fromNodeId, answer }) => {
    const entry = peerConnections.get(fromNodeId);
    if (entry && answer) {
      try { await entry.pc.setRemoteDescription(answer); } catch {}
    }
  });
  socket.on('webrtc:ice', async ({ fromNodeId, candidate }) => {
    const entry = peerConnections.get(fromNodeId);
    if (entry && candidate) {
      try { await entry.pc.addIceCandidate(candidate); } catch {}
    }
  });
}

function buildPayloadCaps() {
  return {
    ...capabilities,
    cpuLimit,
    minBattery,
    allowedTypes: getAllowedTypes()
  };
}

function updateLifecycleButtons() {
  $('btn-join').classList.toggle('hidden', joined);
  $('btn-detect').classList.toggle('hidden', joined);
  $('btn-pause').classList.toggle('hidden', !joined || paused);
  $('btn-resume').classList.toggle('hidden', !joined || !paused);
  $('btn-stop').classList.toggle('hidden', !joined);
  $('btn-leave').classList.toggle('hidden', !joined);
}

async function register() {
  const name = $('node-name').value.trim() || undefined;
  const res = await fetch(API + '/api/nodes/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nodeId,
      name,
      capabilities: buildPayloadCaps()
    })
  });
  const data = await res.json();
  nodeId = data.nodeId;
  localStorage.setItem('im_node_id', nodeId);
  $('my-credits').textContent = data.credits || 0;
  if (data.reputation != null) $('my-reputation').textContent = data.reputation;
  log(`Registered ${nodeId.slice(0, 8)}… · ${data.message}`, 'ok');
  setWorkStatus('online', 'Ready · listening for compute tasks');
  connectSocket();
  updateLifecycleButtons();
  refreshContributionHistory().catch(() => {});
}

function renderContributionHistory(data) {
  const summaryEl = $('history-summary');
  const badgesEl = $('history-badges');
  const container = $('history-container');
  if (!summaryEl || !container || !data) return;

  const rate = data.successRate != null ? `${data.successRate}%` : 'n/a';
  summaryEl.textContent = `Completed: ${data.successCount || 0} · Failed: ${data.failCount || 0} · Success Rate: ${rate} · Total Compute: ${data.totalComputeMs || 0} ms`;

  if (badgesEl) {
    const badges = Array.isArray(data.badges) ? data.badges : [];
    badgesEl.innerHTML = badges.length
      ? badges.map(b => `<span class="badge badge-busy">${escapeHtml(typeof b === 'string' ? b : b.label || '')}</span>`).join('')
      : '<span class="muted" style="font-size:0.75rem;">No verified achievement badges earned yet.</span>';
  }

  const rows = Array.isArray(data.history) ? data.history : [];
  if (rows.length === 0) {
    container.innerHTML = '<p class="muted" style="font-size:0.85rem;">No completed or retried jobs on this node yet.</p>';
    return;
  }

  container.innerHTML =
    '<table><thead><tr><th>Job ID</th><th>Type</th><th>Status</th><th>Compute</th><th>Credits</th><th>Time</th></tr></thead><tbody>' +
    rows.slice(0, 15).map(item => {
      const badge = item.status === 'completed' ? 'badge-completed'
        : item.status === 'retried' ? 'badge-pending'
          : 'badge-failed';
      const timeStr = item.t ? new Date(item.t).toLocaleTimeString() : '—';
      const roleNote = item.quorumRole ? ` (${item.quorumRole})` : '';
      return '<tr>' +
        `<td style="font-family:var(--cd-label);">${escapeHtml(String(item.jobId || '').slice(0, 8))}</td>` +
        `<td>${escapeHtml(item.type || '')}</td>` +
        `<td><span class="badge ${badge}">${escapeHtml(String(item.status || '') + roleNote)}</span></td>` +
        `<td>${Number(item.computeMs || 0)} ms</td>` +
        `<td style="color:var(--cd-gold);">+${Number(item.creditsAwarded || 0)}</td>` +
        `<td class="muted">${escapeHtml(timeStr)}</td>` +
        '</tr>';
    }).join('') +
    '</tbody></table>';
}

async function refreshContributionHistory() {
  if (!nodeId) return;
  try {
    const res = await fetch(`${API}/api/nodes/${encodeURIComponent(nodeId)}/history`);
    if (!res.ok) return;
    const data = await res.json();
    if (data.credits != null) $('my-credits').textContent = data.credits;
    if (data.reputation != null) $('my-reputation').textContent = data.reputation;
    renderContributionHistory(data);
  } catch {}
}

function startLoops() {
  if (pollTimer) clearInterval(pollTimer);
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  pollTimer = setInterval(claimAndRun, 2500);
  heartbeatTimer = setInterval(async () => {
    if (!joined || !nodeId) return;
    try {
      if (navigator.getBattery) {
        const bat = await navigator.getBattery();
        capabilities.batteryLevel = Math.round(bat.level * 100);
        capabilities.charging = bat.charging;
        if (minBattery > 0 && !bat.charging && capabilities.batteryLevel < minBattery && !paused) {
          pauseComputing(`Auto-paused: battery ${capabilities.batteryLevel}% < ${minBattery}%`);
        }
      }
      const t0 = performance.now();
      await fetch(API + '/api/nodes/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nodeId,
          capabilities: buildPayloadCaps(),
          status: currentJobId ? 'busy' : (paused ? 'paused' : 'online')
        })
      });
      capabilities.pingMs = Math.round(performance.now() - t0);
    } catch {}
  }, 10000);
}

async function acquireWakeLock() {
  if (!('wakeLock' in navigator) || wakeLockSentinel) return;
  try {
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    wakeLockSentinel.addEventListener('release', () => { wakeLockSentinel = null; });
    log('Screen Wake Lock active while computing', 'ok');
  } catch {}
}

async function releaseWakeLock() {
  if (!wakeLockSentinel) return;
  try { await wakeLockSentinel.release(); } catch {}
  wakeLockSentinel = null;
}

function joinSwarm() {
  if (!capabilities.cores) {
    log('Detect capabilities first', 'warn');
    return;
  }
  joined = true;
  paused = false;
  acquireWakeLock();
  register().then(startLoops).catch(e => {
    joined = false;
    releaseWakeLock();
    updateLifecycleButtons();
    log('Register failed: ' + e.message, 'err');
  });
}

function pauseComputing(reason) {
  paused = true;
  releaseWakeLock();
  setWorkStatus('paused', reason || 'Paused by volunteer');
  updateLifecycleButtons();
  log(reason || 'Computing paused. Current node remains connected.', 'warn');
  if (socket?.connected) socket.emit('node:pause');
  if (nodeId) {
    fetch(API + '/api/nodes/heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodeId, status: 'paused' })
    }).catch(() => {});
  }
}

function resumeComputing() {
  paused = false;
  acquireWakeLock();
  setWorkStatus('online', 'Resumed · listening for jobs');
  updateLifecycleButtons();
  log('Computing resumed.', 'ok');
  if (socket?.connected) socket.emit('node:resume');
  if (nodeId) {
    fetch(API + '/api/nodes/heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodeId, status: 'online' })
    }).catch(() => {});
  }
  claimAndRun();
}

async function stopAndLeave(msg) {
  joined = false;
  paused = false;
  releaseWakeLock();
  if (pollTimer) clearInterval(pollTimer);
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  currentJobId = null;
  if (nodeId) {
    await fetch(API + '/api/nodes/leave', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodeId })
    }).catch(() => {});
  }
  closeAllPeers();
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  setWorkStatus('offline', msg || 'Stopped · offline');
  updateLifecycleButtons();
  setProgress(0);
  log(msg || 'Stopped computing and disconnected cleanly.', 'warn');
}

document.addEventListener('visibilitychange', () => {
  const hidden = document.visibilityState === 'hidden';
  capabilities.backgrounded = hidden;
  if (joined && !paused) {
    if (hidden) {
      log('Tab backgrounded — mobile/desktop OS may throttle background workers', 'warn');
    } else {
      acquireWakeLock();
    }
    if (socket?.connected) socket.emit('node:updateCapabilities', { backgrounded: hidden });
  }
});

$('cpu-limit').addEventListener('input', (e) => {
  cpuLimit = Number(e.target.value);
  $('cpu-limit-val').textContent = cpuLimit + '%';
});
$('min-battery').addEventListener('change', (e) => {
  minBattery = Number(e.target.value);
});
$('btn-detect').addEventListener('click', () => detectCapabilities());
$('btn-benchmark').addEventListener('click', () => runBenchmark());
$('btn-join').addEventListener('click', () => joinSwarm());
$('btn-pause').addEventListener('click', () => pauseComputing());
$('btn-resume').addEventListener('click', () => resumeComputing());
$('btn-stop').addEventListener('click', () => stopAndLeave('Computing stopped by volunteer'));
$('btn-leave').addEventListener('click', () => stopAndLeave('Left the Infinity Mesh network'));
$('btn-refresh-history')?.addEventListener('click', () => refreshContributionHistory());

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

function initCelestialProgress() {
  const bar = $('celestial-progress');
  if (!bar) return;
  const update = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const pct = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    bar.style.transform = `scaleX(${pct.toFixed(4)})`;
  };
  window.addEventListener('scroll', update, { passive: true });
  update();
}

log('Volunteer node ready · Cloud Dynasty', 'ok');
initCelestialProgress();
detectCapabilities().catch(() => {});
if (nodeId) refreshContributionHistory().catch(() => {});
