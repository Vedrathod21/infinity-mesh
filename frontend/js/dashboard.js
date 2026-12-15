/**
 * Infinity Mesh — Control Center (Phases 1–7)
 * Cloud Dynasty Edition
 */

const API = window.location.origin;
const jobHistory = [];
let socket = null;
let inspectedJobId = null;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function log(msg, type = 'info') {
  const el = document.getElementById('system-log');
  if (!el) return;
  const time = new Date().toLocaleTimeString();
  const cls = type === 'ok' ? 'log-ok' : type === 'err' ? 'log-err' : type === 'warn' ? 'log-warn' : '';
  el.innerHTML = `<div class="log-entry"><span class="log-time">${escapeHtml(time)}</span><span class="${cls}">${escapeHtml(msg)}</span></div>` + el.innerHTML;
}

function updateStats(stats) {
  if (!stats) return;
  document.getElementById('stat-nodes').textContent = stats.onlineNodes || 0;
  document.getElementById('stat-jobs').textContent = stats.activeJobs || 0;
  document.getElementById('stat-completed').textContent = stats.completedJobs || 0;
  document.getElementById('stat-credits').textContent = stats.totalCredits || 0;
}

function renderNodes(nodes) {
  const list = document.getElementById('node-list');
  if (!nodes || nodes.length === 0) {
    list.innerHTML = '<p class="muted" style="font-size:0.85rem;">Waiting for volunteer nodes…</p>';
    return;
  }
  list.innerHTML = nodes.map(n => {
    const badge = n.status === 'online' ? 'badge-online'
      : n.status === 'busy' ? 'badge-busy'
        : n.status === 'paused' ? 'badge-pending'
          : 'badge-offline';
    const caps = n.capabilities || {};
    const parts = [];
    if (caps.transformers) parts.push('AI');
    if (caps.webgpu) parts.push('WebGPU');
    if (caps.wasm) parts.push('WASM');
    if (caps.cores) parts.push(caps.cores + 'c');
    if (caps.memoryGB) parts.push('~' + caps.memoryGB + 'GB');
    if (caps.pingMs != null) parts.push(caps.pingMs + 'ms');
    const capStr = parts.join(' · ') || 'basic';
    const repStr = n.reputation != null ? ` · rep ${n.reputation}` : '';
    return '<div class="node-card" style="border-bottom:1px solid var(--cd-border);">' +
      `<div class="node-info"><div class="node-name">${escapeHtml(n.name || n.id.slice(0, 8))}</div>` +
      `<div class="node-meta">${escapeHtml(capStr)} · ${Number(n.credits || 0)} credits${escapeHtml(repStr)}</div></div>` +
      `<span class="badge ${badge}">${escapeHtml(n.status)}</span></div>`;
  }).join('');
}

async function inspectJob(jobId) {
  try {
    const job = await fetch(`${API}/api/jobs/${encodeURIComponent(jobId)}`).then(r => r.json());
    inspectedJobId = job.id || jobId;
    const box = document.getElementById('job-inspector');
    const title = document.getElementById('inspector-title');
    const body = document.getElementById('inspector-body');
    const img = document.getElementById('inspector-image');
    const cancelBtn = document.getElementById('inspector-cancel');
    title.textContent = `${job.type} · ${job.id.slice(0, 8)} (${job.status})`;
    if (cancelBtn) {
      const canCancel = ['pending', 'running', 'partitioned'].includes(job.status);
      cancelBtn.classList.toggle('hidden', !canCancel);
    }

    const resultCopy = job.result && typeof job.result === 'object' ? { ...job.result } : job.result;
    if (resultCopy && typeof resultCopy.outputImage === 'string' && resultCopy.outputImage.startsWith('data:image/')) {
      img.src = resultCopy.outputImage;
      img.classList.remove('hidden');
      resultCopy.outputImage = `[Rendered Preview (${resultCopy.outputImage.length} chars)]`;
    } else {
      img.classList.add('hidden');
      img.removeAttribute('src');
    }

    body.textContent = JSON.stringify({
      id: job.id,
      type: job.type,
      status: job.status,
      quorum: job.quorum || 1,
      quorumConsensus: job.quorumConsensus || null,
      webhookStatus: job.webhookStatus || null,
      computeMs: job.computeMs,
      creditsAwarded: job.creditsAwarded,
      attempt: job.attempt,
      fraudSignals: job.fraudSignals,
      result: resultCopy,
      error: job.error
    }, null, 2);
    box.classList.remove('hidden');
  } catch (e) {
    log('Could not load job details: ' + e.message, 'err');
  }
}

