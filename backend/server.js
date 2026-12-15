/**
 * Infinity Mesh — Mobile Volunteer Inference Grid
 * Backend Coordination Server
 * Cloud Dynasty Edition
 * 
 * Features:
 * - Zero-account anonymous node registration
 * - Capability detection reporting
 * - Job queue & intelligent distribution
 * - Real-time WebSocket coordination
 * - Compute credit accounting
 * - Result aggregation & verification
 */

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Serve frontend static files
app.use(express.static(path.join(__dirname, '../frontend')));

// ===================== IN-MEMORY STATE =====================
const nodes = new Map();          // nodeId -> node info
const jobs = new Map();           // jobId -> job
const jobQueue = [];              // pending jobs
const results = new Map();        // jobId -> results[]
const credits = new Map();        // nodeId -> credit balance

// ===================== HELPERS =====================
function getNodeStats() {
  const list = Array.from(nodes.values());
  return {
    totalNodes: list.length,
    onlineNodes: list.filter(n => n.status === 'online').length,
    totalCredits: Array.from(credits.values()).reduce((a, b) => a + b, 0),
    pendingJobs: jobQueue.length,
    activeJobs: Array.from(jobs.values()).filter(j => j.status === 'running').length,
    completedJobs: Array.from(jobs.values()).filter(j => j.status === 'completed').length
  };
}

function broadcastNetworkState() {
  io.emit('network:state', {
    stats: getNodeStats(),
    nodes: Array.from(nodes.values()).map(n => ({
      id: n.id,
      name: n.name,
      status: n.status,
      capabilities: n.capabilities,
      credits: credits.get(n.id) || 0,
      lastSeen: n.lastSeen,
      currentJob: n.currentJob
    }))
  });
}

function scoreNodeForJob(node, job) {
  if (node.status !== 'online' || node.currentJob) return -1;
  let score = 0;
  const caps = node.capabilities || {};
  if (job.type === 'webgpu' && caps.webgpu) score += 100;
  if (job.type === 'wasm' && caps.wasm) score += 50;
  if (job.type === 'cpu' && caps.cores) score += caps.cores * 10;
  if (caps.memoryGB) score += Math.min(caps.memoryGB * 5, 40);
  // Prefer higher remaining battery / lower thermal if reported
  if (caps.batteryLevel != null) score += caps.batteryLevel / 5;
  return score;
}

function distributeJob(job) {
  const candidates = Array.from(nodes.values())
    .map(n => ({ node: n, score: scoreNodeForJob(n, job) }))
    .filter(c => c.score > 0)
    .sort((a, b) => b.score - a.score);

  if (candidates.length === 0) {
    jobQueue.push(job);
    return false;
  }

  const selected = candidates[0].node;
  job.assignedNode = selected.id;
  job.status = 'running';
  job.startedAt = Date.now();
  selected.currentJob = job.id;
  selected.status = 'busy';

  io.to(selected.socketId).emit('job:assign', {
    jobId: job.id,
    type: job.type,
    payload: job.payload,
    timeoutMs: job.timeoutMs || 60000
  });

  console.log(`[JOB] Assigned ${job.id} (${job.type}) → node ${selected.id}`);
  broadcastNetworkState();
  return true;
}

function processQueue() {
  while (jobQueue.length > 0) {
    const job = jobQueue[0];
    if (distributeJob(job)) {
      jobQueue.shift();
    } else {
      break;
    }
  }
}

// ===================== REST API =====================
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'Infinity Mesh', version: '1.0.0-mvp', brand: 'Cloud Dynasty' });
});

app.get('/api/stats', (req, res) => {
  res.json(getNodeStats());
});

app.get('/api/nodes', (req, res) => {
  res.json(Array.from(nodes.values()).map(n => ({
    id: n.id,
    name: n.name,
    status: n.status,
    capabilities: n.capabilities,
    credits: credits.get(n.id) || 0,
    lastSeen: n.lastSeen
  })));
});

app.post('/api/jobs', (req, res) => {
  const { type, payload, priority = 1, timeoutMs = 60000 } = req.body;
  if (!type || !payload) {
    return res.status(400).json({ error: 'type and payload required' });
  }

  const job = {
    id: uuidv4(),
    type, // 'cpu' | 'wasm' | 'webgpu' | 'image' | 'llm-tiny'
    payload,
    priority,
    timeoutMs,
    status: 'pending',
    createdAt: Date.now(),
    assignedNode: null,
    result: null,
    creditsAwarded: 0
  };

  jobs.set(job.id, job);
  const distributed = distributeJob(job);
  if (!distributed) {
    jobQueue.push(job);
  }

  res.status(201).json({ jobId: job.id, status: job.status, distributed });
});

