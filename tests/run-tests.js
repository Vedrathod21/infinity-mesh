/**
 * Infinity Mesh MVP — Automated Verification Tests
 * Run: node tests/run-tests.js  (from backend or project root with NODE_PATH)
 */

const http = require('http');
const { io } = require('socket.io-client');

const BASE = process.env.IM_URL || 'http://127.0.0.1:3847';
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

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE);
    const opts = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function run() {
  console.log('\n══ Infinity Mesh MVP Verification ══\n');
  console.log('Target:', BASE);

  // 1. Health
  console.log('\n[1] Health endpoint');
  try {
    const h = await request('GET', '/api/health');
    assert(h.status === 200, 'status 200');
    assert(h.body && h.body.service === 'Infinity Mesh', 'service name');
    assert(h.body.brand === 'Cloud Dynasty', 'Cloud Dynasty brand');
  } catch (e) {
    assert(false, 'health reachable: ' + e.message);
  }

  // 2. Stats
  console.log('\n[2] Stats endpoint');
  try {
    const s = await request('GET', '/api/stats');
    assert(s.status === 200, 'status 200');
    assert(typeof s.body.totalNodes === 'number', 'totalNodes present');
  } catch (e) {
    assert(false, 'stats: ' + e.message);
  }

  // 3. Job submission
  console.log('\n[3] Job submission');
  let jobId = null;
  try {
    const j = await request('POST', '/api/jobs', {
      type: 'cpu',
      payload: { size: 32, iterations: 1 }
    });
    assert(j.status === 201, 'status 201');
    assert(j.body && j.body.jobId, 'jobId returned');
    jobId = j.body.jobId;
  } catch (e) {
    assert(false, 'job submit: ' + e.message);
  }

  // 4. Job status
  if (jobId) {
    console.log('\n[4] Job status');
    try {
      const j = await request('GET', '/api/jobs/' + jobId);
      assert(j.status === 200, 'status 200');
      assert(j.body.id === jobId, 'correct job id');
      assert(['pending', 'running', 'completed', 'failed'].includes(j.body.status), 'valid status');
    } catch (e) {
      assert(false, 'job get: ' + e.message);
    }
  }

  // 5. Socket node registration + job cycle
  console.log('\n[5] Socket.IO node registration & job cycle');
  await new Promise((resolve) => {
    const socket = io(BASE, { transports: ['websocket'], timeout: 5000 });
    let registered = false;
    let jobReceived = false;
    const timer = setTimeout(() => {
      socket.close();
      assert(registered, 'node registered');
      assert(jobReceived, 'job assigned to node');
      resolve();
    }, 8000);

    socket.on('connect', () => {
      socket.emit('node:register', {
        name: 'TestNode',
        capabilities: { cores: 4, webgpu: false, wasm: true, memoryGB: 4 }
      });
    });

    socket.on('node:registered', (data) => {
      registered = !!data.nodeId;
      // submit a job that should go to this node
      request('POST', '/api/jobs', {
        type: 'cpu',
        payload: { size: 16, iterations: 1 }
      }).catch(() => {});
    });

    socket.on('job:assign', (job) => {
      jobReceived = true;
      // simulate success
      socket.emit('job:result', {
        jobId: job.jobId,
        success: true,
        result: { checksum: 42, note: 'test' },
        computeMs: 120
      });
    });

    socket.on('disconnect', () => {});
  });

  // Summary
  console.log('\n══ Results ══');
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);
  console.log(failed === 0 ? '\n✓ All tests passed. MVP verified.\n' : '\n✗ Some tests failed.\n');
  process.exit(failed === 0 ? 0 : 1);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