function renderJobs() {
  const el = document.getElementById('job-list');
  if (jobHistory.length === 0) {
    el.innerHTML = '<p class="muted" style="font-size:0.85rem;">No jobs yet.</p>';
    return;
  }
  el.innerHTML = jobHistory.slice(0, 20).map(j => {
    const badge = j.status === 'completed' ? 'badge-completed'
      : j.status === 'failed' ? 'badge-failed'
        : j.status === 'running' ? 'badge-busy'
          : 'badge-pending';
    const fraudNote = Array.isArray(j.fraudSignals) && j.fraudSignals.length ? ` · ⚠ ${j.fraudSignals.length} signal` : '';
    const quorumNote = (j.quorum || 1) > 1 ? ` · quorum ${j.quorum}x` : '';
    const sub = j.creditsAwarded ? `+${j.creditsAwarded} credits` : j.status;
    const prog = j.progress && j.status === 'running' ? ` · ${j.progress}%` : '';
    return `<div class="job-row" data-job-id="${escapeHtml(j.id)}" style="display:flex;justify-content:space-between;align-items:center;padding:0.6rem 0.25rem;border-bottom:1px solid var(--cd-border);cursor:pointer;">` +
      `<div><div style="font-size:0.85rem;color:var(--cd-ivory);">${escapeHtml(j.type)} · <span class="muted">${escapeHtml(j.id.slice(0, 8))}</span></div>` +
      `<div class="node-meta">${escapeHtml(sub + prog + quorumNote + fraudNote)}</div></div>` +
      `<span class="badge ${badge}">${escapeHtml(j.status)}</span></div>`;
  }).join('');

  el.querySelectorAll('.job-row').forEach(row => {
    row.addEventListener('click', () => inspectJob(row.dataset.jobId));
  });
}

function renderAnalytics(data) {
  if (!data) return;
  const sumEl = document.getElementById('analytics-summary');
  const lbEl = document.getElementById('leaderboard-list');
  const caps = data.capabilitiesSummary || {};

  sumEl.innerHTML = [
    ['Job Success Rate', `${data.successRate ?? 100}%`],
    ['Avg Compute Latency', `${data.avgComputeMs ?? 0} ms`],
    ['Avg Node Reputation', `${data.stats?.avgReputation ?? 0} / 100`],
    ['Total Online Cores', `${caps.totalCores ?? 0} cores`],
    ['AI-Capable Nodes', `${caps.aiNodes ?? 0}`],
    ['WebGPU-Capable Nodes', `${caps.webgpuNodes ?? 0}`],
    ['WASM-Capable Nodes', `${caps.wasmNodes ?? 0}`]
  ].map(([k, v]) => (
    '<div style="display:flex;justify-content:space-between;padding:0.4rem 0;border-bottom:1px solid var(--cd-border);">' +
    `<span class="muted">${escapeHtml(k)}</span><span style="color:var(--cd-ivory);font-family:var(--cd-label);">${escapeHtml(v)}</span></div>`
  )).join('');

  const top = data.topNodes || [];
  if (top.length === 0) {
    lbEl.innerHTML = '<p class="muted" style="font-size:0.85rem;">No contributor nodes registered yet.</p>';
  } else {
    lbEl.innerHTML = top.map((n, idx) => (
      '<div style="display:flex;justify-content:space-between;align-items:center;padding:0.45rem 0;border-bottom:1px solid var(--cd-border);">' +
      `<span><span class="gold">#${idx + 1}</span> ${escapeHtml(n.name || n.id.slice(0, 8))} <span class="muted" style="font-size:0.75rem;">(rep ${n.reputation})</span></span>` +
      `<span style="font-family:var(--cd-label);color:var(--cd-gold);">${Number(n.credits || 0)} cr</span></div>`
    )).join('');
  }
}

