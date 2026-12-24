'use strict';

const { createApp } = require('../server/index');

let cachedApp = null;

module.exports = function handler(req, res) {
  try {
    if (!cachedApp) {
      cachedApp = createApp().app;
    }
    return cachedApp(req, res);
  } catch (err) {
    console.error('Vercel handler init error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Server init failed: ' + err.message }));
  }
};
