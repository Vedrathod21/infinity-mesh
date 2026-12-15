/**
 * Infinity Mesh — Mobile Volunteer Inference Grid
 * Unified Backend Coordination Server (Phases 1–7)
 * Cloud Dynasty Edition · v3.1.0
 */

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const { randomUUID } = require('crypto');

const {
  ALLOWED_JOB_TYPES,
  hashApiKey,
  generateApiKey,
  validateNodeInput,
  validateJobInput,
  resultFingerprint,
  signWebhookPayload,
  createFraudDetector,
  createRateLimiter
} = require('./lib/security');
const {
  scoreNodeForJob,
  enqueueJobSorted,
  updateParentAggregation
} = require('./lib/scheduler');
const { createPersistence } = require('./lib/persistence');
const { createClusterBus } = require('./lib/cluster-bus');

const PORT = process.env.PORT || 3000;
const INSTANCE_ID = process.env.INSTANCE_ID || randomUUID().slice(0, 8);
const FRONTEND = path.join(__dirname, '../frontend');
const PERSIST_FILE = process.env.PERSIST_FILE || (process.env.VERCEL ? path.join('/tmp', 'mesh-state.json') : path.join(__dirname, '../data/mesh-state.json'));

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(createRateLimiter({ windowMs: 60000, maxRequests: 600 }));

// ===================== STATE =====================
const nodes = new Map();
const jobs = new Map();
const jobQueue = [];
const credits = new Map();
const reputation = new Map();
const apiKeys = new Map(); // keyHash (or legacy key) -> key metadata
const events = [];
const auditLog = [];
const telemetryHistory = [];
const nodeHistory = new Map(); // nodeId -> recent job contribution records
let httpRequestsTotal = 0;

const persistence = createPersistence(PERSIST_FILE);
persistence.loadState({ credits, reputation, apiKeys, auditLog, nodeHistory });
const WEBHOOK_SECRET = persistence.getOrCreateWebhookSecret(process.env.WEBHOOK_SECRET);
const clusterBus = createClusterBus({ instanceId: INSTANCE_ID });

clusterBus.subscribe('mesh:events', (envelope) => {
  if (!envelope || !envelope.instanceId || envelope.instanceId === INSTANCE_ID) return;
  const remoteEvt = {
    t: envelope.ts || Date.now(),
    remoteInstance: envelope.instanceId,
    ...(envelope.payload || {})
  };
  events.unshift(remoteEvt);
  if (events.length > 200) events.pop();
  io.emit('cluster:event', remoteEvt);
});

function persistNow() {
  persistence.saveState({ credits, reputation, apiKeys, auditLog, webhookSecret: WEBHOOK_SECRET, nodeHistory });
}
setInterval(persistNow, 30000);

function recordTelemetrySample() {
  const s = getNodeStats();
  telemetryHistory.push({
    t: Date.now(),
    onlineNodes: s.onlineNodes,
    activeJobs: s.activeJobs,
    completedJobs: s.completedJobs,
    totalCredits: s.totalCredits,
    avgComputeMs: s.avgComputeMs,
    avgReputation: s.avgReputation
  });
  if (telemetryHistory.length > 60) telemetryHistory.shift();
}
setInterval(recordTelemetrySample, 15000);

function recordNodeHistory(nodeId, entry) {
  if (!nodeId) return;
  const list = nodeHistory.get(nodeId) || [];
  list.unshift({ t: Date.now(), ...entry });
  if (list.length > 50) list.pop();
  nodeHistory.set(nodeId, list);
}

function pushEvent(type, data = {}) {
  const evt = { t: Date.now(), type, ...data };
  events.unshift(evt);
  if (events.length > 200) events.pop();
  clusterBus.publish('mesh:events', evt).catch(() => {});
}

function pushAudit(severity, action, detail = {}) {
  auditLog.unshift({ t: Date.now(), severity, action, ...detail });
  if (auditLog.length > 200) auditLog.pop();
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

const { checkFraud } = createFraudDetector(getRep);

function resolveApiKey(rawKey) {
  if (!rawKey || typeof rawKey !== 'string') return null;
  const h = hashApiKey(rawKey);
  if (apiKeys.has(h)) return apiKeys.get(h);
  if (apiKeys.has(rawKey)) return apiKeys.get(rawKey);
  return null;
}

// Track API request volume and optional API key usage across /api/*
app.use('/api', (req, res, next) => {
  httpRequestsTotal++;
  const rawKey = req.headers['x-api-key'];
  if (rawKey) {
    const rec = resolveApiKey(rawKey);
    if (rec) {
      rec.calls = (rec.calls || 0) + 1;
      rec.lastUsedAt = Date.now();
      req.apiKeyRecord = rec;
    } else if (req.path.startsWith('/v1/jobs') && req.method === 'POST') {
      pushAudit('medium', 'invalid_api_key', { path: req.path });
      return res.status(401).json({ error: 'Invalid X-API-Key' });
    }
  }
  next();
});

function getNodeStats() {
  const list = Array.from(nodes.values());
  const now = Date.now();
  const activeList = list.filter(n => n.status !== 'offline' && now - n.lastSeen < 45000);
  const allJobs = Array.from(jobs.values());
  const completedJobs = allJobs.filter(j => j.status === 'completed');
  const failedJobs = allJobs.filter(j => j.status === 'failed');
  const avgComputeMs = completedJobs.length
    ? Math.round(completedJobs.reduce((s, j) => s + (j.computeMs || 0), 0) / completedJobs.length)
    : 0;

  return {
    totalNodes: list.length,
    onlineNodes: activeList.length,
    busyNodes: activeList.filter(n => n.status === 'busy').length,
    pausedNodes: activeList.filter(n => n.status === 'paused').length,
    totalCredits: Array.from(credits.values()).reduce((a, b) => a + b, 0),
    pendingJobs: jobQueue.length,
    activeJobs: allJobs.filter(j => j.status === 'running').length,
    completedJobs: completedJobs.length,
    failedJobs: failedJobs.length,
    avgComputeMs,
    avgReputation: list.length ? Math.round(list.reduce((s, n) => s + (getRep(n.id).score || 50), 0) / list.length) : 0,
    version: '3.1.0-phase7',
    brand: 'Cloud Dynasty',
    phases: ['1', '2', '3', '4-reputation', '5-viz', '6-api', '7-hardened']
  };
}

function formatNodePublic(n) {
  const now = Date.now();
  const r = getRep(n.id);
  const effectiveStatus = (n.status !== 'offline' && now - n.lastSeen > 45000) ? 'offline' : n.status;
  return {
    id: n.id,
    name: n.name,
    status: effectiveStatus,
    capabilities: n.capabilities,
    credits: credits.get(n.id) || 0,
    reputation: r.score,
    successRate: (r.success + r.fail) ? Math.round(100 * r.success / (r.success + r.fail)) : null,
    lastSeen: n.lastSeen,
    currentJob: n.currentJob
  };
}

function broadcastNetworkState() {
  io.emit('network:state', {
    stats: getNodeStats(),
    nodes: Array.from(nodes.values()).map(formatNodePublic)
  });
}

function computeCreditAward(node, job, computeMs, fraudSignals = []) {
  if (!node) return 0;
  const base = ['embedding', 'classify'].includes(job.type) ? 25
    : ['image', 'upscale', 'video'].includes(job.type) ? 20 : 12;
  const timeFactor = Math.max(1, Math.floor((computeMs || 1000) / 800));
  const capBonus = (node.capabilities?.webgpu ? 20 : 0)
    + (node.capabilities?.transformers ? 15 : 0)
    + (node.capabilities?.cores || 1);
  const repBonus = Math.floor(getRep(node.id).score / 20);
  let awarded = base + timeFactor + capBonus + repBonus;
  if (fraudSignals.length) awarded = Math.max(1, Math.floor(awarded * 0.6));
  return awarded;
}

async function dispatchWebhook(job) {
  if (!job || !job.webhookUrl) return;
  const payloadObj = {
    event: job.status === 'completed' ? 'job.completed' : 'job.failed',
    jobId: job.id,
    type: job.type,
    status: job.status,
    computeMs: job.computeMs || 0,
    creditsAwarded: job.creditsAwarded || 0,
    quorumConsensus: job.quorumConsensus || null,
    result: job.status === 'completed' ? job.result : null,
    error: job.error || null,
    timestamp: Date.now()
  };
  const body = JSON.stringify(payloadObj);
  const signature = signWebhookPayload(body, WEBHOOK_SECRET);
  try {
    const res = await fetch(job.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-InfinityMesh-Event': payloadObj.event,
        'X-InfinityMesh-Signature': signature
      },
      body,
      signal: AbortSignal.timeout(4000)
    });
    job.webhookStatus = { delivered: res.ok, statusCode: res.status, deliveredAt: Date.now() };
    pushEvent(res.ok ? 'webhook_delivered' : 'webhook_failed', { jobId: job.id, statusCode: res.status });
    if (!res.ok) pushAudit('medium', 'webhook_non_2xx', { jobId: job.id, statusCode: res.status });
  } catch (err) {
    job.webhookStatus = { delivered: false, error: String(err.message || err), attemptedAt: Date.now() };
    pushEvent('webhook_failed', { jobId: job.id, error: job.webhookStatus.error });
    pushAudit('medium', 'webhook_error', { jobId: job.id, error: job.webhookStatus.error });
  }
}