function renderTelemetryChart(samples) {
  const svg = document.getElementById('analytics-chart');
  const meta = document.getElementById('analytics-chart-meta');
  if (!svg || !Array.isArray(samples) || samples.length === 0) return;

  const last = samples[samples.length - 1];
  if (meta) {
    meta.textContent = `${samples.length} real samples · Completed: ${last.completedJobs} · Avg: ${last.avgComputeMs} ms`;
  }
  if (samples.length < 2) {
    svg.innerHTML = `<text x="320" y="64" fill="#929CAB" font-size="12" text-anchor="middle">1 sample recorded (${last.completedJobs} completed) — waiting for next event…</text>`;
    return;
  }

  const w = 640, h = 120, pad = 14;
  const maxDone = Math.max(1, ...samples.map(s => s.completedJobs || 0));
  const maxMs = Math.max(100, ...samples.map(s => s.avgComputeMs || 0));
  const stepX = (w - pad * 2) / Math.max(1, samples.length - 1);

  const donePts = samples.map((s, i) => {
    const x = pad + i * stepX;
    const y = h - pad - ((s.completedJobs || 0) / maxDone) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  const msPts = samples.map((s, i) => {
    const x = pad + i * stepX;
    const y = h - pad - ((s.avgComputeMs || 0) / maxMs) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  svg.innerHTML =
    `<polyline fill="none" stroke="#C8A96B" stroke-width="2" points="${donePts}" />` +
    `<polyline fill="none" stroke="#315D91" stroke-width="1.5" stroke-dasharray="4 3" points="${msPts}" />` +
    `<text x="16" y="16" fill="#C8A96B" font-size="10">Completed Jobs (max ${maxDone})</text>` +
    `<text x="190" y="16" fill="#315D91" font-size="10">Avg Compute Latency (max ${maxMs}ms)</text>`;
}

async function submitJob(type, payload, extra = {}) {
  try {
    const res = await fetch(API + '/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, payload, timeoutMs: 120000, ...extra })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Submit failed');
    jobHistory.unshift({
      id: data.jobId,
      type,
      status: data.status === 'partitioned' ? 'running' : (data.distributed ? 'running' : 'pending'),
      creditsAwarded: 0,
      progress: 0
    });
    renderJobs();
    log(`Job ${data.jobId.slice(0, 8)} submitted (${type}) — ${data.distributed ? 'assigned' : 'queued'}`, 'ok');
    return data;
  } catch (err) {
    log('Submit error: ' + err.message, 'err');
    throw err;
  }
}

async function refresh() {
  try {
    const s = await fetch(API + '/api/stats').then(r => r.json());
    updateStats(s);
  } catch {}
  try {
    const nodes = await fetch(API + '/api/nodes').then(r => r.json());
    renderNodes(nodes);
  } catch {}
  try {
    const recent = await fetch(API + '/api/jobs/recent').then(r => r.json());
    if (Array.isArray(recent)) {
      recent.forEach(j => {
        const existing = jobHistory.find(h => h.id === j.id);
        if (existing) {
          Object.assign(existing, j);
        } else {
          jobHistory.push(j);
        }
      });
      renderJobs();
    }
  } catch {}
  try {
    const analytics = await fetch(API + '/api/analytics').then(r => r.json());
    renderAnalytics(analytics);
  } catch {}
  try {
    const hist = await fetch(API + '/api/analytics/history').then(r => r.json());
    if (hist?.samples) renderTelemetryChart(hist.samples);
  } catch {}
  try {
    await loadApiKeys();
  } catch {}
}

async function loadApiKeys() {
  const el = document.getElementById('api-keys-list');
  if (!el) return;
  const res = await fetch(API + '/api/v1/keys');
  if (!res.ok) return;
  const data = await res.json();
  const keys = Array.isArray(data?.keys) ? data.keys : [];
  if (keys.length === 0) {
    el.innerHTML = '<p class="muted" style="font-size:0.8rem;">No active developer keys issued yet.</p>';
    return;
  }
  el.innerHTML = keys.slice(0, 8).map(k => (
    '<div style="display:flex;justify-content:space-between;align-items:center;padding:0.4rem 0;border-bottom:1px solid var(--cd-border);gap:0.5rem;">' +
    `<span><code style="color:var(--cd-gold);">${escapeHtml(k.prefix)}…</code> ${escapeHtml(k.name)} <span class="muted">(${Number(k.calls || 0)} calls)</span></span>` +
    `<button type="button" class="btn btn-danger btn-revoke-key" data-prefix="${escapeHtml(k.prefix)}" style="padding:0.2rem 0.65rem;font-size:0.7rem;">Revoke</button></div>`
  )).join('');

  el.querySelectorAll('.btn-revoke-key').forEach(btn => {
    btn.addEventListener('click', async () => {
      const prefix = btn.dataset.prefix;
      const delRes = await fetch(`${API}/api/v1/keys/${encodeURIComponent(prefix)}`, { method: 'DELETE' });
      if (delRes.ok) {
        log(`Revoked API key ${prefix}…`, 'warn');
        await loadApiKeys();
      }
    });
  });
}

function initSocket() {
  if (typeof io === 'undefined') return;
  socket = io(API, { transports: ['websocket', 'polling'] });
  socket.on('network:state', (payload) => {
    if (payload.stats) updateStats(payload.stats);
    if (payload.nodes) renderNodes(payload.nodes);
  });
  socket.on('job:progress', (data) => {
    const j = jobHistory.find(h => h.id === data.jobId);
    if (j) {
      j.progress = data.progress;
      renderJobs();
    }
  });
  socket.on('job:completed', (data) => {
    log(`Job ${String(data.jobId).slice(0, 8)} ${data.success ? 'completed' : 'failed'} (+${data.creditsAwarded || 0} credits)`, data.success ? 'ok' : 'err');
    refresh();
  });
}

function resizeImageToDataUrl(file, maxDim = 128) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(im.naturalWidth || 1, im.naturalHeight || 1));
        const w = Math.max(16, Math.round(im.naturalWidth * scale));
        const h = Math.max(16, Math.round(im.naturalHeight * scale));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(im, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', 0.8));
      };
      im.onerror = () => reject(new Error('Image decode failed'));
      im.src = reader.result;
    };
    reader.onerror = () => reject(new Error('File read failed'));
    reader.readAsDataURL(file);
  });
}

