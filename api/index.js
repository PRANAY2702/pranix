'use strict';

const { createApp } = require('../server/index');

let cachedApp = null;

module.exports = function handler(req, res) {
  if (!cachedApp) {
    cachedApp = createApp().app;
  }
  return cachedApp(req, res);
};