function tryAssign(job) {
  const ranked = Array.from(nodes.values())
    .map(n => ({ n, s: scoreNodeForJob(n, job, getRep) }))
    .filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s);

  if (!ranked.length) return false;

  const node = ranked[0].n;
  job.status = 'running';
  job.assignedNode = node.id;
  job.startedAt = Date.now();
  job.score = Number(ranked[0].s.toFixed(1));
  if ((job.quorum || 1) > 1) {
    job.quorumParticipants = Array.isArray(job.quorumParticipants) ? job.quorumParticipants : [];
    if (!job.quorumParticipants.includes(node.id)) job.quorumParticipants.push(node.id);
  }
  node.currentJob = job.id;
  node.status = 'busy';

  if (node.socketId) {
    io.to(node.socketId).emit('job:assign', {
      jobId: job.id,
      type: job.type,
      payload: job.payload,
      timeoutMs: job.timeoutMs || 60000
    });
  }

  pushEvent('job_assigned', { jobId: job.id, nodeId: node.id, type: job.type });
  broadcastNetworkState();
  return true;
}

let sweepingTimeouts = false;
function sweepTimedOutJobs() {
  if (sweepingTimeouts) return;
  sweepingTimeouts = true;
  try {
    const now = Date.now();
    for (const job of jobs.values()) {
      if (job.status !== 'running' || !job.startedAt) continue;
      const exceededRun = now > job.startedAt + (job.timeoutMs || 60000);
      const exceededDeadline = Boolean(job.deadlineAt && now > job.deadlineAt);
      if (exceededRun || exceededDeadline) {
        const reason = exceededDeadline ? 'job_expired' : 'execution_timeout';
        if (exceededDeadline) job.attempt = job.maxRetries || 0; // force terminal expiry once deadline passes
        pushEvent('job_timed_out', { jobId: job.id, nodeId: job.assignedNode, reason });
        handleJobCompletion({
          jobId: job.id,
          nodeId: job.assignedNode,
          success: false,
          result: null,
          computeMs: now - job.startedAt,
          error: reason
        });
      }
    }
  } finally {
    sweepingTimeouts = false;
  }
}

function processQueue() {
  sweepTimedOutJobs();
  for (let i = 0; i < jobQueue.length; ) {
    const job = jobQueue[i];
    if (job.deadlineAt && Date.now() > job.deadlineAt) {
      jobQueue.splice(i, 1);
      job.status = 'failed';
      job.error = 'job_expired';
      pushEvent('job_expired', { jobId: job.id });
      dispatchWebhook(job);
      continue;
    }
    if (tryAssign(job)) {
      jobQueue.splice(i, 1);
    } else {
      i++;
    }
  }
}

