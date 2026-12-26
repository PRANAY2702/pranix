'use strict';

require('dotenv').config();
const path = require('path');

const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

function resolveDbPath() {
  const raw = (process.env.DB_PATH || '').trim();
  if (isServerless) {
    if (raw === ':memory:' || raw.indexOf('/tmp/') === 0) {
      return raw;
    }
    return '/tmp/streaming.db';
  }
  return raw
    ? path.resolve(process.cwd(), raw)
    : path.resolve(process.cwd(), 'data', 'streaming.db');
}

module.exports = {
  port: parseInt(process.env.PORT, 10) || 3000,
  dbPath: resolveDbPath(),
  tmdb: {
    apiKey: (process.env.TMDB_API_KEY || '').trim().replace(/^['"]|['"]$/g, ''),
    baseUrl: (process.env.TMDB_BASE_URL || 'https://api.tmdb.org/3').replace(/\/+$/, ''),
    imageBaseUrl: (process.env.TMDB_IMAGE_BASE_URL || 'https://image.tmdb.org/t/p').replace(/\/+$/, ''),
    cacheTtlMs: parseInt(process.env.TMDB_CACHE_TTL_MS, 10) || 300000
  },
  vidsrcBaseUrl: (process.env.VIDSRC_BASE_URL || 'https://vidsrc.sh').replace(/\/+$/, '')
};