document.getElementById('job-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const type = document.getElementById('job-type').value;
  const priority = Number(document.getElementById('job-priority').value) || 5;
  const parts = Number(document.getElementById('job-parts').value) || 3;
  const quorum = Number(document.getElementById('job-quorum')?.value) || 1;
  const webhookUrl = document.getElementById('job-webhook')?.value.trim() || '';
  const raw = document.getElementById('job-payload').value;
  let payload;
  try { payload = JSON.parse(raw); } catch { payload = { text: raw }; }

  const fileInput = document.getElementById('job-image-input');
  if (fileInput?.files?.[0] && ['image', 'upscale', 'video'].includes(type)) {
    try {
      payload = typeof payload === 'object' && payload !== null ? payload : {};
      payload.imageDataUrl = await resizeImageToDataUrl(fileInput.files[0], 128);
    } catch (err) {
      log('Image upload skipped: ' + err.message, 'warn');
    }
  }

  const extra = { priority, parts, quorum };
  if (webhookUrl) extra.webhookUrl = webhookUrl;
  await submitJob(type, payload, extra);
});

document.getElementById('btn-submit-demo').addEventListener('click', () => {
  submitJob('cpu', { size: 48, iterations: 2 });
});

document.getElementById('inspector-close').addEventListener('click', () => {
  inspectedJobId = null;
  document.getElementById('job-inspector').classList.add('hidden');
});

