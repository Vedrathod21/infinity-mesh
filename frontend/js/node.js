/**
 * Infinity Mesh — Volunteer Node Client  (Phase 2 + 3)
 * Cloud Dynasty Edition
 *
 * Phase 2: improved polling claim loop, progress reporting, heartbeat
 * Phase 3: Transformers.js (CDN) for real embedding / classification jobs
 */

const API = window.location.origin;
let nodeId = localStorage.getItem('im_node_id') || null;
let capabilities = {};
let joined = false;
let currentJobId = null;
let cpuLimit = 50;
let pollTimer = null;
let heartbeatTimer = null;
let transformersReady = false;
let pipelineCache = {};

const $ = id => document.getElementById(id);

function log(msg, type = 'info') {
  const el = $('node-log');
  if (!el) return;
  const time = new Date().toLocaleTimeString();
  const cls = type === 'ok' ? 'log-ok' : type === 'err' ? 'log-err' : type === 'warn' ? 'log-warn' : '';
  el.innerHTML = `<div class="log-entry"><span class="log-time">${time}</span><span class="${cls}">${msg}</span></div>` + el.innerHTML;
}

function setWorkStatus(status, text) {
  const badge = $('work-status');
  const info = $('work-info');
  badge.className = 'badge ' + (status === 'busy' ? 'badge-busy' : status === 'online' ? 'badge-online' : 'badge-offline');
  badge.textContent = status === 'busy' ? 'Working' : status === 'online' ? 'Ready' : 'Idle';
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

async function detectCapabilities() {
  log('Detecting device capabilities…');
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
    screen: screen.width + 'x' + screen.height
  };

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

  try {
    await loadTransformers();
    caps.transformers = transformersReady;
  } catch (e) {
    log('Transformers.js not yet available: ' + (e.message || e), 'warn');
  }

  capabilities = caps;
  renderCaps(caps);
  log('Caps · cores=' + caps.cores + ' · WebGPU=' + caps.webgpu + ' · Transformers=' + caps.transformers, 'ok');
  $('btn-join').disabled = false;
  return caps;
}

function renderCaps(caps) {
  const el = $('caps-display');
  const rows = [
    ['CPU Cores', caps.cores],
    ['Memory', caps.memoryGB ? caps.memoryGB + ' GB' : 'n/a'],
    ['WebGPU', caps.webgpu ? '✓ Available' : '✗ Not available'],
    ['WebAssembly', caps.wasm ? '✓' : '✗'],
    ['Transformers.js', caps.transformers ? '✓ Ready (Phase 3)' : 'loading / fallback'],
    ['Battery', caps.batteryLevel != null ? caps.batteryLevel + '%' + (caps.charging ? ' ⚡' : '') : 'n/a'],
    ['Platform', caps.platform]
  ];
  el.innerHTML = rows.map(function(r) {
    return '<div style="display:flex;justify-content:space-between;padding:0.35rem 0;border-bottom:1px solid var(--cd-border);font-size:0.85rem;"><span class="muted">' + r[0] + '</span><span>' + r[1] + '</span></div>';
  }).join('');
}

async function loadTransformers() {
  if (window.transformers) {
    transformersReady = true;
    return;
  }
  return new Promise(function(resolve, reject) {
    if (document.getElementById('tf-cdn')) {
      var check = setInterval(function() {
        if (window.transformers) {
          clearInterval(check);
          transformersReady = true;
          resolve();
        }
      }, 300);
      setTimeout(function() { clearInterval(check); reject(new Error('timeout')); }, 20000);
      return;
    }
    var s = document.createElement('script');
    s.id = 'tf-cdn';
    s.type = 'module';
    s.textContent = "import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.3'; env.allowLocalModels = false; env.useBrowserCache = true; window.transformers = { pipeline: pipeline, env: env }; window.dispatchEvent(new Event('transformers-ready'));";
    s.onerror = function() { reject(new Error('CDN load failed')); };
    document.head.appendChild(s);
    window.addEventListener('transformers-ready', function() {
      transformersReady = true;
      log('Transformers.js loaded from CDN (Phase 3)', 'ok');
      if (capabilities) {
        capabilities.transformers = true;
        renderCaps(capabilities);
      }
      resolve();
    }, { once: true });
    setTimeout(function() { reject(new Error('Transformers load timeout')); }, 25000);
  });
}

