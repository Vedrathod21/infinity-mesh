/**
 * Infinity Mesh — Dedicated Web Worker Compute Runtime
 * Executes CPU, WebAssembly, Partitioned Matrix, and Text Transform workloads off the main thread.
 */

// Minimal valid WebAssembly module exporting `kernel(n: i32) -> i32`:
// Computes sum of (i * 3 + 7) % 97 for i = 0..n-1
const WASM_KERNEL_BYTES = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, // magic
  0x01, 0x00, 0x00, 0x00, // version
  0x01, 0x06, 0x01, 0x60, 0x01, 0x7f, 0x01, 0x7f, // type section: (i32) -> i32
  0x03, 0x02, 0x01, 0x00, // func section
  0x07, 0x0a, 0x01, 0x06, 0x6b, 0x65, 0x72, 0x6e, 0x65, 0x6c, 0x00, 0x00, // export "kernel"
  0x0a, 0x35, 0x01, 0x33, // code section (53 bytes), 1 func body (51 bytes)
  0x01, 0x02, 0x7f, // 2 locals of type i32 (i, sum)
  0x41, 0x00, 0x21, 0x01, // i = 0
  0x41, 0x00, 0x21, 0x02, // sum = 0
  0x03, 0x40, // loop
  0x20, 0x01, 0x20, 0x00, 0x48, 0x04, 0x40, // if i < n (i32.lt_s)
  0x20, 0x02, 0x20, 0x01, 0x41, 0x03, 0x6c, 0x41, 0x07, 0x6a, 0x41, 0xe1, 0x00, 0x6f, 0x6a, 0x21, 0x02, // sum += (i*3+7)%97 (SLEB128 97)
  0x20, 0x01, 0x41, 0x01, 0x6a, 0x21, 0x01, // i++
  0x0c, 0x01, // br loop
  0x0b, 0x0b, // end if, end loop
  0x20, 0x02, 0x0b // return sum
]);

let wasmInstance = null;

async function getWasmKernel() {
  if (wasmInstance) return wasmInstance;
  if (typeof WebAssembly === 'undefined') return null;
  try {
    const { instance } = await WebAssembly.instantiate(WASM_KERNEL_BYTES);
    wasmInstance = instance.exports.kernel;
    return wasmInstance;
  } catch {
    return null;
  }
}

function runMatrixWorkload(jobId, payload, cpuLimit) {
  const size = Math.min(Number(payload?.size) || 64, 384);
  const iterations = Math.min(Number(payload?.iterations) || 2, 8);
  const a = new Float64Array(size * size);
  const b = new Float64Array(size * size);
  const c = new Float64Array(size * size);

  // Deterministic seed when partitioned so subtasks are reproducible
  const seedOffset = Number(payload?.part || 0) * 0.137;
  for (let i = 0; i < a.length; i++) {
    a[i] = ((i % 97) / 97) + seedOffset;
    b[i] = ((i % 53) / 53) + 0.1;
  }

  for (let iter = 0; iter < iterations; iter++) {
    self.postMessage({
      type: 'progress',
      jobId,
      progress: Math.round(20 + (iter / iterations) * 65),
      message: `Worker matrix iter ${iter + 1}/${iterations} (${size}x${size})`
    });
    for (let i = 0; i < size; i++) {
      for (let j = 0; j < size; j++) {
        let sum = 0;
        for (let k = 0; k < size; k++) sum += a[i * size + k] * b[k * size + j];
        c[i * size + j] = sum;
      }
    }
    if (cpuLimit < 90) {
      const pauseUntil = performance.now() + Math.max(2, Math.floor((100 - cpuLimit) / 10));
      while (performance.now() < pauseUntil) { /* thermal throttle yield */ }
    }
  }

  let checksum = 0;
  for (let i = 0; i < c.length; i++) checksum += c[i];
  return {
    type: payload?.part != null ? 'partitioned-part' : 'cpu',
    part: payload?.part ?? null,
    parts: payload?.parts ?? null,
    size,
    iterations,
    checksum: Number(checksum.toFixed(4)),
    runtime: 'WebWorker',
    note: 'Off-thread matrix compute on volunteer node'
  };
}