document.getElementById('inspector-cancel')?.addEventListener('click', async () => {
  if (!inspectedJobId) return;
  try {
    const res = await fetch(`${API}/api/jobs/${encodeURIComponent(inspectedJobId)}/cancel`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Cancel failed');
    log(`Job ${inspectedJobId.slice(0, 8)} cancelled by user`, 'warn');
    await refresh();
    await inspectJob(inspectedJobId);
  } catch (err) {
    log('Cancel failed: ' + err.message, 'err');
  }
});

document.getElementById('btn-create-key').addEventListener('click', async () => {
  const name = document.getElementById('api-key-name').value.trim() || 'dev-client';
  try {
    const res = await fetch(API + '/api/v1/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    const data = await res.json();
    const out = document.getElementById('api-key-result');
    out.textContent = `Key created (copy now, stored hashed): ${data.apiKey}`;
    out.classList.remove('hidden');
    log(`Generated developer API key (${data.prefix}…)`, 'ok');
    loadApiKeys().catch(() => {});
  } catch (e) {
    log('API key generation failed: ' + e.message, 'err');
  }
});

// Quick AI demo button
const demoAi = document.createElement('button');
demoAi.className = 'btn btn-ghost';
demoAi.textContent = 'Demo AI Embedding';
demoAi.onclick = () => {
  submitJob('embedding', { text: 'Infinity Mesh turns every phone into part of a distributed AI supercomputer.' });
};
document.getElementById('btn-submit-demo').parentNode.appendChild(demoAi);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

function initCelestialProgress() {
  const bar = document.getElementById('celestial-progress');
  if (!bar) return;
  const update = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const pct = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    bar.style.transform = `scaleX(${pct.toFixed(4)})`;
  };
  window.addEventListener('scroll', update, { passive: true });
  update();
}

log('Infinity Mesh Control Center · Cloud Dynasty', 'ok');
initCelestialProgress();
initSocket();
refresh();
setInterval(refresh, 4000);

/* ========== Phase 5: Cinematic Swarm Visualization ========== */
(function () {
  const canvas = document.getElementById('swarm-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let swarmNodes = [];
  let swarmLinks = [];
  let t = 0;

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = Math.floor(rect.width * (window.devicePixelRatio || 1));
    canvas.height = Math.floor(360 * (window.devicePixelRatio || 1));
    canvas.style.height = '360px';
  }
  window.addEventListener('resize', resize);
  resize();

  function layout(nodes) {
    const w = canvas.width, h = canvas.height;
    const cx = w / 2, cy = h / 2;
    const R = Math.min(w, h) * 0.38;
    return nodes.map((n, i) => {
      const seed = (n.seed || i * 97) / 1000;
      const angle = seed * Math.PI * 2 + t * 0.05;
      const radius = R * (0.55 + 0.45 * ((n.reputation || 50) / 100));
      return {
        ...n,
        x: cx + Math.cos(angle + i) * radius,
        y: cy + Math.sin(angle * 1.3 + i * 0.7) * radius * 0.7,
        r: 6 + (n.caps && n.caps.cores ? Math.min(n.caps.cores, 8) : 2)
      };
    });
  }

  function draw() {
    t += 0.008;
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(170,183,200,0.15)';
    for (let i = 0; i < 40; i++) {
      const x = (Math.sin(i * 12.3 + t) * 0.5 + 0.5) * w;
      const y = (Math.cos(i * 7.1 + t * 0.7) * 0.5 + 0.5) * h;
      ctx.beginPath();
      ctx.arc(x, y, 1, 0, Math.PI * 2);
      ctx.fill();
    }

    const cx = w / 2, cy = h / 2;
    const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, 40);
    grd.addColorStop(0, 'rgba(200,169,107,0.45)');
    grd.addColorStop(1, 'rgba(200,169,107,0)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#C8A96B';
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();

    const laid = layout(swarmNodes);

    swarmLinks.forEach(l => {
      const target = laid.find(n => n.id === l.target);
      if (!target) return;
      if (l.p2p) {
        const src = laid.find(n => n.id === l.source);
        if (!src) return;
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(101,80,160,0.55)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(src.x, src.y);
        ctx.lineTo(target.x, target.y);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.strokeStyle = 'rgba(49,93,145,0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(target.x, target.y);
        ctx.stroke();
      }
    });

    laid.forEach(n => {
      const isBusy = n.status === 'busy';
      const isAI = n.caps && n.caps.transformers;
      const isGPU = n.caps && n.caps.webgpu;
      let color = '#AAB7C8';
      if (n.reputation >= 70) color = '#C8A96B';
      else if (isAI) color = '#315D91';
      else if (isGPU) color = '#6550A0';
      if (n.status === 'offline') color = '#444';

      if (isBusy) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r + 6 + Math.sin(t * 6) * 2, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(200,169,107,0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    });

    requestAnimationFrame(draw);
  }

  async function pullSwarm() {
    try {
      const data = await fetch('/api/viz/swarm').then(r => r.json());
      swarmNodes = data.nodes || [];
      swarmLinks = data.links || [];
    } catch {}
  }

  pullSwarm();
  setInterval(pullSwarm, 3000);
  draw();
})();
