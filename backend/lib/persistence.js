/**
 * Infinity Mesh — Pluggable Storage & Atomic Persistence Adapter
 * Cloud Dynasty Edition
 */

const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { createPostgresStore } = require('./pg-store');

function createPersistence(persistFile) {
  const driver = (process.env.STORAGE_DRIVER || 'json').toLowerCase();
  let pgStore = null;

  if (driver === 'postgres') {
    if (!process.env.DATABASE_URL) {
      throw new Error('STORAGE_DRIVER=postgres requires DATABASE_URL environment variable');
    }
    try {
      require.resolve('pg');
    } catch {
      throw new Error('STORAGE_DRIVER=postgres requires the "pg" npm package to be installed');
    }
    pgStore = createPostgresStore({ connectionString: process.env.DATABASE_URL });
  } else if (driver !== 'json') {
    throw new Error(`Unsupported STORAGE_DRIVER "${driver}". Use "json" or "postgres".`);
  }

  try {
    const dir = path.dirname(persistFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  } catch (e) {
    console.warn('[persist] directory creation skipped:', e.message);
  }

  let persistedWebhookSecret = null;

  function loadState({ credits, reputation, apiKeys, auditLog, nodeHistory }) {
    if (pgStore) {
      pgStore.initSchema()
        .then(() => pgStore.loadState({ credits, reputation, apiKeys, auditLog }))
        .catch((e) => console.warn('[persist:postgres] async init/load failed:', e.message));
      return { webhookSecret: process.env.WEBHOOK_SECRET || null };
    }
    try {
      if (!fs.existsSync(persistFile)) return { webhookSecret: null };
      const raw = JSON.parse(fs.readFileSync(persistFile, 'utf8'));
      if (raw.credits) {
        for (const [k, v] of Object.entries(raw.credits)) credits.set(k, v);
      }
      if (raw.reputation) {
        for (const [k, v] of Object.entries(raw.reputation)) reputation.set(k, v);
      }
      if (raw.apiKeys) {
        for (const [k, v] of Object.entries(raw.apiKeys)) apiKeys.set(k, v);
      }
      if (nodeHistory && raw.nodeHistory && typeof raw.nodeHistory === 'object') {
        for (const [k, v] of Object.entries(raw.nodeHistory)) {
          if (Array.isArray(v)) nodeHistory.set(k, v.slice(0, 30));
        }
      }
      if (Array.isArray(raw.auditLog) && Array.isArray(auditLog)) {
        auditLog.push(...raw.auditLog.slice(0, 100));
      }
      if (typeof raw.webhookSecret === 'string' && raw.webhookSecret.length >= 16) {
        persistedWebhookSecret = raw.webhookSecret;
      }
      console.log('[persist] loaded state from', persistFile);
      return { webhookSecret: persistedWebhookSecret };
    } catch (e) {
      console.warn('[persist] load failed:', e.message);
      return { webhookSecret: null };
    }
  }

  function getOrCreateWebhookSecret(envSecret) {
    if (envSecret && String(envSecret).trim().length >= 16) {
      persistedWebhookSecret = String(envSecret).trim();
      return persistedWebhookSecret;
    }
    if (!persistedWebhookSecret) {
      persistedWebhookSecret = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
    }
    return persistedWebhookSecret;
  }

  function saveState({ credits, reputation, apiKeys, auditLog, webhookSecret, nodeHistory }) {
    if (pgStore) {
      pgStore.saveState({ credits, reputation, apiKeys, auditLog })
        .catch((e) => console.warn('[persist:postgres] save failed:', e.message));
      return;
    }
    try {
      if (webhookSecret) persistedWebhookSecret = webhookSecret;
      const serializedHistory = {};
      if (nodeHistory) {
        for (const [k, v] of nodeHistory.entries()) {
          if (Array.isArray(v)) serializedHistory[k] = v.slice(0, 30);
        }
      }
      const obj = {
        savedAt: Date.now(),
        webhookSecret: persistedWebhookSecret,
        credits: Object.fromEntries(credits),
        reputation: Object.fromEntries(reputation),
        apiKeys: Object.fromEntries(apiKeys),
        nodeHistory: serializedHistory,
        auditLog: Array.isArray(auditLog) ? auditLog.slice(0, 100) : []
      };
      const tmpFile = persistFile + '.tmp';
      fs.writeFileSync(tmpFile, JSON.stringify(obj, null, 2));
      fs.renameSync(tmpFile, persistFile);
    } catch (e) {
      console.warn('[persist] save failed:', e.message);
    }
  }

  function getDriverInfo() {
    return {
      driver,
      file: driver === 'json' ? path.basename(persistFile) : null,
      postgresConfigured: Boolean(process.env.DATABASE_URL)
    };
  }

  return { loadState, saveState, getOrCreateWebhookSecret, getDriverInfo };
}

module.exports = { createPersistence };