function handleJobCompletion({ jobId, nodeId, success, result, computeMs, error }) {
  const job = jobs.get(jobId);
  if (!job) return { ok: false, status: 404, error: 'job not found' };
  if (job.status === 'completed' || job.status === 'failed') {
    pushAudit('medium', 'duplicate_result_replay', { jobId, nodeId });
    return { ok: false, status: 409, error: 'job already finalized (replay blocked)' };
  }
  if (job.assignedNode && nodeId && job.assignedNode !== nodeId) {
    pushAudit('high', 'unauthorized_result_submission', { jobId, expectedNode: job.assignedNode, gotNode: nodeId });
    return { ok: false, status: 403, error: 'node is not assigned to this job' };
  }
  const node = nodes.get(nodeId);

  const fraudSignals = success ? checkFraud(nodeId, job, result, computeMs) : [];
  const highFraud = fraudSignals.some(s => s.severity === 'high');

  if (node) {
    node.currentJob = null;
    if (node.status === 'busy') node.status = 'online';
    node.lastSeen = Date.now();
  }

  if (highFraud) {
    pushAudit('high', 'fraud_signal_detected', { jobId, nodeId, signals: fraudSignals });
  }

  // Handle retry if failed (non-fraud) and retries remain
  if ((!success && !highFraud) && (job.attempt || 0) < (job.maxRetries || 0)) {
    job.attempt = (job.attempt || 0) + 1;
    job.failedNodes = Array.isArray(job.failedNodes) ? job.failedNodes : [];
    if (nodeId) {
      job.failedNodes.push(nodeId);
      if (Array.isArray(job.quorumParticipants)) {
        job.quorumParticipants = job.quorumParticipants.filter(id => id !== nodeId);
      }
    }
    job.status = 'pending';
    job.assignedNode = null;
    job.lastError = error || 'worker_failed';
    if (node) updateRep(node.id, false, computeMs);
    recordNodeHistory(nodeId, {
      jobId: job.id,
      type: job.type,
      status: 'retried',
      computeMs: computeMs || 0,
      creditsAwarded: 0,
      error: job.lastError
    });
    enqueueJobSorted(jobQueue, job);
    pushEvent('job_retried', { jobId: job.id, attempt: job.attempt, failedNode: nodeId });
    processQueue();
    broadcastNetworkState();
    return {
      ok: true,
      retried: true,
      attempt: job.attempt,
      creditsAwarded: 0,
      totalCredits: credits.get(nodeId) || 0,
      reputation: nodeId ? getRep(nodeId).score : 50,
      fraudSignals
    };
  }

  // Quorum > 1 multi-node verification pipeline
  if ((job.quorum || 1) > 1 && success && !highFraud) {
    job.quorumSubmissions = Array.isArray(job.quorumSubmissions) ? job.quorumSubmissions : [];
    if (job.quorumSubmissions.some(s => s.nodeId === nodeId)) {
      return { ok: false, status: 409, error: 'node already submitted a quorum vote for this job' };
    }
    const fp = resultFingerprint(result) || 'unhashable';
    job.quorumSubmissions.push({
      nodeId,
      fingerprint: fp,
      result,
      computeMs: computeMs || 0,
      fraudSignals,
      submittedAt: Date.now()
    });

    if (job.quorumSubmissions.length < job.quorum) {
      job.status = 'pending';
      job.assignedNode = null;
      job.progress = Math.round((job.quorumSubmissions.length / job.quorum) * 90);
      enqueueJobSorted(jobQueue, job);
      pushEvent('quorum_vote', {
        jobId: job.id,
        nodeId,
        votes: job.quorumSubmissions.length,
        required: job.quorum
      });
      processQueue();
      broadcastNetworkState();
      return {
        ok: true,
        quorumPending: true,
        votes: job.quorumSubmissions.length,
        required: job.quorum,
        creditsAwarded: 0,
        totalCredits: credits.get(nodeId) || 0,
        reputation: nodeId ? getRep(nodeId).score : 50,
        fraudSignals
      };
    }

    // Tally fingerprints across quorum submissions
    const counts = new Map();
    for (const sub of job.quorumSubmissions) {
      counts.set(sub.fingerprint, (counts.get(sub.fingerprint) || 0) + 1);
    }
    let winningFp = null;
    let winningCount = 0;
    for (const [f, cnt] of counts.entries()) {
      if (cnt > winningCount) {
        winningCount = cnt;
        winningFp = f;
      }
    }
    const neededVotes = Math.floor(job.quorum / 2) + 1;

    if (winningCount < neededVotes) {
      job.status = 'failed';
      job.error = 'quorum_disagreement';
      job.completedAt = Date.now();
      job.progress = 100;
      job.quorumConsensus = {
        required: job.quorum,
        neededVotes,
        matched: winningCount,
        totalVotes: job.quorumSubmissions.length,
        agreed: false
      };
      for (const sub of job.quorumSubmissions) {
        const subNode = nodes.get(sub.nodeId);
        if (subNode) updateRep(subNode.id, false, sub.computeMs);
        recordNodeHistory(sub.nodeId, {
          jobId: job.id,
          type: job.type,
          status: 'failed',
          computeMs: sub.computeMs || 0,
          creditsAwarded: 0,
          quorumRole: 'disagreement',
          error: job.error
        });
      }
      pushAudit('high', 'quorum_disagreement', { jobId: job.id, submissions: job.quorumSubmissions.length });
      io.emit('job:completed', {
        jobId: job.id,
        success: false,
        result: null,
        error: job.error,
        computeMs: 0,
        creditsAwarded: 0,
        quorumConsensus: job.quorumConsensus
      });
      pushEvent('quorum_failed', { jobId: job.id, matched: winningCount, required: job.quorum });
      dispatchWebhook(job);
      processQueue();
      persistNow();
      broadcastNetworkState();
      return {
        ok: true,
        quorumAgreed: false,
        error: 'quorum_disagreement',
        creditsAwarded: 0,
        totalCredits: credits.get(nodeId) || 0,
        reputation: nodeId ? getRep(nodeId).score : 50,
        quorumConsensus: job.quorumConsensus
      };
    }

    // Consensus achieved
    const winners = job.quorumSubmissions.filter(s => s.fingerprint === winningFp);
    const dissenters = job.quorumSubmissions.filter(s => s.fingerprint !== winningFp);
    job.status = 'completed';
    job.result = winners[0].result;
    job.error = null;
    job.completedAt = Date.now();
    job.progress = 100;
    job.computeMs = Math.round(winners.reduce((s, w) => s + w.computeMs, 0) / winners.length);
    job.fraudSignals = fraudSignals;

    let totalAwarded = 0;
    let callerAwarded = 0;
    for (const w of winners) {
      const wNode = nodes.get(w.nodeId);
      const award = computeCreditAward(wNode, job, w.computeMs, w.fraudSignals);
      w.creditsAwarded = award;
      totalAwarded += award;
      if (w.nodeId === nodeId) callerAwarded = award;
      if (wNode) {
        credits.set(wNode.id, (credits.get(wNode.id) || 0) + award);
        updateRep(wNode.id, true, w.computeMs);
      }
      recordNodeHistory(w.nodeId, {
        jobId: job.id,
        type: job.type,
        status: 'completed',
        computeMs: w.computeMs || 0,
        creditsAwarded: award,
        quorumRole: 'consensus'
      });
    }
    for (const d of dissenters) {
      d.creditsAwarded = 0;
      const dNode = nodes.get(d.nodeId);
      if (dNode) updateRep(dNode.id, false, d.computeMs);
      recordNodeHistory(d.nodeId, {
        jobId: job.id,
        type: job.type,
        status: 'dissenting',
        computeMs: d.computeMs || 0,
        creditsAwarded: 0,
        quorumRole: 'dissenting',
        error: 'quorum_mismatch'
      });
      pushAudit('high', 'quorum_mismatch', {
        jobId: job.id,
        nodeId: d.nodeId,
        expectedFingerprint: winningFp,
        submittedFingerprint: d.fingerprint
      });
    }

    job.creditsAwarded = totalAwarded;
    job.quorumConsensus = {
      required: job.quorum,
      neededVotes,
      matched: winners.length,
      totalVotes: job.quorumSubmissions.length,
      agreed: true,
      winningFingerprint: winningFp,
      dissentingNodes: dissenters.map(d => d.nodeId)
    };

    io.emit('job:completed', {
      jobId: job.id,
      success: true,
      result: job.result,
      error: null,
      computeMs: job.computeMs,
      creditsAwarded: totalAwarded,
      quorumConsensus: job.quorumConsensus
    });
    pushEvent('quorum_verified', {
      jobId: job.id,
      matched: winners.length,
      dissenters: dissenters.length,
      credits: totalAwarded
    });
    dispatchWebhook(job);
    processQueue();
    persistNow();
    broadcastNetworkState();
    return {
      ok: true,
      quorumAgreed: true,
      creditsAwarded: callerAwarded,
      totalCreditsAwarded: totalAwarded,
      totalCredits: credits.get(nodeId) || 0,
      reputation: nodeId ? getRep(nodeId).score : 50,
      quorumConsensus: job.quorumConsensus,
      fraudSignals
    };
  }

  job.status = success && !highFraud ? 'completed' : 'failed';
  job.result = result;
  job.error = error || (highFraud ? 'fraud_signal' : null);
  job.computeMs = computeMs || 0;
  job.completedAt = Date.now();
  job.progress = 100;
  job.fraudSignals = fraudSignals;

  let awarded = 0;
  if (job.status === 'completed' && node) {
    awarded = computeCreditAward(node, job, computeMs, fraudSignals);
    job.creditsAwarded = awarded;
    credits.set(node.id, (credits.get(node.id) || 0) + awarded);
    updateRep(node.id, true, computeMs);
  } else if (node) {
    updateRep(node.id, false, computeMs);
  }

  recordNodeHistory(nodeId, {
    jobId: job.id,
    type: job.type,
    status: job.status,
    computeMs: job.computeMs,
    creditsAwarded: awarded,
    error: job.error || null
  });

  if (job.parentId) {
    const parent = updateParentAggregation(jobs, job.parentId, pushEvent);
    if (parent && (parent.status === 'completed' || parent.status === 'failed')) {
      io.emit('job:completed', {
        jobId: parent.id,
        success: parent.status === 'completed',
        result: parent.status === 'completed' ? parent.result : null,
        error: parent.error || null,
        computeMs: parent.computeMs,
        creditsAwarded: parent.creditsAwarded,
        partitioned: true
      });
      dispatchWebhook(parent);
    }
  }

  io.emit('job:completed', {
    jobId: job.id,
    success: job.status === 'completed',
    result: job.status === 'completed' ? job.result : null,
    error: job.error,
    computeMs: job.computeMs,
    creditsAwarded: awarded,
    nodeId
  });

  pushEvent(job.status === 'completed' ? 'job_completed' : 'job_failed', {
    jobId: job.id,
    nodeId,
    credits: awarded,
    fraud: fraudSignals.length
  });
  clusterBus.publish('mesh:jobs', {
    action: job.status,
    jobId: job.id,
    type: job.type,
    nodeId,
    creditsAwarded: awarded
  }).catch(() => {});

  dispatchWebhook(job);
  recordTelemetrySample();
  processQueue();
  persistNow();
  broadcastNetworkState();

  return {
    ok: true,
    creditsAwarded: awarded,
    totalCredits: credits.get(nodeId) || 0,
    reputation: nodeId ? getRep(nodeId).score : 50,
    fraudSignals
  };
}