async function getPipeline(task, model) {
  var key = task + '::' + model;
  if (pipelineCache[key]) return pipelineCache[key];
  await loadTransformers();
  var pipeline = window.transformers.pipeline;
  log('Loading model ' + model + ' for ' + task + '… (first time may take 10-40s)', 'warn');
  setProgress(15, 'Loading AI model ' + model + '…');
  var pipe = await pipeline(task, model, {
    device: capabilities.webgpu ? 'webgpu' : 'wasm',
    dtype: 'q8'
  });
  pipelineCache[key] = pipe;
  setProgress(40, 'Model ready · running inference');
  return pipe;
}

async function executeJob(job) {
  var start = performance.now();
  var payload = job.payload || {};
  var output;

  async function report(pct, msg) {
    setProgress(pct, msg);
    try {
      await fetch(API + '/api/jobs/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: job.id, progress: pct, message: msg })
      });
    } catch (e) {}
  }

  if (job.type === 'embedding') {
    await report(10, 'Preparing embedding pipeline…');
    var text = payload.text || payload.prompt || 'Infinity Mesh distributed inference';
    var model = payload.model || 'Xenova/all-MiniLM-L6-v2';
    try {
      var pipe = await getPipeline('feature-extraction', model);
      await report(50, 'Running embedding…');
      var result = await pipe(text, { pooling: 'mean', normalize: true });
      var data = result.data || result;
      var vec = Array.from(data).slice(0, 32);
      output = {
        type: 'embedding',
        model: model,
        dims: data.length,
        preview: vec.map(function(v) { return Number(v.toFixed(5)); }),
        input: text.slice(0, 120),
        note: 'Real Transformers.js embedding (Phase 3)'
      };
    } catch (e) {
      output = {
        type: 'embedding',
        fallback: true,
        error: String(e.message || e),
        note: 'Model load failed — synthetic embedding used',
        preview: Array.from({ length: 8 }, function() { return Math.random() * 2 - 1; })
      };
    }
  } else if (job.type === 'classify') {
    await report(10, 'Preparing classification pipeline…');
    var text2 = payload.text || 'This is a great distributed computing project';
    var model2 = payload.model || 'Xenova/distilbert-base-uncased-finetuned-sst-2-english';
    try {
      var pipe2 = await getPipeline('sentiment-analysis', model2);
      await report(55, 'Classifying…');
      var result2 = await pipe2(text2);
      output = {
        type: 'classify',
        model: model2,
        input: text2.slice(0, 150),
        result: Array.isArray(result2) ? result2 : [result2],
        note: 'Real Transformers.js classification (Phase 3)'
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
  } else if (job.type === 'image' || job.type === 'upscale') {
    await report(20, 'Image processing…');
    var canvas = document.createElement('canvas');
    var w = Math.min(payload.width || 160, 256);
    var h = Math.min(payload.height || 160, 256);
    canvas.width = w; canvas.height = h;
    var ctx = canvas.getContext('2d');
    var img = ctx.createImageData(w, h);
    for (var i = 0; i < img.data.length; i += 4) {
      img.data[i] = (i * 37) % 255;
      img.data[i+1] = (i * 59) % 255;
      img.data[i+2] = (i * 83) % 255;
      img.data[i+3] = 255;
    }
    var passes = job.type === 'upscale' ? 5 : 3;
    for (var pass = 0; pass < passes; pass++) {
      await report(30 + pass * 12, 'Filter pass ' + (pass + 1) + '…');
      for (var y = 1; y < h - 1; y++) {
        for (var x = 1; x < w - 1; x++) {
          var idx = (y * w + x) * 4;
          img.data[idx] = (img.data[idx] + img.data[idx-4] + img.data[idx+4]) / 3;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    output = {
      type: job.type,
      width: w, height: h,
      passes: passes,
      sample: canvas.toDataURL('image/jpeg', 0.4).slice(0, 48) + '…',
      note: 'Canvas image processing proxy'
    };
  } else {
    await report(15, 'CPU workload…');
    var size = Math.min(Number(payload.size) || 64, 384);
    var iterations = Math.min(Number(payload.iterations) || 2, 8);
    var a = new Float64Array(size * size);
    var b = new Float64Array(size * size);
    var c = new Float64Array(size * size);
    for (var ii = 0; ii < a.length; ii++) { a[ii] = Math.random(); b[ii] = Math.random(); }
    for (var iter = 0; iter < iterations; iter++) {
      await report(20 + (iter / iterations) * 60, 'Matrix iter ' + (iter + 1) + '/' + iterations);
      for (var i2 = 0; i2 < size; i2++) {
        for (var j = 0; j < size; j++) {
          var sum = 0;
          for (var k = 0; k < size; k++) sum += a[i2 * size + k] * b[k * size + j];
          c[i2 * size + j] = sum;
        }
      }
      if (cpuLimit < 90) await new Promise(function(r) { setTimeout(r, 4); });
    }
    var checksum = 0;
    for (var ci = 0; ci < c.length; ci++) checksum += c[ci];
    output = {
      type: job.type,
      size: size, iterations: iterations,
      checksum: Number(checksum.toFixed(4)),
      note: 'Dense matrix compute on volunteer node'
    };
  }

  var computeMs = Math.round(performance.now() - start);
  await report(100, 'Done');
  return { output: output, computeMs: computeMs };
}

async function claimAndRun() {
  if (!joined || !nodeId || currentJobId) return;
  try {
    var res = await fetch(API + '/api/jobs/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodeId: nodeId })
    });
    var data = await res.json();
    if (!data.job) return;

    var job = data.job;
    currentJobId = job.id;
    setWorkStatus('busy', 'Executing ' + job.type + ' · ' + job.id.slice(0, 8));
    log('Job claimed: ' + job.type + ' · ' + job.id.slice(0, 8), 'warn');

    try {
      var result = await executeJob(job);
      var r = await fetch(API + '/api/jobs/result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: job.id,
          nodeId: nodeId,
          success: true,
          result: result.output,
          computeMs: result.computeMs
        })
      });
      var rr = await r.json();
      log('Job ' + job.id.slice(0, 8) + ' completed in ' + result.computeMs + 'ms · +' + (rr.creditsAwarded || 0) + ' credits', 'ok');
      if (rr.totalCredits != null) $('my-credits').textContent = rr.totalCredits;
    } catch (err) {
      await fetch(API + '/api/jobs/result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: job.id, nodeId: nodeId, success: false,
          error: String(err.message || err), computeMs: 0
        })
      });
      log('Job failed: ' + err.message, 'err');
    } finally {
      currentJobId = null;
      setWorkStatus('online', 'Ready for next job');
      setTimeout(function() { setProgress(0); }, 900);
    }
  } catch (e) {}
}

