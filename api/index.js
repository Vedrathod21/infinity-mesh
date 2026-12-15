/**
 * Infinity Mesh — Vercel Serverless Function Bridge
 * Cloud Dynasty Edition · Beyond Boundaries. Beyond Time.
 *
 * Routes incoming serverless requests directly to the hardened Express coordination engine.
 */

const app = require('../backend/server');

// Support both Express instance and direct request handler invocation
module.exports = (req, res) => {
  return app(req, res);
};

module.exports.app = app;