function submitJobRecord(body) {
  if (body.type === 'partitioned' || (body.type === 'cpu' && body.partition)) {
    const parts = Math.min(8, Math.max(2, Number(body.parts) || 3));
    const parentId = randomUUID();
    const childIds = [];
    const parent = {
      id: parentId,
      type: 'partitioned',
      payload: body.payload || {},
      priority: body.priority || 1,
      status: 'pending',
      createdAt: Date.now(),
      childIds,
      parts,
      webhookUrl: body.webhookUrl || null,
      webhookStatus: null,
      progress: 0,
      creditsAwarded: 0,
      result: null
    };
    jobs.set(parentId, parent);

    for (let i = 0; i < parts; i++) {
      const child = {
        id: randomUUID(),
        type: 'cpu',
        payload: { ...(typeof body.payload === 'object' ? body.payload : { raw: body.payload }), part: i, parts, parentId },
        priority: body.priority || 1,
        maxRetries: body.maxRetries ?? 2,
        attempt: 0,
        quorum: 1,
        status: 'pending',
        createdAt: Date.now(),
        assignedNode: null,
        result: null,
        creditsAwarded: 0,
        progress: 0,
        parentId
      };
      jobs.set(child.id, child);
      enqueueJobSorted(jobQueue, child);
      childIds.push(child.id);
    }

    processQueue();
    pushEvent('job_partitioned', { parentId, children: childIds.length });
    broadcastNetworkState();
    return { parentId, jobId: parentId, childIds, status: 'partitioned', parts, distributed: true };
  }

  const job = {
    id: randomUUID(),
    type: body.type,
    payload: body.payload || {},
    priority: body.priority || 1,
    maxRetries: body.maxRetries ?? 2,
    attempt: 0,
    quorum: body.quorum || 1,
    quorumParticipants: [],
    quorumSubmissions: [],
    webhookUrl: body.webhookUrl || null,
    webhookStatus: null,
    timeoutMs: body.timeoutMs || 60000,
    deadlineAt: body.deadlineMs ? Date.now() + Number(body.deadlineMs) : null,
    status: 'pending',
    createdAt: Date.now(),
    assignedNode: null,
    result: null,
    creditsAwarded: 0,
    progress: 0
  };
  jobs.set(job.id, job);
  const assigned = tryAssign(job);
  if (!assigned) enqueueJobSorted(jobQueue, job);
  pushEvent('job_submitted', { jobId: job.id, type: job.type, quorum: job.quorum });
  broadcastNetworkState();
  return { jobId: job.id, status: job.status, quorum: job.quorum, distributed: assigned };
}

// ===================== REST API =====================
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Infinity Mesh',
    version: '3.1.0-phase7',
    brand: 'Cloud Dynasty',
    phases: ['1-foundation', '2-coordination', '3-ai', '4-reputation', '5-visualization', '6-open-api', '7-hardened'],
    mode: 'unified-express-socket',
    instanceId: INSTANCE_ID,
    storage: persistence.getDriverInfo(),
    clusterBus: clusterBus.getBusInfo()
  });
});

app.get('/api/stats', (req, res) => {
  res.json(getNodeStats());
});

app.get('/api/metrics', (req, res) => {
  sweepTimedOutJobs();
  const s = getNodeStats();
  const lines = [
    '# HELP infinity_mesh_nodes_total Total registered volunteer nodes',
    '# TYPE infinity_mesh_nodes_total gauge',
    `infinity_mesh_nodes_total ${s.totalNodes}`,
    '# HELP infinity_mesh_nodes_online Currently online volunteer nodes',
    '# TYPE infinity_mesh_nodes_online gauge',
    `infinity_mesh_nodes_online ${s.onlineNodes}`,
    '# HELP infinity_mesh_jobs_pending Jobs waiting in scheduler queue',
    '# TYPE infinity_mesh_jobs_pending gauge',
    `infinity_mesh_jobs_pending ${s.pendingJobs}`,
    '# HELP infinity_mesh_jobs_active Jobs currently running on worker nodes',
    '# TYPE infinity_mesh_jobs_active gauge',
    `infinity_mesh_jobs_active ${s.activeJobs}`,
    '# HELP infinity_mesh_jobs_completed Total completed jobs',
    '# TYPE infinity_mesh_jobs_completed counter',
    `infinity_mesh_jobs_completed ${s.completedJobs}`,
    '# HELP infinity_mesh_jobs_failed Total failed or cancelled jobs',
    '# TYPE infinity_mesh_jobs_failed counter',
    `infinity_mesh_jobs_failed ${s.failedJobs}`,
    '# HELP infinity_mesh_credits_total Total volunteer compute credits awarded',
    '# TYPE infinity_mesh_credits_total counter',
    `infinity_mesh_credits_total ${s.totalCredits}`,
    '# HELP infinity_mesh_avg_compute_ms Average job compute latency in milliseconds',
    '# TYPE infinity_mesh_avg_compute_ms gauge',
    `infinity_mesh_avg_compute_ms ${s.avgComputeMs}`,
    '# HELP infinity_mesh_avg_reputation Average node reputation score (0-100)',
    '# TYPE infinity_mesh_avg_reputation gauge',
    `infinity_mesh_avg_reputation ${s.avgReputation}`,
    '# HELP infinity_mesh_http_requests_total Total HTTP requests handled under /api',
    '# TYPE infinity_mesh_http_requests_total counter',
    `infinity_mesh_http_requests_total ${httpRequestsTotal}`
  ];
  res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
  res.send(lines.join('\n') + '\n');
});

