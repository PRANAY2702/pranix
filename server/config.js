'use strict';

require('dotenv').config();
const path = require('path');

module.exports = {
  port: parseInt(process.env.PORT, 10) || 3000,
  dbPath: process.env.DB_PATH
    ? path.resolve(process.cwd(), process.env.DB_PATH)
    : (process.env.VERCEL ? '/tmp/streaming.db' : path.resolve(process.cwd(), 'data', 'streaming.db')),
  tmdb: {
    apiKey: (process.env.TMDB_API_KEY || '').trim(),
    baseUrl: (process.env.TMDB_BASE_URL || 'https://api.tmdb.org/3').replace(/\/+$/, ''),
    imageBaseUrl: (process.env.TMDB_IMAGE_BASE_URL || 'https://image.tmdb.org/t/p').replace(/\/+$/, ''),
    cacheTtlMs: parseInt(process.env.TMDB_CACHE_TTL_MS, 10) || 300000
  }
};