async function register() {
  var name = $('node-name').value.trim() || undefined;
  var res = await fetch(API + '/api/nodes/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nodeId: nodeId,
      name: name,
      capabilities: Object.assign({}, capabilities, { cpuLimit: cpuLimit })
    })
  });
  var data = await res.json();
  nodeId = data.nodeId;
  localStorage.setItem('im_node_id', nodeId);
  $('my-credits').textContent = data.credits || 0;
  log('Registered ' + nodeId.slice(0, 8) + '… · ' + data.message, 'ok');
  setWorkStatus('online', 'Ready · polling for jobs');
  $('btn-join').classList.add('hidden');
  $('btn-detect').classList.add('hidden');
  $('btn-leave').classList.remove('hidden');
}

function startLoops() {
  if (pollTimer) clearInterval(pollTimer);
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  pollTimer = setInterval(claimAndRun, 2500);
  heartbeatTimer = setInterval(async function() {
    if (!joined || !nodeId) return;
    try {
      await fetch(API + '/api/nodes/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nodeId: nodeId,
          capabilities: Object.assign({}, capabilities, { cpuLimit: cpuLimit }),
          status: currentJobId ? 'busy' : 'online'
        })
      });
    } catch (e) {}
  }, 10000);
}

function joinSwarm() {
  if (!capabilities.cores) {
    log('Detect capabilities first', 'warn');
    return;
  }
  joined = true;
  register().then(startLoops).catch(function(e) { log('Register failed: ' + e.message, 'err'); });
}

function leaveSwarm() {
  joined = false;
  if (pollTimer) clearInterval(pollTimer);
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  currentJobId = null;
  setWorkStatus('offline', 'Left the swarm');
  $('btn-join').classList.remove('hidden');
  $('btn-detect').classList.remove('hidden');
  $('btn-leave').classList.add('hidden');
  setProgress(0);
  log('Left the swarm. All work stopped.', 'warn');
}

$('cpu-limit').addEventListener('input', function(e) {
  cpuLimit = Number(e.target.value);
  $('cpu-limit-val').textContent = cpuLimit + '%';
});
$('btn-detect').addEventListener('click', function() { detectCapabilities(); });
$('btn-join').addEventListener('click', function() { joinSwarm(); });
$('btn-leave').addEventListener('click', function() { leaveSwarm(); });

log('Volunteer node ready · Phase 2+3 · Cloud Dynasty', 'ok');
detectCapabilities().catch(function() {});
