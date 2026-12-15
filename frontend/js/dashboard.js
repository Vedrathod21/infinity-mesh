/**
 * Infinity Mesh — Control Center (Phase 2 + 3)
 * Cloud Dynasty Edition
 */

const API = window.location.origin;
const jobHistory = [];

function log(msg, type) {
  type = type || 'info';
  var el = document.getElementById('system-log');
  if (!el) return;
  var time = new Date().toLocaleTimeString();
  var cls = type === 'ok' ? 'log-ok' : type === 'err' ? 'log-err' : type === 'warn' ? 'log-warn' : '';
  el.innerHTML = '<div class="log-entry"><span class="log-time">' + time + '</span><span class="' + cls + '">' + msg + '</span></div>' + el.innerHTML;
}

function updateStats(stats) {
  if (!stats) return;
  document.getElementById('stat-nodes').textContent = stats.onlineNodes || 0;
  document.getElementById('stat-jobs').textContent = stats.activeJobs || 0;
  document.getElementById('stat-completed').textContent = stats.completedJobs || 0;
  document.getElementById('stat-credits').textContent = stats.totalCredits || 0;
}

function renderNodes(nodes) {
  var list = document.getElementById('node-list');
  if (!nodes || nodes.length === 0) {
    list.innerHTML = '<p class="muted" style="font-size:0.85rem;">Waiting for volunteer nodes…</p>';
    return;
  }
  list.innerHTML = nodes.map(function(n) {
    var badge = n.status === 'online' ? 'badge-online' : n.status === 'busy' ? 'badge-busy' : 'badge-offline';
    var caps = n.capabilities || {};
    var parts = [];
    if (caps.transformers) parts.push('AI');
    if (caps.webgpu) parts.push('WebGPU');
    if (caps.cores) parts.push(caps.cores + 'c');
    if (caps.memoryGB) parts.push('~' + caps.memoryGB + 'GB');
    var capStr = parts.join(' · ') || 'basic';
    return '<div class="node-card" style="border-bottom:1px solid var(--cd-border);"><div class="node-info"><div class="node-name">' +
      (n.name || n.id.slice(0,8)) + '</div><div class="node-meta">' + capStr + ' · ' + (n.credits || 0) + ' credits</div></div>' +
      '<span class="badge ' + badge + '">' + n.status + '</span></div>';
  }).join('');
}

function renderJobs() {
  var el = document.getElementById('job-list');
  if (jobHistory.length === 0) {
    el.innerHTML = '<p class="muted" style="font-size:0.85rem;">No jobs yet.</p>';
    return;
  }
  el.innerHTML = jobHistory.slice(0, 15).map(function(j) {
    var badge = j.status === 'completed' ? 'badge-completed' : j.status === 'failed' ? 'badge-failed' :
                j.status === 'running' ? 'badge-busy' : 'badge-pending';
    return '<div style="display:flex;justify-content:space-between;align-items:center;padding:0.6rem 0;border-bottom:1px solid var(--cd-border);">' +
      '<div><div style="font-size:0.85rem;color:var(--cd-ivory);">' + j.type + ' · <span class="muted">' + j.id.slice(0,8) + '</span></div>' +
      '<div class="node-meta">' + (j.creditsAwarded ? '+' + j.creditsAwarded + ' credits' : j.status) +
      (j.progress ? ' · ' + j.progress + '%' : '') + '</div></div>' +
      '<span class="badge ' + badge + '">' + j.status + '</span></div>';
  }).join('');
}

async function submitJob(type, payload) {
  try {
    var res = await fetch(API + '/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: type, payload: payload, timeoutMs: 120000 })
    });
    var data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Submit failed');
    jobHistory.unshift({
      id: data.jobId,
      type: type,
      status: data.distributed ? 'running' : 'pending',
      creditsAwarded: 0,
      progress: 0
    });
    renderJobs();
    log('Job ' + data.jobId.slice(0,8) + ' submitted (' + type + ') — ' + (data.distributed ? 'assigned' : 'queued'), 'ok');
    return data;
  } catch (err) {
    log('Submit error: ' + err.message, 'err');
    throw err;
  }
}