app.get('/api/nodes', (req, res) => {
  res.json(Array.from(nodes.values()).map(formatNodePublic));
});

app.post('/api/nodes/register', (req, res) => {
  const check = validateNodeInput(req.body);
  if (!check.valid) return res.status(400).json({ error: check.error });

  const body = req.body;
  const id = body.nodeId || randomUUID();
  const node = nodes.get(id) || {
    id,
    socketId: null,
    name: body.name || `Node-${id.slice(0, 6)}`,
    status: 'online',
    capabilities: body.capabilities || {},
    lastSeen: Date.now(),
    currentJob: null,
    registeredAt: Date.now()
  };
  node.lastSeen = Date.now();
  if (body.name) node.name = body.name;
  if (body.capabilities) node.capabilities = { ...node.capabilities, ...body.capabilities };
  node.status = 'online';
  nodes.set(id, node);
  if (!credits.has(id)) credits.set(id, 0);
  getRep(id);

  pushEvent('node_join', { nodeId: id, name: node.name });
  processQueue();
  persistNow();
  broadcastNetworkState();

  res.json({
    nodeId: id,
    credits: credits.get(id),
    reputation: getRep(id).score,
    message: 'Welcome to Infinity Mesh. Node registered successfully.'
  });
});

app.post('/api/nodes/heartbeat', (req, res) => {
  const body = req.body || {};
  const node = nodes.get(body.nodeId);
  if (!node) return res.status(404).json({ error: 'node not found' });

  node.lastSeen = Date.now();
  if (body.capabilities && typeof body.capabilities === 'object') {
    node.capabilities = { ...node.capabilities, ...body.capabilities };
  }
  if (body.status && ['online', 'paused'].includes(body.status) && !node.currentJob) {
    node.status = body.status;
  }
  if (node.status === 'online' && !node.currentJob) {
    processQueue();
  }
  res.json({ ok: true, serverTime: Date.now(), status: node.status });
});

app.post('/api/nodes/leave', (req, res) => {
  const body = req.body || {};
  const node = nodes.get(body.nodeId);
  if (!node) return res.json({ ok: true });

  node.status = 'offline';
  node.lastSeen = Date.now();
  if (node.currentJob) {
    const job = jobs.get(node.currentJob);
    if (job && job.status === 'running') {
      job.status = 'pending';
      job.assignedNode = null;
      if (Array.isArray(job.quorumParticipants)) {
        job.quorumParticipants = job.quorumParticipants.filter(id => id !== node.id);
      }
      enqueueJobSorted(jobQueue, job);
      pushEvent('job_requeued', { jobId: job.id, reason: 'node_left' });
    }
    node.currentJob = null;
  }
  pushEvent('node_leave', { nodeId: node.id, name: node.name });
  processQueue();
  broadcastNetworkState();
  res.json({ ok: true });
});

app.post('/api/jobs', (req, res) => {
  const check = validateJobInput(req.body);
  if (!check.valid) return res.status(400).json({ error: check.error, allowed: check.allowed });

  const result = submitJobRecord({
    ...req.body,
    priority: check.priority,
    maxRetries: check.maxRetries,
    quorum: check.quorum,
    webhookUrl: check.webhookUrl,
    timeoutMs: check.timeoutMs
  });
  res.status(201).json(result);
});

app.get('/api/jobs/recent', (req, res) => {
  const recent = Array.from(jobs.values())
    .sort((a, b) => (b.completedAt || b.startedAt || b.createdAt) - (a.completedAt || a.startedAt || a.createdAt))
    .slice(0, 30)
    .map(j => ({
      id: j.id,
      type: j.type,
      status: j.status,
      creditsAwarded: j.creditsAwarded,
      computeMs: j.computeMs,
      assignedNode: j.assignedNode,
      progress: j.progress,
      attempt: j.attempt || 0,
      quorum: j.quorum || 1,
      quorumConsensus: j.quorumConsensus || null,
      webhookStatus: j.webhookStatus || null,
      parentId: j.parentId || null,
      parts: j.parts || null,
      result: j.result || null,
      error: j.error || null,
      fraudSignals: j.fraudSignals || []
    }));
  res.json(recent);
});

app.get('/api/jobs/:id', (req, res) => {
  sweepTimedOutJobs();
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});

function cancelSingleJob(target) {
  const qIdx = jobQueue.findIndex(q => q.id === target.id);
  if (qIdx !== -1) jobQueue.splice(qIdx, 1);

  if (target.assignedNode) {
    const assigned = nodes.get(target.assignedNode);
    if (assigned) {
      if (assigned.currentJob === target.id) assigned.currentJob = null;
      if (assigned.status === 'busy') assigned.status = 'online';
    }
    recordNodeHistory(target.assignedNode, {
      jobId: target.id,
      type: target.type,
      status: 'cancelled',
      computeMs: target.startedAt ? Math.max(0, Date.now() - target.startedAt) : 0,
      creditsAwarded: 0,
      error: 'cancelled_by_user'
    });
  }

  target.assignedNode = null;
  target.status = 'failed';
  target.error = 'cancelled_by_user';
  target.completedAt = Date.now();
  target.progress = 100;

  io.emit('job:completed', {
    jobId: target.id,
    success: false,
    result: null,
    error: 'cancelled_by_user',
    computeMs: 0,
    creditsAwarded: 0,
    cancelled: true
  });
}

function cancelJobRecord(jobId) {
  sweepTimedOutJobs();
  const job = jobs.get(jobId);
  if (!job) return { ok: false, status: 404, error: 'Job not found' };
  if (job.status === 'completed' || job.status === 'failed') {
    return { ok: false, status: 409, error: 'Job already finalized' };
  }

  if (Array.isArray(job.childIds)) {
    for (const childId of job.childIds) {
      const child = jobs.get(childId);
      if (child && child.status !== 'completed' && child.status !== 'failed') {
        cancelSingleJob(child);
      }
    }
    job.status = 'failed';
    job.error = 'cancelled_by_user';
    job.completedAt = Date.now();
    job.progress = 100;
    io.emit('job:completed', {
      jobId: job.id,
      success: false,
      result: null,
      error: 'cancelled_by_user',
      computeMs: 0,
      creditsAwarded: 0,
      cancelled: true,
      partitioned: true
    });
  } else {
    cancelSingleJob(job);
  }

  pushEvent('job_cancelled', { jobId: job.id, type: job.type });
  pushAudit('info', 'job_cancelled', { jobId: job.id, type: job.type });
  dispatchWebhook(job);
  processQueue();
  persistNow();
  broadcastNetworkState();
  return { ok: true, jobId: job.id, status: job.status, error: job.error };
}

