'use strict';

const path = require('path');
const express = require('express');
const config = require('./config');
const { createDatabase } = require('./db/database');
const { createCatalogAdapter } = require('./services/catalogAdapter');
const { createApiRouter } = require('./routes/api');

function createApp(customOptions) {
  const opts = customOptions || {};
  const app = express();
  const db = opts.db || createDatabase(config.dbPath);
  const catalog = opts.catalog || createCatalogAdapter(config.movieApi);

  app.use(express.json({ limit: '256kb' }));
  app.use(express.text({ type: 'text/plain', limit: '256kb' }));

  app.use('/api', createApiRouter({ db: db, catalog: catalog }));

  const publicDir = path.resolve(__dirname, '..', 'public');
  app.use(express.static(publicDir, {
    etag: true,
    maxAge: 0
  }));

  app.get('/health', function (_req, res) {
    res.json({ ok: true });
  });

  return { app: app, db: db, catalog: catalog };
}

if (require.main === module) {
  const instance = createApp();
  instance.app.listen(config.port, function () {
    console.log('Pranix Stream server listening on http://localhost:' + config.port);
  });
}

module.exports = { createApp };

