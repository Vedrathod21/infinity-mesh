/**
 * Infinity Mesh — Cluster Coordination & Pub/Sub Bus Adapter
 * Supports "in-memory" (single-instance local EventEmitter) and "redis"
 * (multi-coordinator Redis Pub/Sub when CLUSTER_BUS=redis & REDIS_URL are configured).
 */

const { EventEmitter } = require('events');
const { randomUUID } = require('crypto');

function createClusterBus({ instanceId, mode, redisUrl } = {}) {
  const activeMode = (mode || process.env.CLUSTER_BUS || 'in-memory').toLowerCase();
  const resolvedInstanceId = instanceId || process.env.INSTANCE_ID || randomUUID().slice(0, 8);
  const configuredRedisUrl = redisUrl || process.env.REDIS_URL || null;

  if (!['in-memory', 'redis'].includes(activeMode)) {
    throw new Error(`Unsupported CLUSTER_BUS "${activeMode}". Use "in-memory" or "redis".`);
  }

  let pubClient = null;
  let subClient = null;
  let redisConnected = false;
  let publishedCount = 0;
  const localEmitter = new EventEmitter();
  const channelHandlers = new Map();

  if (activeMode === 'redis') {
    if (!configuredRedisUrl) {
      throw new Error('CLUSTER_BUS=redis requires REDIS_URL environment variable');
    }
    let redisLib = null;
    try {
      redisLib = require('redis');
    } catch {
      throw new Error('CLUSTER_BUS=redis requires the "redis" npm package to be installed');
    }
    pubClient = redisLib.createClient({ url: configuredRedisUrl });
    subClient = pubClient.duplicate();
    pubClient.on('error', (err) => console.warn('[cluster-bus:redis] pub error:', err.message));
    subClient.on('error', (err) => console.warn('[cluster-bus:redis] sub error:', err.message));
    Promise.all([pubClient.connect(), subClient.connect()])
      .then(() => {
        redisConnected = true;
      })
      .catch((err) => {
        console.warn('[cluster-bus:redis] async connect failed:', err.message);
      });
  }

  async function publish(channel, payload = {}) {
    if (!channel || typeof channel !== 'string') return false;
    const envelope = {
      instanceId: resolvedInstanceId,
      channel,
      payload,
      ts: Date.now()
    };
    publishedCount++;
    if (activeMode === 'redis' && pubClient && redisConnected) {
      await pubClient.publish(channel, JSON.stringify(envelope));
      return true;
    }
    localEmitter.emit(channel, envelope);
    return true;
  }

  function subscribe(channel, handler) {
    if (!channel || typeof handler !== 'function') return () => {};
    if (!channelHandlers.has(channel)) channelHandlers.set(channel, new Set());
    channelHandlers.get(channel).add(handler);

    if (activeMode === 'redis' && subClient) {
      subClient.subscribe(channel, (raw) => {
        try {
          const parsed = JSON.parse(raw);
          handler(parsed);
        } catch {}
      }).catch(() => {});
      return () => {
        const set = channelHandlers.get(channel);
        if (set) set.delete(handler);
      };
    }

    localEmitter.on(channel, handler);
    return () => {
      localEmitter.off(channel, handler);
      const set = channelHandlers.get(channel);
      if (set) set.delete(handler);
    };
  }

  function getBusInfo() {
    return {
      mode: activeMode,
      instanceId: resolvedInstanceId,
      redisConfigured: Boolean(configuredRedisUrl),
      connected: activeMode === 'in-memory' ? true : redisConnected,
      publishedCount,
      channels: Array.from(channelHandlers.keys())
    };
  }

  async function close() {
    localEmitter.removeAllListeners();
    channelHandlers.clear();
    if (subClient) {
      try { await subClient.quit(); } catch {}
    }
    if (pubClient) {
      try { await pubClient.quit(); } catch {}
    }
    redisConnected = false;
  }

  return { publish, subscribe, getBusInfo, close };
}

module.exports = { createClusterBus };
