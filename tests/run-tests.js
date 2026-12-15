/**
 * Infinity Mesh (Phases 1–7) — Comprehensive Automated Verification Suite
 */

const http = require('http');
const { io } = require('socket.io-client');

const BASE = process.env.IM_URL || 'http://127.0.0.1:3000';
let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) {
    console.log('  ✓', msg);
    passed++;
  } else {
    console.log('  ✗', msg);
    failed++;
  }
}

function request(method, path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE);
    const opts = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      method,
      headers: { 'Content-Type': 'application/json', ...headers }
    };
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, headers: res.headers, body: data ? JSON.parse(data) : null });
        } catch {
          resolve({ status: res.statusCode, headers: res.headers, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function run() {
  console.log('\n══ Infinity Mesh Phase 7 Verification ══\n');
  console.log('Target:', BASE);

  // 1. Health & Stats
  console.log('\n[1] Health & Stats');
  const h = await request('GET', '/api/health');
  assert(h.status === 200, 'health status 200');
  assert(h.body && h.body.service === 'Infinity Mesh', 'service name');
  assert(h.body.brand === 'Cloud Dynasty', 'Cloud Dynasty brand');
  assert(h.body.instanceId && h.body.clusterBus && h.body.clusterBus.mode === 'in-memory', 'health reports instanceId and clusterBus');

  const s = await request('GET', '/api/stats');
  assert(s.status === 200 && typeof s.body.totalNodes === 'number', 'stats endpoint valid');
  assert(s.headers['x-ratelimit-limit'], 'rate-limit header present on /api/stats');

  // 2. Validation & 404
  console.log('\n[2] Validation & API 404');
  const badJob = await request('POST', '/api/jobs', { type: 'invalid_type_xyz', payload: {} });
  assert(badJob.status === 400, 'rejects unsupported job type with 400');

  const missingApi = await request('GET', '/api/nonexistent-route');
  assert(missingApi.status === 404 && missingApi.body && missingApi.body.error, 'unknown /api/* returns JSON 404');

  // 3. HTTP Node Lifecycle + Job Claim + Result + Leave
  console.log('\n[3] HTTP Node Lifecycle (Register, Heartbeat, Claim, Result, Leave)');
  const reg = await request('POST', '/api/nodes/register', {
    name: 'HttpTestNode',
    capabilities: { cores: 4, wasm: true, webgpu: false, memoryGB: 8 }
  });
  assert(reg.status === 200 && reg.body.nodeId, 'HTTP node registered');
  const httpNodeId = reg.body.nodeId;

  const hbPause = await request('POST', '/api/nodes/heartbeat', { nodeId: httpNodeId, status: 'paused' });
  assert(hbPause.status === 200 && hbPause.body.status === 'paused', 'node pause via heartbeat');

  const pausedClaim = await request('POST', '/api/jobs/claim', { nodeId: httpNodeId });
  assert(pausedClaim.status === 200 && pausedClaim.body.job === null && pausedClaim.body.paused === true, 'paused node does not receive jobs');

  await request('POST', '/api/nodes/heartbeat', { nodeId: httpNodeId, status: 'online' });

  const jobRes = await request('POST', '/api/jobs', { type: 'wasm', payload: { rounds: 10000 }, priority: 8 });
  assert(jobRes.status === 201 && jobRes.body.jobId, 'wasm job submitted');

  const claim = await request('POST', '/api/jobs/claim', { nodeId: httpNodeId });
  assert(claim.status === 200 && claim.body.job && claim.body.job.id === jobRes.body.jobId, 'HTTP node claimed assigned job');

  const prog = await request('POST', '/api/jobs/progress', { jobId: jobRes.body.jobId, progress: 50, message: 'halfway' });
  assert(prog.status === 200 && prog.body.ok === true, 'progress updated');

  const done = await request('POST', '/api/jobs/result', {
    jobId: jobRes.body.jobId,
    nodeId: httpNodeId,
    success: true,
    result: { type: 'wasm', checksum: 98765 },
    computeMs: 420
  });
  assert(done.status === 200 && done.body.creditsAwarded > 0, 'credits awarded after completion');

  // 4. Partitioned Job Aggregation
  console.log('\n[4] Partitioned Job & Parent Aggregation');
  const partJob = await request('POST', '/api/jobs', {
    type: 'partitioned',
    parts: 2,
    payload: { size: 16, iterations: 1 }
  });
  assert(partJob.status === 201 && partJob.body.parentId && partJob.body.childIds.length === 2, 'partitioned job created 2 subtasks');

  for (let i = 0; i < 2; i++) {
    const c = await request('POST', '/api/jobs/claim', { nodeId: httpNodeId });
    assert(c.body.job && partJob.body.childIds.includes(c.body.job.id), `claimed subtask ${i + 1}`);
    await request('POST', '/api/jobs/result', {
      jobId: c.body.job.id,
      nodeId: httpNodeId,
      success: true,
      result: { checksum: 100 + i },
      computeMs: 150
    });
  }
  const parentCheck = await request('GET', `/api/jobs/${partJob.body.parentId}`);
  assert(
    parentCheck.status === 200 &&
    parentCheck.body.status === 'completed' &&
    parentCheck.body.result &&
    parentCheck.body.result.aggregatedChecksum === 201,
    'parent partitioned job aggregated child results'
  );

  // 5. Retry & Anti-Fraud
  console.log('\n[5] Automatic Retry & Anti-Fraud Detection');
  const retryJob = await request('POST', '/api/jobs', { type: 'cpu', payload: { size: 8 }, maxRetries: 1 });
  const rc1 = await request('POST', '/api/jobs/claim', { nodeId: httpNodeId });
  assert(rc1.body.job && rc1.body.job.id === retryJob.body.jobId, 'claimed retryable job');
  const fail1 = await request('POST', '/api/jobs/result', {
    jobId: retryJob.body.jobId,
    nodeId: httpNodeId,
    success: false,
    error: 'transient_error',
    computeMs: 50
  });
  assert(fail1.status === 200 && fail1.body.retried === true, 'failed job re-queued for retry');

  const rc2 = await request('POST', '/api/jobs/claim', { nodeId: httpNodeId });
  assert(rc2.body.job && rc2.body.job.id === retryJob.body.jobId, 'reclaimed retried job');
  const fraudDone = await request('POST', '/api/jobs/result', {
    jobId: retryJob.body.jobId,
    nodeId: httpNodeId,
    success: true,
    result: {}, // empty result triggers high fraud signal
    computeMs: 10
  });
  assert(
    fraudDone.status === 200 &&
    fraudDone.body.creditsAwarded === 0 &&
    Array.isArray(fraudDone.body.fraudSignals) &&
    fraudDone.body.fraudSignals.some(x => x.code === 'empty_result'),
    'anti-fraud flagged empty_result and withheld credits'
  );

  const leaveRes = await request('POST', '/api/nodes/leave', { nodeId: httpNodeId });
  assert(leaveRes.status === 200 && leaveRes.body.ok === true, 'HTTP node left cleanly');

  // 6. Phase 5, 6 & 7 Analytics, Swarm, Open API & Hashed Keys
  console.log('\n[6] Swarm Viz, Analytics, Audit & Open Developer API v1');
  const viz = await request('GET', '/api/viz/swarm');
  assert(viz.status === 200 && Array.isArray(viz.body.nodes), 'viz swarm endpoint valid');

  const analytics = await request('GET', '/api/analytics');
  assert(analytics.status === 200 && typeof analytics.body.successRate === 'number' && analytics.body.capabilitiesSummary, 'analytics summary valid');

  const audit = await request('GET', '/api/audit');
  assert(audit.status === 200 && Array.isArray(audit.body.auditEvents) && audit.body.auditEvents.length > 0, 'audit log recorded events');

  const v1Status = await request('GET', '/api/v1/status');
  assert(v1Status.status === 200 && v1Status.body.version === '3.1.0', 'v1 status endpoint valid');

  const openapi = await request('GET', '/api/v1/openapi.json');
  assert(openapi.status === 200 && openapi.body.openapi === '3.0.3', 'OpenAPI 3.0.3 spec valid');

  const keyRes = await request('POST', '/api/v1/keys', { name: 'test-suite' });
  assert(keyRes.status === 201 && keyRes.body.apiKey && keyRes.body.apiKey.startsWith('im_'), 'API key generated');

  const v1BadAuth = await request('POST', '/api/v1/jobs', { type: 'cpu', payload: { size: 8 } }, { 'X-API-Key': 'im_invalid_key' });
  assert(v1BadAuth.status === 401, 'invalid X-API-Key rejected with 401');

  const v1GoodAuth = await request('POST', '/api/v1/jobs', { type: 'cpu', payload: { size: 8 } }, { 'X-API-Key': keyRes.body.apiKey });
  assert(v1GoodAuth.status === 201 && v1GoodAuth.body.jobId, 'valid hashed X-API-Key accepted');

  const v1GetJob = await request('GET', `/api/v1/jobs/${v1GoodAuth.body.jobId}`);
  assert(v1GetJob.status === 200 && v1GetJob.body.id === v1GoodAuth.body.jobId, 'v1 GET /api/v1/jobs/:id valid');

  // Drain v1GoodAuth job so queue stays clean for downstream suites
  const v1Worker = (await request('POST', '/api/nodes/register', { name: 'V1DrainNode', capabilities: { cores: 2 } })).body.nodeId;
  const v1Claim = await request('POST', '/api/jobs/claim', { nodeId: v1Worker });
  if (v1Claim.body?.job?.id) {
    await request('POST', '/api/jobs/result', {
      jobId: v1Claim.body.job.id,
      nodeId: v1Worker,
      success: true,
      result: { checksum: 555 },
      computeMs: 110
    });
  }
  await request('POST', '/api/nodes/leave', { nodeId: v1Worker });

  // 7. Socket.IO node registration + job cycle
  console.log('\n[7] Socket.IO Real-Time Node Registration & Job Cycle');
  await new Promise((resolve) => {
    const socket = io(BASE, { transports: ['websocket'], timeout: 5000 });
    let registered = false;
    let jobReceived = false;
    let finished = false;
    const timer = setTimeout(() => {
      socket.close();
      assert(registered, 'Socket.IO node registered');
      assert(jobReceived, 'Socket.IO job assigned to node');
      resolve();
    }, 6000);

    socket.on('connect', () => {
      socket.emit('node:register', {
        name: 'SocketTestNode',
        capabilities: { cores: 8, webgpu: true, wasm: true, memoryGB: 16 }
      });
    });

    socket.on('node:registered', (data) => {
      registered = !!data.nodeId;
      request('POST', '/api/jobs', {
        type: 'cpu',
        payload: { size: 16, iterations: 1 },
        priority: 10
      }).catch(() => {});
    });

    socket.on('job:assign', (job) => {
      jobReceived = true;
      socket.emit('job:result', {
        jobId: job.jobId,
        success: true,
        result: { checksum: 4242, note: 'socket test' },
        computeMs: 140
      });
      if (!finished) {
        finished = true;
        setTimeout(() => {
          clearTimeout(timer);
          socket.close();
          assert(registered, 'Socket.IO node registered');
          assert(jobReceived, 'Socket.IO job assigned to node');
          resolve();
        }, 300);
      }
    });
  });

  // 8. Quorum Verification (3-node majority) & Signed Webhook Delivery
  console.log('\n[8] Quorum Consensus (3-Node Majority) & Signed Webhook Delivery');
  const badWebhook = await request('POST', '/api/jobs', {
    type: 'cpu',
    payload: { size: 8 },
    webhookUrl: 'http://169.254.169.254/latest/meta-data/'
  });
  assert(badWebhook.status === 400, 'rejects restricted metadata webhookUrl with 400');

  let webhookReceived = null;
  let webhookSignature = null;
  const hookServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      webhookSignature = req.headers['x-infinitymesh-signature'];
      try { webhookReceived = JSON.parse(body); } catch {}
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    });
  });
  await new Promise((resolve) => hookServer.listen(0, '127.0.0.1', resolve));
  const hookPort = hookServer.address().port;

  const q1 = (await request('POST', '/api/nodes/register', { name: 'QNode1', capabilities: { cores: 4, wasm: true } })).body.nodeId;
  const q2 = (await request('POST', '/api/nodes/register', { name: 'QNode2', capabilities: { cores: 4, wasm: true } })).body.nodeId;
  const q3 = (await request('POST', '/api/nodes/register', { name: 'QNode3', capabilities: { cores: 4, wasm: true } })).body.nodeId;

  const qJobRes = await request('POST', '/api/jobs', {
    type: 'wasm',
    payload: { rounds: 5000 },
    priority: 10,
    quorum: 3,
    webhookUrl: `http://127.0.0.1:${hookPort}/webhook`
  });
  assert(qJobRes.status === 201 && qJobRes.body.quorum === 3, 'quorum=3 job submitted with webhookUrl');
  const qJobId = qJobRes.body.jobId;

  // Claim 1 by q1 (if already auto-assigned to q1/q2/q3, claim returns its assigned job or grabs from queue)
  const qc1 = await request('POST', '/api/jobs/claim', { nodeId: q1 });
  const firstHolder = qc1.body.job && qc1.body.job.id === qJobId ? q1 : null;
  // Find whichever node currently holds or can claim slot 1
  let slot1Node = firstHolder;
  if (!slot1Node) {
    const qc2Check = await request('POST', '/api/jobs/claim', { nodeId: q2 });
    if (qc2Check.body.job && qc2Check.body.job.id === qJobId) slot1Node = q2;
    else {
      const qc3Check = await request('POST', '/api/jobs/claim', { nodeId: q3 });
      if (qc3Check.body.job && qc3Check.body.job.id === qJobId) slot1Node = q3;
    }
  }
  assert(!!slot1Node, 'first distinct node claimed quorum slot 1');

  const vote1 = await request('POST', '/api/jobs/result', {
    jobId: qJobId,
    nodeId: slot1Node,
    success: true,
    result: { type: 'wasm', checksum: 7777 },
    computeMs: 250
  });
  assert(vote1.status === 200 && vote1.body.quorumPending === true && vote1.body.votes === 1, 'quorum vote 1 recorded as pending');

  const sameNodeReclaim = await request('POST', '/api/jobs/claim', { nodeId: slot1Node });
  assert(!sameNodeReclaim.body.job || sameNodeReclaim.body.job.id !== qJobId, 'same node prevented from claiming duplicate quorum slot');

  const remaining = [q1, q2, q3].filter(id => id !== slot1Node);
  const slot2Node = remaining[0];
  const slot3Node = remaining[1];

  const qc2 = await request('POST', '/api/jobs/claim', { nodeId: slot2Node });
  assert(qc2.body.job && qc2.body.job.id === qJobId, 'second distinct node claimed quorum slot 2');
  const vote2 = await request('POST', '/api/jobs/result', {
    jobId: qJobId,
    nodeId: slot2Node,
    success: true,
    result: { type: 'wasm', checksum: 9999 }, // dissenting result
    computeMs: 220
  });
  assert(vote2.status === 200 && vote2.body.quorumPending === true && vote2.body.votes === 2, 'quorum vote 2 (dissenting) recorded as pending');

  const qc3 = await request('POST', '/api/jobs/claim', { nodeId: slot3Node });
  assert(qc3.body.job && qc3.body.job.id === qJobId, 'third distinct node claimed quorum slot 3');
  const vote3 = await request('POST', '/api/jobs/result', {
    jobId: qJobId,
    nodeId: slot3Node,
    success: true,
    result: { type: 'wasm', checksum: 7777 }, // matches slot1Node -> 2/3 majority
    computeMs: 240
  });
  assert(
    vote3.status === 200 &&
    vote3.body.quorumAgreed === true &&
    vote3.body.creditsAwarded > 0 &&
    vote3.body.quorumConsensus &&
    vote3.body.quorumConsensus.matched === 2 &&
    vote3.body.quorumConsensus.dissentingNodes.includes(slot2Node),
    'quorum=3 reached 2/3 majority consensus and flagged dissenting node'
  );

  // Allow async webhook delivery to complete
  await new Promise((r) => setTimeout(r, 400));
  assert(
    webhookReceived &&
    webhookReceived.event === 'job.completed' &&
    webhookReceived.jobId === qJobId &&
    webhookReceived.quorumConsensus &&
    webhookReceived.quorumConsensus.agreed === true &&
    typeof webhookSignature === 'string' &&
    webhookSignature.startsWith('sha256='),
    'HMAC-SHA256 signed webhook delivered on job completion'
  );

  await request('POST', '/api/nodes/leave', { nodeId: q1 });
  await request('POST', '/api/nodes/leave', { nodeId: q2 });
  await request('POST', '/api/nodes/leave', { nodeId: q3 });
  hookServer.close();

  // 9. Replay Protection, Job Ownership & Telemetry History
  console.log('\n[9] Replay Protection, Ownership Enforcement & Telemetry History');
  const ownerNode = (await request('POST', '/api/nodes/register', { name: 'OwnerNode', capabilities: { cores: 4, wasm: true } })).body.nodeId;
  const attackerNode = (await request('POST', '/api/nodes/register', { name: 'AttackerNode', capabilities: { cores: 2 } })).body.nodeId;

  const secJob = await request('POST', '/api/jobs', { type: 'wasm', payload: { rounds: 1000 }, priority: 9 });
  const ownerClaim = await request('POST', '/api/jobs/claim', { nodeId: ownerNode });
  const assignedNodeId = ownerClaim.body.job && ownerClaim.body.job.id === secJob.body.jobId ? ownerNode : attackerNode;
  const nonOwnerId = assignedNodeId === ownerNode ? attackerNode : ownerNode;
  if (assignedNodeId === attackerNode) {
    await request('POST', '/api/jobs/claim', { nodeId: attackerNode });
  }

  const spoofSubmit = await request('POST', '/api/jobs/result', {
    jobId: secJob.body.jobId,
    nodeId: nonOwnerId,
    success: true,
    result: { type: 'wasm', checksum: 111 },
    computeMs: 100
  });
  assert(spoofSubmit.status === 403, 'blocks result submission from unassigned node with 403');

  const validSubmit = await request('POST', '/api/jobs/result', {
    jobId: secJob.body.jobId,
    nodeId: assignedNodeId,
    success: true,
    result: { type: 'wasm', checksum: 222 },
    computeMs: 120
  });
  assert(validSubmit.status === 200 && validSubmit.body.creditsAwarded > 0, 'assigned owner completed job cleanly');

  const replaySubmit = await request('POST', '/api/jobs/result', {
    jobId: secJob.body.jobId,
    nodeId: assignedNodeId,
    success: true,
    result: { type: 'wasm', checksum: 222 },
    computeMs: 120
  });
  assert(replaySubmit.status === 409, 'blocks duplicate result replay with 409');

  const histRes = await request('GET', '/api/analytics/history');
  assert(histRes.status === 200 && Array.isArray(histRes.body.samples) && histRes.body.samples.length > 0, 'analytics history returns real sampled telemetry');

  await request('POST', '/api/nodes/leave', { nodeId: ownerNode });
  await request('POST', '/api/nodes/leave', { nodeId: attackerNode });

  // 10. Per-Node Contribution History & Batch Text Processing
  console.log('\n[10] Per-Node Contribution History & Batch Job Flow');
  const histNode = (await request('POST', '/api/nodes/register', { name: 'HistNode', capabilities: { cores: 4, wasm: true } })).body.nodeId;
  const batchJob = await request('POST', '/api/jobs', {
    type: 'llm-tiny',
    payload: { items: ['infinity mesh network', 'mesh edge worker'] },
    priority: 9
  });
  assert(batchJob.status === 201 && batchJob.body.jobId, 'batch llm-tiny job submitted');

  const hClaim = await request('POST', '/api/jobs/claim', { nodeId: histNode });
  assert(hClaim.body.job && hClaim.body.job.id === batchJob.body.jobId, 'node claimed batch job');

  await request('POST', '/api/jobs/result', {
    jobId: batchJob.body.jobId,
    nodeId: histNode,
    success: true,
    result: { type: 'llm-tiny', batch: true, batchSize: 2, totalTokens: 6 },
    computeMs: 135
  });

  const nodeHist = await request('GET', `/api/nodes/${histNode}/history`);
  assert(
    nodeHist.status === 200 &&
    nodeHist.body.successCount >= 1 &&
    Array.isArray(nodeHist.body.history) &&
    nodeHist.body.history.some(entry => entry.jobId === batchJob.body.jobId && entry.status === 'completed'),
    'node history returns real completed contribution records'
  );

  const missingHist = await request('GET', '/api/nodes/nonexistent-node-xyz/history');
  assert(missingHist.status === 404, 'node history returns 404 for unknown nodeId');

  await request('POST', '/api/nodes/leave', { nodeId: histNode });

  // 11. Running-Job Timeout Recovery & API Key Listing / Revocation
  console.log('\n[11] Running-Job Timeout Recovery & API Key Revocation');
  const toNode = (await request('POST', '/api/nodes/register', { name: 'TimeoutNode', capabilities: { cores: 4, wasm: true } })).body.nodeId;
  const toJob = await request('POST', '/api/jobs', {
    type: 'cpu',
    payload: { size: 8 },
    priority: 10,
    maxRetries: 0,
    timeoutMs: 250
  });
  const toClaim = await request('POST', '/api/jobs/claim', { nodeId: toNode });
  assert(toClaim.body.job && toClaim.body.job.id === toJob.body.jobId, 'claimed timeout test job');

  await new Promise((r) => setTimeout(r, 320));
  const toStatus = await request('GET', `/api/jobs/${toJob.body.jobId}`);
  assert(toStatus.status === 200 && toStatus.body.status === 'failed' && toStatus.body.error === 'execution_timeout', 'running job exceeding timeoutMs marked failed with execution_timeout');

  const toHist = await request('GET', `/api/nodes/${toNode}/history`);
  assert(toHist.status === 200 && toHist.body.status === 'online' && toHist.body.failCount >= 1, 'timed-out job freed node cleanly and updated failure history');
  await request('POST', '/api/nodes/leave', { nodeId: toNode });

  const keysList = await request('GET', '/api/v1/keys');
  assert(
    keysList.status === 200 &&
    Array.isArray(keysList.body.keys) &&
    keysList.body.keys.some(k => k.prefix === keyRes.body.prefix) &&
    keysList.body.keys.every(k => !k.keyHash && !k.apiKey),
    'GET /api/v1/keys lists key metadata without exposing secrets or hashes'
  );

  const revokeRes = await request('DELETE', `/api/v1/keys/${encodeURIComponent(keyRes.body.prefix)}`);
  assert(revokeRes.status === 200 && revokeRes.body.ok === true, 'DELETE /api/v1/keys/:prefix revokes key');

  const revokedAuth = await request('POST', '/api/v1/jobs', { type: 'cpu', payload: { size: 8 } }, { 'X-API-Key': keyRes.body.apiKey });
  assert(revokedAuth.status === 401, 'revoked X-API-Key is rejected with 401');

  const revokeMissing = await request('DELETE', '/api/v1/keys/im_doesnotexist');
  assert(revokeMissing.status === 404, 'revoking unknown API key prefix returns 404');

  // 12. Prometheus Metrics, Job Cancellation & Verified Achievement Badges
  console.log('\n[12] Prometheus Metrics, Job Cancellation & Verified Badges');
  const metricsRes = await request('GET', '/api/metrics');
  assert(
    metricsRes.status === 200 &&
    typeof metricsRes.headers['content-type'] === 'string' &&
    metricsRes.headers['content-type'].includes('text/plain') &&
    typeof metricsRes.body === 'string' &&
    metricsRes.body.includes('infinity_mesh_nodes_total') &&
    metricsRes.body.includes('infinity_mesh_jobs_completed') &&
    metricsRes.body.includes('infinity_mesh_http_requests_total'),
    'GET /api/metrics exposes real Prometheus metrics in text/plain format'
  );

  const cancelTarget = await request('POST', '/api/jobs', { type: 'webgpu', payload: { size: 16 }, priority: 1 });
  assert(cancelTarget.status === 201 && cancelTarget.body.status === 'pending', 'queued job ready for cancellation check');

  const cancelOk = await request('POST', `/api/jobs/${cancelTarget.body.jobId}/cancel`);
  assert(cancelOk.status === 200 && cancelOk.body.ok === true && cancelOk.body.status === 'failed' && cancelOk.body.error === 'cancelled_by_user', 'POST /api/jobs/:id/cancel cancels pending job cleanly');

  const cancelReplay = await request('POST', `/api/jobs/${cancelTarget.body.jobId}/cancel`);
  assert(cancelReplay.status === 409, 'cancelling an already finalized job returns 409');

  const cancelMissing = await request('POST', '/api/jobs/nonexistent-job-xyz/cancel');
  assert(cancelMissing.status === 404, 'cancelling unknown job returns 404');

  const badgeNode = (await request('POST', '/api/nodes/register', {
    name: 'BadgeNode',
    capabilities: { cores: 4, webgpu: true, transformers: true }
  })).body.nodeId;
  const badgeJob = await request('POST', '/api/jobs', { type: 'cpu', payload: { size: 8 }, priority: 10 });
  await request('POST', '/api/jobs/claim', { nodeId: badgeNode });
  await request('POST', '/api/jobs/result', {
    jobId: badgeJob.body.jobId,
    nodeId: badgeNode,
    success: true,
    result: { type: 'cpu', checksum: 42 },
    computeMs: 110
  });
  const badgeHist = await request('GET', `/api/nodes/${badgeNode}/history`);
  assert(
    badgeHist.status === 200 &&
    Array.isArray(badgeHist.body.badges) &&
    badgeHist.body.badges.includes('First Compute') &&
    badgeHist.body.badges.includes('AI / WebGPU Contributor'),
    'GET /api/nodes/:nodeId/history derives deterministic verified achievement badges'
  );
  await request('POST', '/api/nodes/leave', { nodeId: badgeNode });

  console.log('\n[13] Vercel Serverless Function & Frontend Static Delivery');
  const vercelHandler = require('../api/index');
  assert(typeof vercelHandler === 'function', 'Vercel serverless handler (api/index.js) is callable function');

  // Verify frontend static assets serve properly via coordination server
  const htmlRes = await request('GET', '/');
  assert(htmlRes.status === 200 && typeof htmlRes.body === 'string' && htmlRes.body.includes('Infinity Mesh'), 'GET / returns Cloud Dynasty Control Center HTML');
  const nodeHtmlRes = await request('GET', '/node.html');
  assert(nodeHtmlRes.status === 200 && typeof nodeHtmlRes.body === 'string' && nodeHtmlRes.body.includes('Volunteer Node'), 'GET /node.html returns Volunteer Worker interface');
  const cssRes = await request('GET', '/css/dynasty.css');
  assert(cssRes.status === 200 && typeof cssRes.body === 'string' && cssRes.body.includes('--cd-gold'), 'GET /css/dynasty.css returns Celestial Sovereignty tokens');
  const manifestRes = await request('GET', '/manifest.json');
  assert(manifestRes.status === 200 && manifestRes.body && (manifestRes.body.short_name === 'Cloud Dynasty' || manifestRes.body.short_name === 'InfinityMesh'), 'GET /manifest.json serves valid PWA application manifest');
  const swRes = await request('GET', '/sw.js');
  assert(swRes.status === 200 && typeof swRes.body === 'string' && swRes.body.includes('CACHE_NAME'), 'GET /sw.js serves offline service worker script');

  console.log('\n══ Results ══');
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);
  console.log(failed === 0 ? '\n✓ All Phase 1–7+ and Vercel E2E tests passed.\n' : '\n✗ Some tests failed.\n');
  process.exit(failed === 0 ? 0 : 1);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
