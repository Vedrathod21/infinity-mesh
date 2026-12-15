/**
 * Infinity Mesh Compute Worker (optional advanced path)
 * Currently primary compute runs on main node thread for MVP reliability.
 * This file is reserved for Web Worker offloading in Phase 2+.
 */

self.onmessage = function (e) {
  const { type, payload, jobId } = e.data || {};
  const start = performance.now();

  try {
    let result;
    if (type === 'cpu') {
      const size = Math.min(payload.size || 64, 256);
      const a = new Float64Array(size * size);
      const b = new Float64Array(size * size);
      const c = new Float64Array(size * size);
      for (let i = 0; i < a.length; i++) {
        a[i] = Math.random();
        b[i] = Math.random();
      }
      for (let i = 0; i < size; i++) {
        for (let j = 0; j < size; j++) {
          let sum = 0;
          for (let k = 0; k < size; k++) sum += a[i * size + k] * b[k * size + j];
          c[i * size + j] = sum;
        }
      }
      result = { checksum: c.reduce((s, v) => s + v, 0) };
    } else {
      result = { echo: payload };
    }
    self.postMessage({
      jobId,
      success: true,
      result,
      computeMs: Math.round(performance.now() - start)
    });
  } catch (err) {
    self.postMessage({
      jobId,
      success: false,
      error: err.message,
      computeMs: Math.round(performance.now() - start)
    });
  }
};