app.post('/api/jobs/:id/cancel', (req, res) => {
  const outcome = cancelJobRecord(req.params.id);
  if (!outcome.ok) return res.status(outcome.status).json({ error: outcome.error });
  res.json(outcome);
});

app.post('/api/jobs/claim', (req, res) => {
  const body = req.body || {};
  const node = nodes.get(body.nodeId);
  if (!node) return res.status(404).json({ error: 'node not registered' });
  node.lastSeen = Date.now();
  if (node.status === 'paused' || node.status === 'offline') {
    return res.json({ job: null, paused: node.status === 'paused' });
  }

  if (node.currentJob) {
    const j = jobs.get(node.currentJob);
    return res.json({ job: j || null });
  }
  for (const j of jobs.values()) {
    if (j.status === 'running' && j.assignedNode === node.id) {
      node.currentJob = j.id;
      node.status = 'busy';
      return res.json({ job: j });
    }
  }
  for (let i = 0; i < jobQueue.length; i++) {
    const job = jobQueue[i];
    if (scoreNodeForJob(node, job, getRep) > 0) {
      jobQueue.splice(i, 1);
      job.status = 'running';
      job.assignedNode = node.id;
      job.startedAt = Date.now();
      if ((job.quorum || 1) > 1) {
        job.quorumParticipants = Array.isArray(job.quorumParticipants) ? job.quorumParticipants : [];
        if (!job.quorumParticipants.includes(node.id)) job.quorumParticipants.push(node.id);
      }
      node.currentJob = job.id;
      node.status = 'busy';
      pushEvent('job_assigned', { jobId: job.id, nodeId: node.id, type: job.type });
      broadcastNetworkState();
      return res.json({ job });
    }
  }
  res.json({ job: null });
});

app.post('/api/jobs/progress', (req, res) => {
  const body = req.body || {};
  const job = jobs.get(body.jobId);
  if (job) {
    job.progress = Math.min(100, Math.max(0, Number(body.progress) || 0));
    job.progressMessage = body.message || null;
    io.emit('job:progress', { jobId: job.id, progress: job.progress, message: job.progressMessage });
  }
  res.json({ ok: true });
});

app.post('/api/jobs/result', (req, res) => {
  const body = req.body || {};
  const outcome = handleJobCompletion({
    jobId: body.jobId,
    nodeId: body.nodeId,
    success: Boolean(body.success),
    result: body.result,
    computeMs: Number(body.computeMs) || 0,
    error: body.error
  });
  if (!outcome.ok) return res.status(outcome.status || 400).json({ error: outcome.error });
  res.json(outcome);
});

app.get('/api/credits/:nodeId', (req, res) => {
  const id = req.params.nodeId;
  res.json({ nodeId: id, credits: credits.get(id) || 0, reputation: getRep(id) });
});

function computeNodeBadges(node, rep, creditCount) {
  const badges = [];
  if ((rep.success || 0) >= 1) badges.push('First Compute');
  if ((rep.success || 0) >= 10) badges.push('10+ Tasks');
  if ((creditCount || 0) >= 500) badges.push('500+ Credits');
  if ((rep.score || 0) >= 80 && (rep.success || 0) >= 3) badges.push('High Trust (80+)');
  if (node && node.capabilities && (node.capabilities.webgpu || node.capabilities.transformers)) {
    badges.push('AI / WebGPU Contributor');
  }
  return badges;
}

app.get('/api/nodes/:nodeId/history', (req, res) => {
  const id = req.params.nodeId;
  const node = nodes.get(id);
  const exists = Boolean(node || credits.has(id) || reputation.has(id) || nodeHistory.has(id));
  if (!exists) {
    return res.status(404).json({ error: 'node not found' });
  }
  const rep = getRep(id);
  const creditCount = credits.get(id) || 0;
  const totalAttempts = rep.success + rep.fail;
  const history = (nodeHistory.get(id) || []).slice(0, 30);
  const badges = computeNodeBadges(node, rep, creditCount);
  res.json({
    nodeId: id,
    name: node ? node.name : `Node-${id.slice(0, 6)}`,
    status: node ? formatNodePublic(node).status : 'offline',
    credits: creditCount,
    reputation: rep.score,
    successCount: rep.success,
    failCount: rep.fail,
    successRate: totalAttempts ? Math.round((rep.success / totalAttempts) * 100) : null,
    totalComputeMs: rep.totalMs,
    badges,
    history
  });
});