function tokenizeSingleText(raw) {
  const text = String(raw ?? '');
  const words = text.trim().split(/\s+/).filter(Boolean);
  const freq = {};
  for (const w of words) {
    const norm = w.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (norm) freq[norm] = (freq[norm] || 0) + 1;
  }
  const topTerms = Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([term, count]) => ({ term, count }));
  return { text, words, freq, topTerms };
}

function runTinyTextTransform(payload) {
  if (Array.isArray(payload?.items) && payload.items.length > 0) {
    const batch = payload.items.slice(0, 50);
    const mergedFreq = {};
    let totalTokens = 0;
    const items = batch.map((raw, index) => {
      const parsed = tokenizeSingleText(raw);
      totalTokens += parsed.words.length;
      for (const [k, c] of Object.entries(parsed.freq)) {
        mergedFreq[k] = (mergedFreq[k] || 0) + c;
      }
      return {
        index,
        tokenCount: parsed.words.length,
        charCount: parsed.text.length,
        topTerms: parsed.topTerms.slice(0, 4),
        normalizedPreview: parsed.words.slice(0, 16).join(' ')
      };
    });
    const topTerms = Object.entries(mergedFreq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([term, count]) => ({ term, count }));
    return {
      type: 'llm-tiny',
      batch: true,
      batchSize: items.length,
      totalTokens,
      topTerms,
      items,
      runtime: 'WebWorker',
      note: 'Off-thread batch lexical tokenization & keyword extraction'
    };
  }

  const parsed = tokenizeSingleText(payload?.text || payload?.prompt || 'Infinity Mesh distributed volunteer grid');
  return {
    type: 'llm-tiny',
    tokenCount: parsed.words.length,
    charCount: parsed.text.length,
    topTerms: parsed.topTerms,
    normalizedPreview: parsed.words.slice(0, 24).join(' '),
    runtime: 'WebWorker',
    note: 'Off-thread lexical tokenization & keyword extraction'
  };
}

self.onmessage = async function (e) {
  const { jobId, type, payload, cpuLimit = 50 } = e.data || {};
  const start = performance.now();

  try {
    let result;
    if (type === 'benchmark') {
      const benchStart = performance.now();
      let acc = 0;
      const n = 2000000;
      for (let i = 0; i < n; i++) acc += (i * 1.0001) % 97;
      const elapsed = Math.max(1, performance.now() - benchStart);
      const opsPerSec = Math.round((n / elapsed) * 1000);
      self.postMessage({ type: 'done', jobId, success: true, result: { opsPerSec, acc: Number(acc.toFixed(2)) }, computeMs: Math.round(elapsed) });
      return;
    }

    if (type === 'wasm') {
      self.postMessage({ type: 'progress', jobId, progress: 30, message: 'Running WebAssembly kernel…' });
      const kernel = await getWasmKernel();
      const rounds = Math.min(Number(payload?.rounds) || 200000, 5000000);
      if (kernel) {
        const wasmChecksum = kernel(rounds);
        result = {
          type: 'wasm',
          rounds,
          checksum: wasmChecksum,
          runtime: 'WebAssembly',
          note: 'Real compiled WebAssembly kernel execution'
        };
      } else {
        result = runMatrixWorkload(jobId, payload, cpuLimit);
        result.runtime = 'JS-Fallback';
      }
    } else if (type === 'llm-tiny') {
      self.postMessage({ type: 'progress', jobId, progress: 45, message: 'Tokenizing text in worker…' });
      result = runTinyTextTransform(payload);
    } else {
      result = runMatrixWorkload(jobId, payload, cpuLimit);
    }

    self.postMessage({
      type: 'done',
      jobId,
      success: true,
      result,
      computeMs: Math.max(1, Math.round(performance.now() - start))
    });
  } catch (err) {
    self.postMessage({
      type: 'done',
      jobId,
      success: false,
      error: String(err.message || err),
      computeMs: Math.round(performance.now() - start)
    });
  }
};
