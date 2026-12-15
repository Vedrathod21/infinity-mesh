/**
 * Infinity Mesh — Security, Validation, Rate Limiting & Anti-Fraud Module
 * Cloud Dynasty Edition
 */

const { createHash, randomUUID } = require('crypto');

const ALLOWED_JOB_TYPES = [
  'cpu',
  'wasm',
  'webgpu',
  'image',
  'upscale',
  'llm-tiny',
  'embedding',
  'classify',
  'video',
  'partitioned'
];

function hashApiKey(rawKey) {
  return createHash('sha256').update(String(rawKey)).digest('hex');
}

function generateApiKey() {
  const rawKey = 'im_' + randomUUID().replace(/-/g, '').slice(0, 24);
  return { rawKey, keyHash: hashApiKey(rawKey), prefix: rawKey.slice(0, 10) };
}

function validateNodeInput(body) {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Request body must be a JSON object' };
  }
  if (body.nodeId != null && (typeof body.nodeId !== 'string' || body.nodeId.length > 64)) {
    return { valid: false, error: 'Invalid nodeId' };
  }
  if (body.name != null && (typeof body.name !== 'string' || body.name.length > 48)) {
    return { valid: false, error: 'Node name must be <= 48 characters' };
  }
  if (body.capabilities != null && typeof body.capabilities !== 'object') {
    return { valid: false, error: 'capabilities must be an object' };
  }
  return { valid: true };
}

function validateWebhookUrl(rawUrl) {
  if (rawUrl == null || rawUrl === '') return { valid: true, url: null };
  if (typeof rawUrl !== 'string' || rawUrl.length > 512) {
    return { valid: false, error: 'webhookUrl must be a string <= 512 characters' };
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { valid: false, error: 'webhookUrl must be a valid URL' };
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { valid: false, error: 'webhookUrl must use http or https' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'webhookUrl must not embed credentials' };
  }
  const host = parsed.hostname.toLowerCase();
  if (host === '0.0.0.0' || host === 'metadata.google.internal' || host.startsWith('169.254.')) {
    return { valid: false, error: 'webhookUrl targets a restricted address' };
  }
  return { valid: true, url: parsed.toString() };
}

function validateJobInput(body) {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Request body must be a JSON object' };
  }
  if (!body.type || typeof body.type !== 'string') {
    return { valid: false, error: 'type is required' };
  }
  if (!ALLOWED_JOB_TYPES.includes(body.type)) {
    return { valid: false, error: 'unsupported job type', allowed: ALLOWED_JOB_TYPES };
  }
  if (body.payload != null && typeof body.payload !== 'object' && typeof body.payload !== 'string') {
    return { valid: false, error: 'payload must be an object or string' };
  }
  const serializedLen = JSON.stringify(body.payload || {}).length;
  if (serializedLen > 256 * 1024) {
    return { valid: false, error: 'payload exceeds 256KB limit' };
  }
  const priority = body.priority != null ? Number(body.priority) : 1;
  if (Number.isNaN(priority) || priority < 1 || priority > 10) {
    return { valid: false, error: 'priority must be between 1 and 10' };
  }
  const maxRetries = body.maxRetries != null ? Math.min(3, Math.max(0, Number(body.maxRetries))) : 2;
  const quorum = body.quorum != null ? Math.min(3, Math.max(1, Math.round(Number(body.quorum)))) : 1;
  if (Number.isNaN(quorum)) {
    return { valid: false, error: 'quorum must be a number between 1 and 3' };
  }
  const webhookCheck = validateWebhookUrl(body.webhookUrl);
  if (!webhookCheck.valid) {
    return { valid: false, error: webhookCheck.error };
  }
  const timeoutMs = body.timeoutMs != null ? Math.min(600000, Math.max(200, Math.round(Number(body.timeoutMs)))) : 60000;
  if (Number.isNaN(timeoutMs)) {
    return { valid: false, error: 'timeoutMs must be a number' };
  }
  return { valid: true, priority, maxRetries, quorum, webhookUrl: webhookCheck.url, timeoutMs };
}

function resultFingerprint(result) {
  try {
    return createHash('sha256').update(JSON.stringify(result)).digest('hex').slice(0, 16);
  } catch {
    return null;
  }
}

function signWebhookPayload(payloadString, secret) {
  const { createHmac } = require('crypto');
  return 'sha256=' + createHmac('sha256', String(secret)).update(payloadString).digest('hex');
}

function createFraudDetector(getRep) {
  const recentFingerprints = new Map();

  function checkFraud(nodeId, job, result, computeMs) {
    const signals = [];
    if (['embedding', 'classify'].includes(job.type) && !result?.fallback && (computeMs || 0) < 120) {
      signals.push({ code: 'too_fast', severity: 'medium', detail: `AI inference completed in ${computeMs}ms` });
    }
    if (result == null || (typeof result === 'object' && Object.keys(result).length === 0)) {
      signals.push({ code: 'empty_result', severity: 'high', detail: 'Worker submitted empty result' });
    }
    const fp = resultFingerprint(result);
    if (fp) {
      const prev = recentFingerprints.get(fp);
      // Only flag duplicate results across DIFFERENT jobs/nodes if not part of quorum verification on the same job
      if (prev && prev.nodeId !== nodeId && prev.jobId !== job.id && Date.now() - prev.t < 60000) {
        signals.push({ code: 'duplicate_result', severity: 'medium', otherNode: prev.nodeId });
      }
      recentFingerprints.set(fp, { nodeId, jobId: job.id, t: Date.now() });
      if (recentFingerprints.size > 500) {
        const oldestKey = recentFingerprints.keys().next().value;
        recentFingerprints.delete(oldestKey);
      }
    }
    const rep = getRep(nodeId).score;
    if (rep < 15) {
      signals.push({ code: 'low_reputation', severity: 'medium', score: rep });
    }
    return signals;
  }

  return { checkFraud, resultFingerprint };
}

function createRateLimiter({ windowMs = 60000, maxRequests = 180 } = {}) {
  const hits = new Map();

  return function rateLimitMiddleware(req, res, next) {
    // Allow static assets & health checks freely; rate-limit operational /api/* endpoints
    if (!req.path.startsWith('/api/') || req.path === '/api/health') return next();
    const key = req.headers['x-api-key'] || req.ip || 'unknown';
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || now - entry.windowStart > windowMs) {
      entry = { count: 0, windowStart: now };
    }
    entry.count++;
    hits.set(key, entry);

    const remaining = Math.max(0, maxRequests - entry.count);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > maxRequests) {
      return res.status(429).json({ error: 'Rate limit exceeded. Retry shortly.' });
    }
    next();
  };
}

module.exports = {
  ALLOWED_JOB_TYPES,
  hashApiKey,
  generateApiKey,
  validateNodeInput,
  validateWebhookUrl,
  validateJobInput,
  resultFingerprint,
  signWebhookPayload,
  createFraudDetector,
  createRateLimiter
};