app.get('/api/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});

app.get('/api/credits/:nodeId', (req, res) => {
  res.json({ nodeId: req.params.nodeId, credits: credits.get(req.params.nodeId) || 0 });
});

// ===================== SOCKET.IO =====================
io.on('connection', (socket) => {
  console.log(`[WS] Connected: ${socket.id}`);

  // Zero-account registration
  socket.on('node:register', (data) => {
    const nodeId = data.nodeId || uuidv4();
    const node = {
      id: nodeId,
      socketId: socket.id,
      name: data.name || `Node-${nodeId.slice(0, 6)}`,
      status: 'online',
      capabilities: data.capabilities || {},
      registeredAt: Date.now(),
      lastSeen: Date.now(),
      currentJob: null
    };
    nodes.set(nodeId, node);
    if (!credits.has(nodeId)) credits.set(nodeId, 0);

    socket.nodeId = nodeId;
    socket.join(`node:${nodeId}`);

    socket.emit('node:registered', {
      nodeId,
      credits: credits.get(nodeId),
      message: 'Welcome to Infinity Mesh. Your device is now a volunteer compute node.'
    });

    console.log(`[NODE] Registered ${nodeId} (${node.name}) caps:`, node.capabilities);
    broadcastNetworkState();
  });

  socket.on('node:heartbeat', (data) => {
    const node = nodes.get(socket.nodeId);
    if (node) {
      node.lastSeen = Date.now();
      if (data.capabilities) node.capabilities = { ...node.capabilities, ...data.capabilities };
      if (data.status) node.status = data.status;
    }
  });

  socket.on('node:updateCapabilities', (caps) => {
    const node = nodes.get(socket.nodeId);
    if (node) {
      node.capabilities = { ...node.capabilities, ...caps };
      broadcastNetworkState();
    }
  });

  socket.on('job:result', (data) => {
    const { jobId, success, result, computeMs, error } = data;
    const job = jobs.get(jobId);
    const node = nodes.get(socket.nodeId);

    if (!job || !node) return;

    job.status = success ? 'completed' : 'failed';
    job.completedAt = Date.now();
    job.result = result;
    job.error = error;
    job.computeMs = computeMs || 0;

    // Credit calculation: base + time factor + capability bonus
    let awarded = 0;
    if (success) {
      const base = 10;
      const timeFactor = Math.max(1, Math.floor((computeMs || 1000) / 1000));
      const capBonus = (node.capabilities.webgpu ? 15 : 0) + (node.capabilities.cores || 1);
      awarded = base + timeFactor + capBonus;
      job.creditsAwarded = awarded;
      credits.set(node.id, (credits.get(node.id) || 0) + awarded);
    }

    node.currentJob = null;
    node.status = 'online';

    // Notify job owner (dashboard)
    io.emit('job:completed', {
      jobId,
      success,
      result: success ? result : null,
      error,
      computeMs,
      creditsAwarded: awarded,
      nodeId: node.id
    });

    console.log(`[JOB] ${jobId} ${success ? 'COMPLETED' : 'FAILED'} by ${node.id} (+${awarded} credits)`);
    broadcastNetworkState();
    processQueue();
  });

  socket.on('job:progress', (data) => {
    io.emit('job:progress', { ...data, nodeId: socket.nodeId });
  });

  socket.on('disconnect', () => {
    const nodeId = socket.nodeId;
    if (nodeId && nodes.has(nodeId)) {
      const node = nodes.get(nodeId);
      node.status = 'offline';
      node.lastSeen = Date.now();
      // Re-queue any running job
      if (node.currentJob) {
        const job = jobs.get(node.currentJob);
        if (job && job.status === 'running') {
          job.status = 'pending';
          job.assignedNode = null;
          jobQueue.unshift(job);
          console.log(`[JOB] Re-queued ${job.id} after node disconnect`);
        }
        node.currentJob = null;
      }
      console.log(`[NODE] Offline: ${nodeId}`);
      broadcastNetworkState();
      processQueue();
    }
  });
});

// Heartbeat cleaner
setInterval(() => {
  const now = Date.now();
  for (const [id, node] of nodes) {
    if (node.status !== 'offline' && now - node.lastSeen > 45000) {
      node.status = 'offline';
      if (node.currentJob) {
        const job = jobs.get(node.currentJob);
        if (job && job.status === 'running') {
          job.status = 'pending';
          job.assignedNode = null;
          jobQueue.unshift(job);
        }
        node.currentJob = null;
      }
    }
  }
  broadcastNetworkState();
}, 15000);

const PORT = process.env.PORT || 3847;
server.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════════════════╗
║   INFINITY MESH — Mobile Volunteer Inference Grid        ║
║   Cloud Dynasty Edition · v1.0.0-MVP                     ║
║   Coordination Server running on http://localhost:${PORT}  ║
║   Beyond Boundaries. Beyond Time.                        ║
╚══════════════════════════════════════════════════════════╝
  `);
});
