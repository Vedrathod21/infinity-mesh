/**
 * Infinity Mesh — PostgreSQL Repository Adapter
 * Used when STORAGE_DRIVER=postgres with DATABASE_URL configured.
 */

const fs = require('fs');
const path = require('path');

function createPostgresStore({ connectionString, schemaPath } = {}) {
  if (!connectionString) {
    throw new Error('PostgreSQL connectionString (DATABASE_URL) is required');
  }
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString });
  const sqlFile = schemaPath || path.join(__dirname, 'postgres-schema.sql');

  async function initSchema() {
    const ddl = fs.readFileSync(sqlFile, 'utf8');
    await pool.query(ddl);
  }

  async function loadState({ credits, reputation, apiKeys, auditLog }) {
    const nodesRes = await pool.query(
      'SELECT id, credits, reputation_score, success_count, fail_count, total_compute_ms FROM volunteer_nodes'
    );
    for (const row of nodesRes.rows) {
      credits.set(row.id, Number(row.credits || 0));
      reputation.set(row.id, {
        score: Number(row.reputation_score ?? 50),
        success: Number(row.success_count || 0),
        fail: Number(row.fail_count || 0),
        totalMs: Number(row.total_compute_ms || 0),
        lastUpdate: Date.now()
      });
    }

    const keysRes = await pool.query('SELECT key_hash, name, prefix, calls, last_used_at, created_at FROM api_keys');
    for (const row of keysRes.rows) {
      apiKeys.set(row.key_hash, {
        name: row.name,
        prefix: row.prefix,
        calls: Number(row.calls || 0),
        lastUsedAt: row.last_used_at ? new Date(row.last_used_at).getTime() : null,
        created: row.created_at ? new Date(row.created_at).getTime() : Date.now()
      });
    }

    if (Array.isArray(auditLog)) {
      const auditRes = await pool.query(
        'SELECT severity, action, detail, created_at FROM audit_log ORDER BY created_at DESC LIMIT 100'
      );
      for (const row of auditRes.rows) {
        auditLog.push({
          t: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
          severity: row.severity,
          action: row.action,
          ...(row.detail || {})
        });
      }
    }
    return { webhookSecret: process.env.WEBHOOK_SECRET || null };
  }

  async function saveState({ credits, reputation, apiKeys, auditLog }) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const [nodeId, creditVal] of credits.entries()) {
        const rep = reputation.get(nodeId) || { score: 50, success: 0, fail: 0, totalMs: 0 };
        await client.query(
          `INSERT INTO volunteer_nodes (id, name, credits, reputation_score, success_count, fail_count, total_compute_ms)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (id) DO UPDATE SET
             credits = EXCLUDED.credits,
             reputation_score = EXCLUDED.reputation_score,
             success_count = EXCLUDED.success_count,
             fail_count = EXCLUDED.fail_count,
             total_compute_ms = EXCLUDED.total_compute_ms`,
          [nodeId, `Node-${nodeId.slice(0, 6)}`, Number(creditVal || 0), rep.score, rep.success, rep.fail, rep.totalMs]
        );
      }

      for (const [keyHash, rec] of apiKeys.entries()) {
        await client.query(
          `INSERT INTO api_keys (key_hash, name, prefix, calls, last_used_at)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (key_hash) DO UPDATE SET
             calls = EXCLUDED.calls,
             last_used_at = EXCLUDED.last_used_at`,
          [keyHash, rec.name || 'dev', rec.prefix || 'im_', rec.calls || 0, rec.lastUsedAt ? new Date(rec.lastUsedAt) : null]
        );
      }

      if (Array.isArray(auditLog) && auditLog.length > 0) {
        const latest = auditLog[0];
        await client.query(
          'INSERT INTO audit_log (severity, action, detail) VALUES ($1, $2, $3::jsonb)',
          [latest.severity || 'info', latest.action || 'event', JSON.stringify(latest)]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async function close() {
    await pool.end();
  }

  return { initSchema, loadState, saveState, close };
}

module.exports = { createPostgresStore };