async function refresh() {
  try {
    var s = await fetch(API + '/api/stats').then(function(r) { return r.json(); });
    updateStats(s);
  } catch (e) {}
  try {
    var nodes = await fetch(API + '/api/nodes').then(function(r) { return r.json(); });
    renderNodes(nodes);
  } catch (e) {}
  try {
    var recent = await fetch(API + '/api/jobs/recent').then(function(r) { return r.json(); });
    if (Array.isArray(recent)) {
      recent.forEach(function(j) {
        var existing = jobHistory.find(function(h) { return h.id === j.id; });
        if (existing) {
          existing.status = j.status;
          existing.creditsAwarded = j.creditsAwarded;
          existing.progress = j.progress;
        } else if (j.status !== 'pending') {
          jobHistory.unshift(j);
        }
      });
      renderJobs();
    }
  } catch (e) {}
}

document.getElementById('job-form').addEventListener('submit', async function(e) {
  e.preventDefault();
  var type = document.getElementById('job-type').value;
  var raw = document.getElementById('job-payload').value;
  var payload;
  try { payload = JSON.parse(raw); } catch (e) { payload = { text: raw }; }
  await submitJob(type, payload);
});

document.getElementById('btn-submit-demo').addEventListener('click', function() {
  submitJob('cpu', { size: 48, iterations: 2 });
});

// Quick AI demos
var demoAi = document.createElement('button');
demoAi.className = 'btn btn-ghost';
demoAi.textContent = 'Demo AI Embedding';
demoAi.style.marginLeft = '0.5rem';
demoAi.onclick = function() {
  submitJob('embedding', { text: 'Infinity Mesh turns every phone into part of a distributed AI supercomputer.' });
};
document.getElementById('btn-submit-demo').parentNode.appendChild(demoAi);

log('Infinity Mesh Control Center · Phase 2+3 · Cloud Dynasty', 'ok');
refresh();
setInterval(refresh, 4000);

/* ========== Phase 5: Cinematic Swarm Visualization ========== */
(function() {
  const canvas = document.getElementById('swarm-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let swarmNodes = [];
  let swarmLinks = [];
  let animId = null;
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
    return nodes.map(function(n, i) {
      const seed = (n.seed || i * 97) / 1000;
      const angle = seed * Math.PI * 2 + t * 0.05;
      const radius = R * (0.55 + 0.45 * ((n.reputation || 50) / 100));
      return Object.assign({}, n, {
        x: cx + Math.cos(angle + i) * radius,
        y: cy + Math.sin(angle * 1.3 + i * 0.7) * radius * 0.7,
        r: 6 + (n.caps && n.caps.cores ? Math.min(n.caps.cores, 8) : 2)
      });
    });
  }

  function draw() {
    t += 0.008;
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // subtle star field
    ctx.fillStyle = 'rgba(170,183,200,0.15)';
    for (let i = 0; i < 40; i++) {
      const x = (Math.sin(i * 12.3 + t) * 0.5 + 0.5) * w;
      const y = (Math.cos(i * 7.1 + t * 0.7) * 0.5 + 0.5) * h;
      ctx.beginPath();
      ctx.arc(x, y, 1, 0, Math.PI * 2);
      ctx.fill();
    }

    // coordinator core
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

    // links
    ctx.strokeStyle = 'rgba(49,93,145,0.35)';
    ctx.lineWidth = 1;
    swarmLinks.forEach(function(l) {
      const target = laid.find(function(n) { return n.id === l.target; });
      if (!target) return;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(target.x, target.y);
      ctx.stroke();
    });

    // nodes
    laid.forEach(function(n) {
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
        ctx.strokeStyle = 'rgba(200,169,107,0.4)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    });

    animId = requestAnimationFrame(draw);
  }

  async function pullSwarm() {
    try {
      const data = await fetch('/api/viz/swarm').then(function(r) { return r.json(); });
      swarmNodes = data.nodes || [];
      swarmLinks = data.links || [];
    } catch (e) {}
  }

  pullSwarm();
  setInterval(pullSwarm, 3000);
  draw();
})();