// Phase 5 Visualization
app.get('/api/viz/swarm', (req, res) => {
  const now = Date.now();
  const nodesArr = Array.from(nodes.values()).map(n => {
    const r = getRep(n.id);
    return {
      id: n.id,
      name: n.name,
      status: (n.status !== 'offline' && now - n.lastSeen > 45000) ? 'offline' : n.status,
      seed: parseInt((n.id.replace(/\D/g, '') || '1').slice(0, 6), 10) % 1000,
      credits: credits.get(n.id) || 0,
      reputation: r.score,
      caps: {
        webgpu: !!(n.capabilities && n.capabilities.webgpu),
        transformers: !!(n.capabilities && n.capabilities.transformers),
        wasm: !!(n.capabilities && n.capabilities.wasm),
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
  for (const n of nodes.values()) {
    if (n.status !== 'offline' && Array.isArray(n.p2pPeers)) {
      for (const peerId of n.p2pPeers) {
        if (nodes.has(peerId)) {
          links.push({ source: n.id, target: peerId, p2p: true });
        }
      }
    }
  }
  res.json({
    nodes: nodesArr,
    links,
    events: events.slice(0, 40),
    stats: getNodeStats(),
    ts: now
  });
});

// Phase 5 + 7 Analytics
app.get('/api/analytics', (req, res) => {
  const byType = {};
  let totalCompleted = 0;
  let totalFailed = 0;
  let totalMs = 0;

  for (const j of jobs.values()) {
    byType[j.type] = byType[j.type] || { total: 0, completed: 0, failed: 0, avgMs: 0, _ms: 0 };
    byType[j.type].total++;
    if (j.status === 'completed') {
      byType[j.type].completed++;
      byType[j.type]._ms += (j.computeMs || 0);
      totalCompleted++;
      totalMs += (j.computeMs || 0);
    }
    if (j.status === 'failed') {
      byType[j.type].failed++;
      totalFailed++;
    }
  }
  for (const k of Object.keys(byType)) {
    byType[k].avgMs = byType[k].completed ? Math.round(byType[k]._ms / byType[k].completed) : 0;
    delete byType[k]._ms;
  }

  const allNodes = Array.from(nodes.values());
  const now = Date.now();
  const onlineList = allNodes.filter(n => n.status !== 'offline' && now - n.lastSeen < 45000);
  const capabilitiesSummary = {
    webgpuNodes: onlineList.filter(n => n.capabilities?.webgpu).length,
    aiNodes: onlineList.filter(n => n.capabilities?.transformers).length,
    wasmNodes: onlineList.filter(n => n.capabilities?.wasm).length,
    totalCores: onlineList.reduce((s, n) => s + (Number(n.capabilities?.cores) || 1), 0)
  };

  const finished = totalCompleted + totalFailed;
  res.json({
    stats: getNodeStats(),
    successRate: finished ? Math.round((totalCompleted / finished) * 100) : 100,
    avgComputeMs: totalCompleted ? Math.round(totalMs / totalCompleted) : 0,
    capabilitiesSummary,
    byType,
    topNodes: allNodes
      .map(n => ({
        id: n.id,
        name: n.name,
        status: formatNodePublic(n).status,
        credits: credits.get(n.id) || 0,
        reputation: getRep(n.id).score
      }))
      .sort((a, b) => b.credits - a.credits)
      .slice(0, 10)
  });
});

app.get('/api/analytics/history', (req, res) => {
  if (telemetryHistory.length === 0) recordTelemetrySample();
  res.json({ samples: telemetryHistory.slice(-60) });
});

app.get('/api/audit', (req, res) => {
  res.json({
    auditEvents: auditLog.slice(0, 50),
    networkEvents: events.slice(0, 50)
  });
});

// Phase 6 + 7+ Open Developer API
app.get('/api/v1/status', (req, res) => {
  res.json({
    service: 'Infinity Mesh Open API',
    version: '3.1.0',
    allowedJobTypes: ALLOWED_JOB_TYPES,
    features: ['quorum-verification', 'hmac-webhooks', 'partitioned-jobs', 'webrtc-signaling', 'cluster-bus', 'batch-ai', 'timeout-recovery', 'key-revocation', 'prometheus-metrics', 'job-cancellation'],
    endpoints: [
      'GET  /api/v1/status',
      'GET  /api/v1/openapi.json',
      'GET  /api/metrics',
      'GET  /api/v1/nodes',
      'GET  /api/nodes/:nodeId/history',
      'POST /api/v1/jobs',
      'GET  /api/v1/jobs/:id',
      'POST /api/jobs/:id/cancel',
      'GET  /api/v1/keys',
      'POST /api/v1/keys',
      'DELETE /api/v1/keys/:prefix',
      'GET  /api/viz/swarm',
      'GET  /api/analytics',
      'GET  /api/analytics/history',
      'GET  /api/audit',
      'GET  /api/export'
    ],
    auth: 'Optional X-API-Key (validated via SHA-256 hash when provided)'
  });
});

app.get('/api/v1/openapi.json', (req, res) => {
  res.json({
    openapi: '3.0.3',
    info: { title: 'Infinity Mesh Developer API', version: '3.1.0' },
    paths: {
      '/api/v1/status': { get: { summary: 'API status and capabilities' } },
      '/api/metrics': { get: { summary: 'Prometheus text-format cluster metrics' } },
      '/api/v1/nodes': { get: { summary: 'List active volunteer nodes' } },
      '/api/nodes/{nodeId}/history': { get: { summary: 'Per-node contribution history, verified achievement badges, credits, and reputation stats' } },
      '/api/v1/jobs': {
        post: {
          summary: 'Submit a compute or AI inference job (supports quorum 1-3, batch payload.items, and signed webhookUrl)'
        }
      },
      '/api/v1/jobs/{id}': { get: { summary: 'Get job status, quorum consensus, webhook status, and result' } },
      '/api/jobs/{id}/cancel': { post: { summary: 'Cancel a pending or running job (and partitioned subtasks)' } },
      '/api/v1/keys': {
        get: { summary: 'List active API key metadata (prefixes and usage counts only)' },
        post: { summary: 'Generate a hashed developer API key' }
      },
      '/api/v1/keys/{prefix}': { delete: { summary: 'Revoke a developer API key by prefix' } },
      '/api/analytics': { get: { summary: 'Real-time network analytics' } },
      '/api/analytics/history': { get: { summary: 'Sampled telemetry history' } },
      '/api/export': { get: { summary: 'Export network snapshot' } }
    }
  });
});

app.get('/api/v1/nodes', (req, res) => {
  res.json(Array.from(nodes.values()).map(formatNodePublic));
});

app.post('/api/v1/jobs', (req, res) => {
  const check = validateJobInput(req.body);
  if (!check.valid) return res.status(400).json({ error: check.error, allowed: check.allowed });
  const result = submitJobRecord({
    ...req.body,
    priority: check.priority,
    maxRetries: check.maxRetries,
    quorum: check.quorum,
    webhookUrl: check.webhookUrl,
    timeoutMs: check.timeoutMs
  });
  res.status(201).json({ ...result, api: 'v1' });
});

app.get('/api/v1/jobs/:id', (req, res) => {
  sweepTimedOutJobs();
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});

app.get('/api/v1/keys', (req, res) => {
  const list = Array.from(apiKeys.values())
    .map(rec => ({
      prefix: rec.prefix,
      name: rec.name,
      calls: rec.calls || 0,
      created: rec.created || null,
      lastUsedAt: rec.lastUsedAt || null
    }))
    .sort((a, b) => (b.created || 0) - (a.created || 0));
  res.json({ keys: list });
});

app.post('/api/v1/keys', (req, res) => {
  const body = req.body || {};
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 40) : 'dev';
  const { rawKey, keyHash, prefix } = generateApiKey();
  apiKeys.set(keyHash, { name: name || 'dev', prefix, created: Date.now(), calls: 0 });
  pushAudit('info', 'api_key_created', { name: name || 'dev', prefix });
  persistNow();
  res.status(201).json({
    apiKey: rawKey,
    prefix,
    note: 'Store securely. Only SHA-256 hash is persisted on server.'
  });
});

app.delete('/api/v1/keys/:prefix', (req, res) => {
  const targetPrefix = String(req.params.prefix || '');
  let revoked = null;
  for (const [keyHash, rec] of apiKeys.entries()) {
    if (rec && rec.prefix === targetPrefix) {
      apiKeys.delete(keyHash);
      revoked = { prefix: rec.prefix, name: rec.name };
      break;
    }
  }
  if (!revoked) {
    return res.status(404).json({ error: 'API key prefix not found' });
  }
  pushAudit('medium', 'api_key_revoked', revoked);
  persistNow();
  res.json({ ok: true, revoked });
});

app.get('/api/export', (req, res) => {
  res.json({
    exportedAt: Date.now(),
    stats: getNodeStats(),
    nodes: Array.from(nodes.values()).map(n => ({
      id: n.id, name: n.name, credits: credits.get(n.id) || 0, reputation: getRep(n.id)
    })),
    recentJobs: Array.from(jobs.values()).slice(-30)
  });
});

// Return clean JSON 404 for unknown API paths
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// ===================== SOCKET.IO =====================
io.on('connection', (socket) => {
  socket.on('node:register', (data = {}) => {
    const check = validateNodeInput(data);
    if (!check.valid) return socket.emit('node:error', { error: check.error });

    const nodeId = data.nodeId || randomUUID();
    const existing = nodes.get(nodeId);
    const node = existing || {
      id: nodeId,
      socketId: socket.id,
      name: data.name || `Node-${nodeId.slice(0, 6)}`,
      status: 'online',
      capabilities: data.capabilities || {},
      registeredAt: Date.now(),
      lastSeen: Date.now(),
      currentJob: null
    };
    node.socketId = socket.id;
    node.status = 'online';
    node.lastSeen = Date.now();
    if (data.name) node.name = data.name;
    if (data.capabilities) node.capabilities = { ...node.capabilities, ...data.capabilities };

    nodes.set(nodeId, node);
    if (!credits.has(nodeId)) credits.set(nodeId, 0);
    getRep(nodeId);

    socket.nodeId = nodeId;
    socket.join(`node:${nodeId}`);

    socket.emit('node:registered', {
      nodeId,
      credits: credits.get(nodeId),
      reputation: getRep(nodeId).score,
      message: 'Welcome to Infinity Mesh. Your device is now a volunteer compute node.'
    });

    pushEvent('node_join', { nodeId, name: node.name });
    broadcastNetworkState();
    // Share online socket peers for optional WebRTC DataChannel mesh
    const onlinePeers = Array.from(nodes.values())
      .filter(n => n.id !== nodeId && n.socketId && n.status !== 'offline')
      .map(n => n.id);
    socket.emit('webrtc:peers', { peers: onlinePeers });
    socket.broadcast.emit('webrtc:peer-joined', { peerId: nodeId });
    processQueue();
  });

  socket.on('webrtc:offer', (data = {}) => {
    const target = nodes.get(data.targetNodeId);
    if (target && target.socketId && socket.nodeId) {
      io.to(target.socketId).emit('webrtc:offer', {
        fromNodeId: socket.nodeId,
        offer: data.offer
      });
    }
  });

  socket.on('webrtc:answer', (data = {}) => {
    const target = nodes.get(data.targetNodeId);
    if (target && target.socketId && socket.nodeId) {
      io.to(target.socketId).emit('webrtc:answer', {
        fromNodeId: socket.nodeId,
        answer: data.answer
      });
    }
  });

  socket.on('webrtc:ice', (data = {}) => {
    const target = nodes.get(data.targetNodeId);
    if (target && target.socketId && socket.nodeId) {
      io.to(target.socketId).emit('webrtc:ice', {
        fromNodeId: socket.nodeId,
        candidate: data.candidate
      });
    }
  });

  socket.on('node:p2p-status', (data = {}) => {
    const node = nodes.get(socket.nodeId);
    if (node && Array.isArray(data.peers)) {
      node.p2pPeers = data.peers.slice(0, 16);
      broadcastNetworkState();
    }
  });

  socket.on('node:heartbeat', (data = {}) => {
    const node = nodes.get(socket.nodeId || data.nodeId);
    if (node) {
      node.lastSeen = Date.now();
      if (data.capabilities && typeof data.capabilities === 'object') {
        node.capabilities = { ...node.capabilities, ...data.capabilities };
      }
      if (data.status && ['online', 'paused'].includes(data.status) && !node.currentJob) {
        node.status = data.status;
      }
    }
  });

  socket.on('node:pause', () => {
    const node = nodes.get(socket.nodeId);
    if (node && !node.currentJob) {
      node.status = 'paused';
      broadcastNetworkState();
    }
  });

  socket.on('node:resume', () => {
    const node = nodes.get(socket.nodeId);
    if (node && !node.currentJob) {
      node.status = 'online';
      node.lastSeen = Date.now();
      broadcastNetworkState();
      processQueue();
    }
  });

  socket.on('node:updateCapabilities', (caps) => {
    const node = nodes.get(socket.nodeId);
    if (node && caps && typeof caps === 'object') {
      node.capabilities = { ...node.capabilities, ...caps };
      broadcastNetworkState();
    }
  });

  socket.on('job:result', (data = {}) => {
    handleJobCompletion({
      jobId: data.jobId,
      nodeId: socket.nodeId || data.nodeId,
      success: Boolean(data.success),
      result: data.result,
      computeMs: Number(data.computeMs) || 0,
      error: data.error
    });
  });

  socket.on('job:progress', (data = {}) => {
    const job = jobs.get(data.jobId);
    if (job) {
      job.progress = Math.min(100, Math.max(0, Number(data.progress) || 0));
      job.progressMessage = data.message || null;
    }
    io.emit('job:progress', { ...data, nodeId: socket.nodeId });
  });

  socket.on('disconnect', () => {
    const nodeId = socket.nodeId;
    if (nodeId && nodes.has(nodeId)) {
      const node = nodes.get(nodeId);
      node.status = 'offline';
      node.lastSeen = Date.now();
      if (node.currentJob) {
        const job = jobs.get(node.currentJob);
        if (job && job.status === 'running') {
          job.status = 'pending';
          job.assignedNode = null;
          if (Array.isArray(job.quorumParticipants)) {
            job.quorumParticipants = job.quorumParticipants.filter(id => id !== node.id);
          }
          enqueueJobSorted(jobQueue, job);
          pushEvent('job_requeued', { jobId: job.id, reason: 'socket_disconnect' });
        }
        node.currentJob = null;
      }
      broadcastNetworkState();
      processQueue();
    }
  });
});

// Stale node & deadline cleaner
setInterval(() => {
  const now = Date.now();
  for (const [, node] of nodes) {
    if (node.status !== 'offline' && now - node.lastSeen > 45000) {
      node.status = 'offline';
      if (node.currentJob) {
        const job = jobs.get(node.currentJob);
        if (job && job.status === 'running') {
          job.status = 'pending';
          job.assignedNode = null;
          if (Array.isArray(job.quorumParticipants)) {
            job.quorumParticipants = job.quorumParticipants.filter(id => id !== node.id);
          }
          enqueueJobSorted(jobQueue, job);
          pushEvent('job_requeued', { jobId: job.id, reason: 'node_stale' });
        }
        node.currentJob = null;
      }
    }
  }
  processQueue();
  broadcastNetworkState();
}, 5000);

// Static frontend serving
app.use(express.static(FRONTEND));
app.get('*', (req, res) => {
  res.sendFile(path.join(FRONTEND, 'index.html'));
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`
╔══════════════════════════════════════════════════════════╗
║   INFINITY MESH — Mobile Volunteer Inference Grid        ║
║   Cloud Dynasty Edition · v3.1.0 (Phase 7 Hardened)      ║
║   Running on http://0.0.0.0:${PORT}                        ║
║   Beyond Boundaries. Beyond Time.                        ║
╚══════════════════════════════════════════════════════════╝
    `);
  });
}

module.exports = app;
module.exports.app = app;
module.exports.server = server;
