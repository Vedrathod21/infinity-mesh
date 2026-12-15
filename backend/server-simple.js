/**
 * Infinity Mesh — Phase 4 + 5 + 6 Coordination Server
 * Cloud Dynasty Edition · v3.0.0
 *
 * Phase 4: Reputation, anti-fraud signals, simple file persistence, verified contribution
 * Phase 5: Analytics endpoints + data for cinematic swarm visualization
 * Phase 6: Open developer API, subtask partitioning, video job type stub, export
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { randomUUID, createHash } = require('crypto');

const PORT = process.env.PORT || 3847;
const FRONTEND = path.join(__dirname, '../frontend');
const DATA_DIR = path.join(__dirname, '../data');
const PERSIST_FILE = path.join(DATA_DIR, 'mesh-state.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const nodes = new Map();
const jobs = new Map();
const jobQueue = [];
const credits = new Map();
const reputation = new Map();
const apiKeys = new Map();
const events = [];

function pushEvent(type, data) {
  events.unshift({ t: Date.now(), type, ...data });
  if (events.length > 200) events.pop();
}

function loadState() {
  try {
    if (!fs.existsSync(PERSIST_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(PERSIST_FILE, 'utf8'));
    if (raw.credits) for (const [k, v] of Object.entries(raw.credits)) credits.set(k, v);
    if (raw.reputation) for (const [k, v] of Object.entries(raw.reputation)) reputation.set(k, v);
    if (raw.apiKeys) for (const [k, v] of Object.entries(raw.apiKeys)) apiKeys.set(k, v);
    console.log('[persist] loaded state');
  } catch (e) {
    console.warn('[persist] load failed', e.message);
  }
}

function saveState() {
  try {
    const obj = {
      savedAt: Date.now(),
      credits: Object.fromEntries(credits),
      reputation: Object.fromEntries(reputation),
      apiKeys: Object.fromEntries(apiKeys)
    };
    fs.writeFileSync(PERSIST_FILE, JSON.stringify(obj, null, 2));
  } catch (e) {
    console.warn('[persist] save failed', e.message);
  }
}

loadState();
setInterval(saveState, 30000);

function json(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-API-Key'
  });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise(resolve => {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch { resolve({}); }
    });
  });
}

function getRep(nodeId) {
  if (!reputation.has(nodeId)) {
    reputation.set(nodeId, { score: 50, success: 0, fail: 0, totalMs: 0, lastUpdate: Date.now() });
  }
  return reputation.get(nodeId);
}

function updateRep(nodeId, success, computeMs) {
  const r = getRep(nodeId);
  if (success) {
    r.success++;
    r.score = Math.min(100, r.score + 2 + Math.min(3, Math.floor((computeMs || 0) / 5000)));
  } else {
    r.fail++;
    r.score = Math.max(0, r.score - 5);
  }
  r.totalMs += (computeMs || 0);
  r.lastUpdate = Date.now();
}

function getStats() {
  const list = Array.from(nodes.values());
  const now = Date.now();
  return {
    totalNodes: list.length,
    onlineNodes: list.filter(n => (n.status === 'online' || n.status === 'busy') && now - n.lastSeen < 45000).length,
    totalCredits: Array.from(credits.values()).reduce((a, b) => a + b, 0),
    pendingJobs: jobQueue.length,
    activeJobs: Array.from(jobs.values()).filter(j => j.status === 'running').length,
    completedJobs: Array.from(jobs.values()).filter(j => j.status === 'completed').length,
    failedJobs: Array.from(jobs.values()).filter(j => j.status === 'failed').length,
    avgReputation: list.length ? Math.round(list.reduce((s, n) => s + (getRep(n.id).score || 50), 0) / list.length) : 0,
    version: '3.0.0-phase456',
    brand: 'Cloud Dynasty',
    phases: ['1', '2', '3', '4-reputation', '5-viz', '6-api']
  };
}

function scoreNode(node, job) {
  if (node.status !== 'online' || node.currentJob) return -1;
  if (Date.now() - node.lastSeen > 40000) return -1;
  const caps = node.capabilities || {};
  const rep = getRep(node.id).score;
  let score = 10 + rep * 0.4;
  if (['embedding', 'classify', 'llm-tiny'].includes(job.type)) {
    if (caps.transformers) score += 80;
    if (caps.webgpu) score += 40;
  }
  if (['image', 'upscale', 'video'].includes(job.type)) {
    if (caps.webgpu) score += 50;
    if (caps.canvas) score += 15;
  }
  if (['cpu', 'wasm'].includes(job.type)) score += (caps.cores || 2) * 8;
  if (caps.memoryGB) score += Math.min(caps.memoryGB * 4, 30);
  if (caps.batteryLevel != null && caps.batteryLevel < 15 && !caps.charging) score -= 40;
  return score;
}

function tryAssign(job) {
  const ranked = Array.from(nodes.values())
    .map(n => ({ n, s: scoreNode(n, job) }))
    .filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s);
  if (!ranked.length) return false;
  const node = ranked[0].n;
  job.status = 'running';
  job.assignedNode = node.id;
  job.startedAt = Date.now();
  job.score = ranked[0].s;
  node.currentJob = job.id;
  node.status = 'busy';
  pushEvent('job_assigned', { jobId: job.id, nodeId: node.id, type: job.type });
  return true;
}

function processQueue() {
  while (jobQueue.length) {
    if (tryAssign(jobQueue[0])) jobQueue.shift();
    else break;
  }
}

function resultFingerprint(result) {
  try {
    return createHash('sha256').update(JSON.stringify(result)).digest('hex').slice(0, 16);
  } catch {
    return null;
  }
}

const recentFingerprints = new Map();

function checkFraud(nodeId, job, result, computeMs) {
  const signals = [];
  if (['embedding', 'classify'].includes(job.type) && computeMs < 200) {
    signals.push({ code: 'too_fast', severity: 'medium' });
  }
  const fp = resultFingerprint(result);
  if (fp) {
    const prev = recentFingerprints.get(fp);
    if (prev && prev.nodeId !== nodeId && Date.now() - prev.t < 120000) {
      signals.push({ code: 'duplicate_result', severity: 'high', otherNode: prev.nodeId });
    }
    recentFingerprints.set(fp, { nodeId, jobId: job.id, t: Date.now() });
  }
  const rep = getRep(nodeId).score;
  if (rep < 15) signals.push({ code: 'low_reputation', severity: 'medium' });
  return signals;
}

function mime(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'application/javascript';
  if (p.endsWith('.css')) return 'text/css';
  if (p.endsWith('.json')) return 'application/json';
  if (p.endsWith('.png')) return 'image/png';
  if (p.endsWith('.svg')) return 'image/svg+xml';
  return 'application/octet-stream';
}

setInterval(() => {
  const now = Date.now();
  for (const [id, node] of nodes) {
    if (now - node.lastSeen > 50000 && node.status !== 'offline') {
      if (node.currentJob) {
        const job = jobs.get(node.currentJob);
        if (job && job.status === 'running') {
          job.status = 'pending';
          job.assignedNode = null;
          jobQueue.unshift(job);
          pushEvent('job_requeued', { jobId: job.id, reason: 'node_stale' });
        }
        node.currentJob = null;
      }
      node.status = 'offline';
      pushEvent('node_offline', { nodeId: id });
    }
  }
  processQueue();
}, 12000);

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-API-Key'
    });
    return res.end();
  }

  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = url.pathname;

  const apiKey = req.headers['x-api-key'];
  if (apiKey && apiKeys.has(apiKey)) {
    apiKeys.get(apiKey).calls = (apiKeys.get(apiKey).calls || 0) + 1;
  }

  if (p === '/api/health') {
    return json(res, 200, {
      status: 'ok',
      service: 'Infinity Mesh',
      version: '3.0.0-phase456',
      brand: 'Cloud Dynasty',
      phases: ['1-foundation', '2-coordination', '3-ai', '4-reputation', '5-visualization', '6-open-api'],
      mode: 'enhanced-stdlib'
    });
  }
  if (p === '/api/stats') return json(res, 200, getStats());

  if (p === '/api/nodes' && req.method === 'GET') {
    const now = Date.now();
    return json(res, 200, Array.from(nodes.values()).map(n => {
      const r = getRep(n.id);
      return {
        id: n.id,
        name: n.name,
        status: (now - n.lastSeen > 45000) ? 'offline' : n.status,
        capabilities: n.capabilities,
        credits: credits.get(n.id) || 0,
        reputation: r.score,
        successRate: (r.success + r.fail) ? Math.round(100 * r.success / (r.success + r.fail)) : null,
        lastSeen: n.lastSeen,
        currentJob: n.currentJob
      };
    }));
  }

  if (p === '/api/nodes/register' && req.method === 'POST') {
    const body = await parseBody(req);
    const id = body.nodeId || randomUUID();
    const node = {
      id,
      name: body.name || `Node-${id.slice(0, 6)}`,
      status: 'online',
      capabilities: body.capabilities || {},
      lastSeen: Date.now(),
      currentJob: null,
      registeredAt: Date.now()
    };
    nodes.set(id, node);
    if (!credits.has(id)) credits.set(id, 0);
    getRep(id);
    pushEvent('node_join', { nodeId: id, name: node.name });
    processQueue();
    saveState();
    return json(res, 200, {
      nodeId: id,
      credits: credits.get(id),
      reputation: getRep(id).score,
      message: 'Welcome to Infinity Mesh Phase 4-6. Reputation tracking active.'
    });
  }

  if (p === '/api/nodes/heartbeat' && req.method === 'POST') {
    const body = await parseBody(req);
    const node = nodes.get(body.nodeId);
    if (node) {
      node.lastSeen = Date.now();
      if (body.capabilities) node.capabilities = { ...node.capabilities, ...body.capabilities };
      if (body.status && !node.currentJob) node.status = body.status;
    }
    return json(res, 200, { ok: true, serverTime: Date.now() });
  }

  if (p === '/api/jobs' && req.method === 'POST') {
    const body = await parseBody(req);
    if (!body.type) return json(res, 400, { error: 'type required' });
    const allowed = ['cpu', 'wasm', 'image', 'upscale', 'llm-tiny', 'embedding', 'classify', 'video', 'partitioned'];
    if (!allowed.includes(body.type)) return json(res, 400, { error: 'unsupported type', allowed });

    if (body.type === 'partitioned' || (body.type === 'cpu' && body.partition)) {
      const parts = Math.min(Number(body.parts) || 3, 8);
      const parentId = randomUUID();
      const childIds = [];
      for (let i = 0; i < parts; i++) {
        const child = {
          id: randomUUID(),
          type: 'cpu',
          payload: { ...(body.payload || {}), part: i, parts, parentId },
          priority: body.priority || 1,
          status: 'pending',
          createdAt: Date.now(),
          assignedNode: null,
          result: null,
          creditsAwarded: 0,
          progress: 0,
          parentId
        };
        jobs.set(child.id, child);
        jobQueue.push(child);
        childIds.push(child.id);
      }
      processQueue();
      pushEvent('job_partitioned', { parentId, children: childIds.length });
      return json(res, 201, { parentId, childIds, status: 'partitioned', parts });
    }

    const job = {
      id: randomUUID(),
      type: body.type,
      payload: body.payload || {},
      priority: body.priority || 1,
      status: 'pending',
      createdAt: Date.now(),
      assignedNode: null,
      result: null,
      creditsAwarded: 0,
      progress: 0
    };
    jobs.set(job.id, job);
    const assigned = tryAssign(job);
    if (!assigned) jobQueue.push(job);
    pushEvent('job_submitted', { jobId: job.id, type: job.type });
    return json(res, 201, { jobId: job.id, status: job.status, distributed: assigned });
  }

  if (p.startsWith('/api/jobs/') && req.method === 'GET' && !['claim','result','progress','recent'].some(x => p.includes(x))) {
    const id = p.split('/').pop();
    const job = jobs.get(id);
    if (!job) return json(res, 404, { error: 'job not found' });
    return json(res, 200, job);
  }

  if (p === '/api/jobs/claim' && req.method === 'POST') {
    const body = await parseBody(req);
    const node = nodes.get(body.nodeId);
    if (!node) return json(res, 404, { error: 'node not registered' });
    node.lastSeen = Date.now();

    if (node.currentJob) {
      const j = jobs.get(node.currentJob);
      return json(res, 200, { job: j || null });
    }
    for (const j of jobs.values()) {
      if (j.status === 'running' && j.assignedNode === node.id) {
        node.currentJob = j.id;
        node.status = 'busy';
        return json(res, 200, { job: j });
      }
    }
    if (jobQueue.length) {
      const job = jobQueue[0];
      if (scoreNode(node, job) > 0) {
        jobQueue.shift();
        job.status = 'running';
        job.assignedNode = node.id;
        job.startedAt = Date.now();
        node.currentJob = job.id;
        node.status = 'busy';
        pushEvent('job_assigned', { jobId: job.id, nodeId: node.id, type: job.type });
        return json(res, 200, { job });
      }
    }
    return json(res, 200, { job: null });
  }

  if (p === '/api/jobs/progress' && req.method === 'POST') {
    const body = await parseBody(req);
    const job = jobs.get(body.jobId);
    if (job) {
      job.progress = Math.min(100, Math.max(0, body.progress || 0));
      job.progressMessage = body.message || null;
    }
    return json(res, 200, { ok: true });
  }

  if (p === '/api/jobs/result' && req.method === 'POST') {
    const body = await parseBody(req);
    const job = jobs.get(body.jobId);
    const node = nodes.get(body.nodeId);
    if (!job) return json(res, 404, { error: 'job not found' });

    const fraudSignals = body.success ? checkFraud(body.nodeId, job, body.result, body.computeMs) : [];
    const highFraud = fraudSignals.some(s => s.severity === 'high');

    job.status = body.success && !highFraud ? 'completed' : 'failed';
    job.result = body.result;
    job.error = body.error || (highFraud ? 'fraud_signal' : null);
    job.computeMs = body.computeMs || 0;
    job.completedAt = Date.now();
    job.progress = 100;
    job.fraudSignals = fraudSignals;

    let awarded = 0;
    if (body.success && !highFraud && node) {
      const base = ['embedding', 'classify'].includes(job.type) ? 25 :
                   ['image', 'upscale', 'video'].includes(job.type) ? 20 : 10;
      const timeFactor = Math.max(1, Math.floor((body.computeMs || 1000) / 800));
      const capBonus = (node.capabilities?.webgpu ? 20 : 0) +
                       (node.capabilities?.transformers ? 15 : 0) +
                       (node.capabilities?.cores || 1);
      const repBonus = Math.floor(getRep(node.id).score / 20);
      awarded = base + timeFactor + capBonus + repBonus;
      if (fraudSignals.length) awarded = Math.max(1, Math.floor(awarded * 0.6));
      job.creditsAwarded = awarded;
      credits.set(node.id, (credits.get(node.id) || 0) + awarded);
      updateRep(node.id, true, body.computeMs);
    } else if (node) {
      updateRep(node.id, false, body.computeMs);
    }

    if (node) {
      node.currentJob = null;
      node.status = 'online';
      node.lastSeen = Date.now();
    }

    pushEvent(body.success ? 'job_completed' : 'job_failed', {
      jobId: job.id, nodeId: body.nodeId, credits: awarded, fraud: fraudSignals.length
    });
    processQueue();
    saveState();
    return json(res, 200, {
      ok: true,
      creditsAwarded: awarded,
      totalCredits: credits.get(body.nodeId) || 0,
      reputation: getRep(body.nodeId).score,
      fraudSignals
    });
  }

  if (p === '/api/jobs/recent') {
    const recent = Array.from(jobs.values())
      .filter(j => j.status === 'completed' || j.status === 'failed' || j.status === 'running')
      .sort((a, b) => (b.completedAt || b.startedAt || b.createdAt) - (a.completedAt || a.startedAt || a.createdAt))
      .slice(0, 25)
      .map(j => ({
        id: j.id, type: j.type, status: j.status,
        creditsAwarded: j.creditsAwarded, computeMs: j.computeMs,
        assignedNode: j.assignedNode, progress: j.progress,
        fraudSignals: j.fraudSignals || []
      }));
    return json(res, 200, recent);
  }

  if (p.startsWith('/api/credits/')) {
    const id = p.split('/').pop();
    return json(res, 200, { nodeId: id, credits: credits.get(id) || 0, reputation: getRep(id) });
  }

  // Phase 5 viz
  if (p === '/api/viz/swarm') {
    const now = Date.now();
    const nodesArr = Array.from(nodes.values()).map(n => {
      const r = getRep(n.id);
      return {
        id: n.id,
        name: n.name,
        status: (now - n.lastSeen > 45000) ? 'offline' : n.status,
        seed: parseInt((n.id.replace(/\D/g, '') || '1').slice(0, 6), 10) % 1000,
        credits: credits.get(n.id) || 0,
        reputation: r.score,
        caps: {
          webgpu: !!(n.capabilities && n.capabilities.webgpu),
          transformers: !!(n.capabilities && n.capabilities.transformers),
          cores: (n.capabilities && n.capabilities.cores) || 1
        },
        currentJob: n.currentJob
      };
    });
    const links = [];
    for (const j of jobs.values()) {
      if (j.status === 'running' && j.assignedNode) {
        links.push({ source: 'coordinator', target: j.assignedNode, jobType: j.type });
      }
    }
    return json(res, 200, {
      nodes: nodesArr,
      links,
      events: events.slice(0, 40),
      stats: getStats(),
      ts: now
    });
  }

  if (p === '/api/analytics') {
    const byType = {};
    for (const j of jobs.values()) {
      byType[j.type] = byType[j.type] || { total: 0, completed: 0, failed: 0 };
      byType[j.type].total++;
      if (j.status === 'completed') byType[j.type].completed++;
      if (j.status === 'failed') byType[j.type].failed++;
    }
    return json(res, 200, {
      stats: getStats(),
      byType,
      topNodes: Array.from(nodes.values())
        .map(n => ({ id: n.id, name: n.name, credits: credits.get(n.id) || 0, reputation: getRep(n.id).score }))
        .sort((a, b) => b.credits - a.credits)
        .slice(0, 10)
    });
  }

  // Phase 6 open API
  if (p === '/api/v1/status') {
    return json(res, 200, {
      service: 'Infinity Mesh Open API',
      version: '3.0.0',
      endpoints: [
        'GET  /api/v1/status',
        'GET  /api/v1/nodes',
        'POST /api/v1/jobs',
        'GET  /api/v1/jobs/:id',
        'POST /api/v1/keys',
        'GET  /api/viz/swarm',
        'GET  /api/analytics',
        'GET  /api/export'
      ],
      auth: 'Optional X-API-Key header'
    });
  }

  if (p === '/api/v1/nodes') {
    const now = Date.now();
    return json(res, 200, Array.from(nodes.values()).map(n => ({
      id: n.id, name: n.name,
      status: (now - n.lastSeen > 45000) ? 'offline' : n.status,
      reputation: getRep(n.id).score,
      credits: credits.get(n.id) || 0
    })));
  }

  if (p === '/api/v1/jobs' && req.method === 'POST') {
    const body = await parseBody(req);
    if (!body.type) return json(res, 400, { error: 'type required' });
    const job = {
      id: randomUUID(), type: body.type, payload: body.payload || {},
      status: 'pending', createdAt: Date.now(), progress: 0, creditsAwarded: 0
    };
    jobs.set(job.id, job);
    const assigned = tryAssign(job);
    if (!assigned) jobQueue.push(job);
    return json(res, 201, { jobId: job.id, status: job.status, distributed: assigned, api: 'v1' });
  }

  if (p === '/api/v1/keys' && req.method === 'POST') {
    const body = await parseBody(req);
    const key = 'im_' + randomUUID().replace(/-/g, '').slice(0, 24);
    apiKeys.set(key, { name: body.name || 'dev', created: Date.now(), calls: 0 });
    saveState();
    return json(res, 201, { apiKey: key, note: 'Store securely. Optional for most routes in this MVP.' });
  }

  if (p === '/api/export') {
    return json(res, 200, {
      exportedAt: Date.now(),
      stats: getStats(),
      nodes: Array.from(nodes.values()).map(n => ({
        id: n.id, name: n.name, credits: credits.get(n.id) || 0, reputation: getRep(n.id)
      })),
      recentJobs: Array.from(jobs.values()).slice(-30)
    });
  }

  // static
  let filePath = path.join(FRONTEND, p === '/' ? 'index.html' : p);
  if (!filePath.startsWith(FRONTEND)) {
    res.writeHead(403); return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      fs.readFile(path.join(FRONTEND, 'index.html'), (e2, d2) => {
        if (e2) { res.writeHead(404); return res.end('Not found'); }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(d2);
      });
      return;
    }
    res.writeHead(200, { 'Content-Type': mime(filePath) });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════════════════════════╗
║  INFINITY MESH  ·  Phase 4+5+6  ·  Cloud Dynasty  ·  v3.0.0    ║
║  http://localhost:${PORT}                                        ║
║  Reputation · Anti-fraud · Swarm Viz · Open API · Partitioning ║
║  Beyond Boundaries. Beyond Time.                               ║
╚════════════════════════════════════════════════════════════════╝
`);
});
