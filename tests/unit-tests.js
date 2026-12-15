/**
 * Infinity Mesh — Core Module Unit Tests
 * Directly tests security.js, scheduler.js, and persistence.js without mocking business logic.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  hashApiKey,
  generateApiKey,
  validateNodeInput,
  validateWebhookUrl,
  validateJobInput,
  resultFingerprint,
  signWebhookPayload,
  createFraudDetector,
  createRateLimiter
} = require('../backend/lib/security');
const {
  scoreNodeForJob,
  enqueueJobSorted,
  updateParentAggregation
} = require('../backend/lib/scheduler');
const { createPersistence } = require('../backend/lib/persistence');
const { createClusterBus } = require('../backend/lib/cluster-bus');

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

console.log('\n══ Infinity Mesh Module Unit Tests ══\n');

// 1. Security module
console.log('[Unit: security.js]');
const gen = generateApiKey();
assert(gen.rawKey.startsWith('im_') && gen.keyHash === hashApiKey(gen.rawKey), 'generateApiKey produces SHA-256 matching digest');
assert(validateNodeInput({ name: 'Pixel9', capabilities: { cores: 8 } }).valid === true, 'valid node input accepted');
assert(validateNodeInput({ name: 'x'.repeat(60) }).valid === false, 'rejects oversized node name');
assert(validateWebhookUrl('https://hooks.example.com/im').valid === true, 'valid HTTPS webhookUrl accepted');
assert(validateWebhookUrl('ftp://bad.example.com').valid === false, 'rejects non-HTTP(S) webhookUrl');
assert(validateWebhookUrl('https://user:pass@example.com/hook').valid === false, 'rejects credentialed webhookUrl');
assert(validateJobInput({ type: 'webgpu', payload: { size: 32 }, quorum: 3, priority: 9, timeoutMs: 250 }).timeoutMs === 250, 'validateJobInput accepts webgpu, quorum=3, and bounded timeoutMs');
assert(validateJobInput({ type: 'cpu', payload: 'x'.repeat(270 * 1024) }).valid === false, 'rejects >256KB payload');
assert(signWebhookPayload('{"a":1}', 'secret123').startsWith('sha256='), 'signWebhookPayload creates sha256 HMAC');

const repMap = new Map([['n1', { score: 80 }], ['n2', { score: 10 }]]);
const { checkFraud } = createFraudDetector((id) => repMap.get(id) || { score: 50 });
assert(checkFraud('n1', { id: 'j1', type: 'cpu' }, {}, 100).some(s => s.code === 'empty_result'), 'fraud detects empty_result');
assert(checkFraud('n1', { id: 'j2', type: 'embedding' }, { vec: [1] }, 25).some(s => s.code === 'too_fast'), 'fraud detects too_fast AI');
const dup1 = checkFraud('n1', { id: 'j3', type: 'cpu' }, { checksum: 12345 }, 300);
assert(dup1.length === 0, 'first checksum submission clean');
const dup2 = checkFraud('n2', { id: 'j4', type: 'cpu' }, { checksum: 12345 }, 300);
assert(dup2.some(s => s.code === 'duplicate_result') && dup2.some(s => s.code === 'low_reputation'), 'fraud detects cross-job duplicate & low_reputation');
assert(resultFingerprint({ a: 1 }) === resultFingerprint({ a: 1 }), 'deterministic resultFingerprint');

const rl = createRateLimiter({ windowMs: 60000, maxRequests: 2 });
let rlStatus = 200;
let rlNextCount = 0;
const makeRes = () => ({ setHeader: () => {}, status: (s) => ({ json: () => { rlStatus = s; } }) });
rl({ path: '/api/health', headers: {}, ip: '1.2.3.4' }, makeRes(), () => { rlNextCount++; });
rl({ path: '/api/jobs', headers: {}, ip: '1.2.3.4' }, makeRes(), () => { rlNextCount++; });
rl({ path: '/api/jobs', headers: {}, ip: '1.2.3.4' }, makeRes(), () => { rlNextCount++; });
rl({ path: '/api/jobs', headers: {}, ip: '1.2.3.4' }, makeRes(), () => { rlNextCount++; });
assert(rlNextCount === 3 && rlStatus === 429, 'rateLimiter exempts /api/health and returns 429 over maxRequests');

// 2. Scheduler module
console.log('\n[Unit: scheduler.js]');
const now = Date.now();
const getRepFn = (id) => ({ score: id === 'fast' ? 90 : 40 });
const fastNode = {
  id: 'fast',
  status: 'online',
  lastSeen: now,
  currentJob: null,
  capabilities: { cores: 8, memoryGB: 16, webgpu: true, transformers: true, pingMs: 20, batteryLevel: 85, charging: true, minBattery: 20, allowedTypes: ['webgpu', 'cpu'] }
};
const blockedBatNode = {
  id: 'lowbat',
  status: 'online',
  lastSeen: now,
  currentJob: null,
  capabilities: { cores: 4, batteryLevel: 12, charging: false, minBattery: 20 }
};
assert(scoreNodeForJob(fastNode, { type: 'webgpu', quorum: 1 }, getRepFn) > 100, 'high-capability WebGPU node scores high');
assert(scoreNodeForJob(blockedBatNode, { type: 'cpu', quorum: 1 }, getRepFn) === -1, 'battery guard blocks node below minBattery when unplugged');
assert(scoreNodeForJob(fastNode, { type: 'image', quorum: 1 }, getRepFn) === -1, 'allowedTypes filter excludes mismatched job type');
assert(scoreNodeForJob(fastNode, { type: 'cpu', quorum: 2, quorumParticipants: ['fast'] }, getRepFn) === -1, 'quorumParticipants prevents duplicate node assignment');

const q = [];
enqueueJobSorted(q, { id: 'low', priority: 2, createdAt: 100 });
enqueueJobSorted(q, { id: 'high', priority: 9, createdAt: 200 });
enqueueJobSorted(q, { id: 'high2', priority: 9, createdAt: 150 });
assert(q[0].id === 'high2' && q[1].id === 'high' && q[2].id === 'low', 'enqueueJobSorted orders by priority then FIFO createdAt');

const aggJobs = new Map([
  ['p1', { id: 'p1', childIds: ['c1', 'c2'], status: 'pending' }],
  ['c1', { id: 'c1', status: 'completed', computeMs: 100, creditsAwarded: 15, payload: { part: 0 }, assignedNode: 'n1', result: { checksum: 10.5 } }],
  ['c2', { id: 'c2', status: 'completed', computeMs: 120, creditsAwarded: 16, payload: { part: 1 }, assignedNode: 'n2', result: { checksum: 20.25 } }]
]);
const parentDone = updateParentAggregation(aggJobs, 'p1', () => {});
assert(parentDone.status === 'completed' && parentDone.result.aggregatedChecksum === 30.75, 'updateParentAggregation sums child checksums');

// 3. Persistence module
console.log('\n[Unit: persistence.js]');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'im-persist-'));
const tmpFile = path.join(tmpDir, 'state.json');
const p1 = createPersistence(tmpFile);
const secret1 = p1.getOrCreateWebhookSecret('');
const cMap = new Map([['n1', 50]]);
const rMap = new Map([['n1', { score: 75 }]]);
const kMap = new Map([['h1', { name: 'app' }]]);
const aLog = [{ action: 'test' }];
const hMap = new Map([['n1', [{ jobId: 'j99', type: 'cpu', status: 'completed', creditsAwarded: 20 }]]]);
p1.saveState({ credits: cMap, reputation: rMap, apiKeys: kMap, auditLog: aLog, webhookSecret: secret1, nodeHistory: hMap });

const p2 = createPersistence(tmpFile);
const cMap2 = new Map();
const rMap2 = new Map();
const kMap2 = new Map();
const aLog2 = [];
const hMap2 = new Map();
const loaded = p2.loadState({ credits: cMap2, reputation: rMap2, apiKeys: kMap2, auditLog: aLog2, nodeHistory: hMap2 });
assert(cMap2.get('n1') === 50 && loaded.webhookSecret === secret1 && hMap2.get('n1')?.length === 1, 'persistence saves and reloads credits, nodeHistory & webhookSecret atomically');
assert(p2.getDriverInfo().driver === 'json', 'getDriverInfo reports active json driver');
fs.rmSync(tmpDir, { recursive: true, force: true });

const prevDriver = process.env.STORAGE_DRIVER;
process.env.STORAGE_DRIVER = 'postgres';
let pgGuardThrew = false;
try { createPersistence(tmpFile); } catch { pgGuardThrew = true; }
if (prevDriver == null) delete process.env.STORAGE_DRIVER;
else process.env.STORAGE_DRIVER = prevDriver;
assert(pgGuardThrew, 'STORAGE_DRIVER=postgres fails explicitly without DATABASE_URL/pg');

// 4. Compute Worker real WASM & Matrix execution in VM
console.log('\n[Unit: compute-worker.js]');
const vm = require('vm');
const workerMessages = [];
const sandbox = {
  self: { postMessage: (msg) => workerMessages.push(msg), onmessage: null },
  performance: { now: () => Date.now() },
  WebAssembly,
  Float64Array,
  Uint8Array,
  Math,
  Number,
  String,
  Object,
  Array
};
sandbox.self.self = sandbox.self;
const workerCode = fs.readFileSync(path.join(__dirname, '../frontend/js/compute-worker.js'), 'utf8');
vm.runInNewContext(workerCode, sandbox);

(async () => {
  await sandbox.self.onmessage({ data: { jobId: 'w-wasm', type: 'wasm', payload: { rounds: 1000 }, cpuLimit: 100 } });
  const wasmDone = workerMessages.find(m => m.jobId === 'w-wasm' && m.type === 'done');
  assert(wasmDone && wasmDone.success && wasmDone.result.runtime === 'WebAssembly' && wasmDone.result.checksum === 48075, 'compute-worker executes compiled WebAssembly binary kernel (checksum=48075)');

  await sandbox.self.onmessage({ data: { jobId: 'w-cpu', type: 'cpu', payload: { size: 12, iterations: 1, part: 1, parts: 2 }, cpuLimit: 100 } });
  const cpuDone = workerMessages.find(m => m.jobId === 'w-cpu' && m.type === 'done');
  assert(cpuDone && cpuDone.success && cpuDone.result.type === 'partitioned-part' && cpuDone.result.checksum > 0, 'compute-worker executes partitioned Float64 matrix math');

  await sandbox.self.onmessage({ data: { jobId: 'w-llm', type: 'llm-tiny', payload: { text: 'infinity mesh edge ai mesh' }, cpuLimit: 100 } });
  const llmDone = workerMessages.find(m => m.jobId === 'w-llm' && m.type === 'done');
  assert(llmDone && llmDone.success && llmDone.result.tokenCount === 5 && llmDone.result.topTerms[0].term === 'mesh', 'compute-worker tokenizes and ranks terms in llm-tiny');

  await sandbox.self.onmessage({ data: { jobId: 'w-llm-batch', type: 'llm-tiny', payload: { items: ['infinity mesh grid', 'mesh ai node'] }, cpuLimit: 100 } });
  const llmBatchDone = workerMessages.find(m => m.jobId === 'w-llm-batch' && m.type === 'done');
  assert(
    llmBatchDone &&
    llmBatchDone.success &&
    llmBatchDone.result.batch === true &&
    llmBatchDone.result.batchSize === 2 &&
    llmBatchDone.result.totalTokens === 6 &&
    llmBatchDone.result.topTerms[0].term === 'mesh',
    'compute-worker processes batch payload.items in llm-tiny'
  );

  await sandbox.self.onmessage({ data: { jobId: 'w-bench', type: 'benchmark', payload: {} } });
  const benchDone = workerMessages.find(m => m.jobId === 'w-bench' && m.type === 'done');
  assert(benchDone && benchDone.success && benchDone.result.opsPerSec > 0, 'compute-worker runs local compute benchmark');

  // 5. Cluster Pub/Sub Bus
  console.log('\n[Unit: cluster-bus.js]');
  const bus = createClusterBus({ instanceId: 'unit-01', mode: 'in-memory' });
  let otherChannelHit = false;
  bus.subscribe('mesh:other', () => { otherChannelHit = true; });
  let receivedEnvelope = null;
  const unsub = bus.subscribe('mesh:test', (env) => { receivedEnvelope = env; });
  await bus.publish('mesh:test', { hello: 'swarm' });
  assert(receivedEnvelope && receivedEnvelope.instanceId === 'unit-01' && receivedEnvelope.payload.hello === 'swarm', 'cluster-bus delivers in-memory pub/sub envelopes');
  assert(!otherChannelHit, 'cluster-bus isolates events per channel');
  unsub();
  assert(bus.getBusInfo().mode === 'in-memory' && bus.getBusInfo().publishedCount === 1, 'cluster-bus reports active mode and publish count');
  await bus.close();

  let redisGuardThrew = false;
  try { createClusterBus({ mode: 'redis', redisUrl: '' }); } catch { redisGuardThrew = true; }
  assert(redisGuardThrew, 'CLUSTER_BUS=redis fails explicitly without REDIS_URL/redis');

   console.log('\n[Unit: Vercel Bridge & Configuration]');
  const serverModule = require('../backend/server');
  assert(typeof serverModule === 'function', 'backend/server exports Express app function');
  assert(serverModule.server && typeof serverModule.server.listen === 'function', 'backend/server exports HTTP server instance');

  const vercelHandler = require('../api/index');
  assert(typeof vercelHandler === 'function', 'api/index exports serverless request handler function');
  assert(typeof vercelHandler.app === 'function', 'api/index exposes direct app reference');

  const vercelConfigPath = path.join(__dirname, '../vercel.json');
  assert(fs.existsSync(vercelConfigPath), 'vercel.json configuration exists');
  const vercelConfig = JSON.parse(fs.readFileSync(vercelConfigPath, 'utf8'));
  assert(Array.isArray(vercelConfig.rewrites) && vercelConfig.rewrites.some(r => r.source === '/api/(.*)'), 'vercel.json defines /api/(.*) serverless rewrite');
  assert(Array.isArray(vercelConfig.headers) && vercelConfig.headers.some(h => h.source === '/sw.js'), 'vercel.json defines /sw.js PWA service worker header');

  console.log('\n══ Unit Test Results ══');
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);
  process.exit(failed === 0 ? 0 : 1);
})();
