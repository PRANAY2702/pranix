'use strict';

const fs = require('fs');
const path = require('path');

let DatabaseSync = null;
try {
  DatabaseSync = require('node:sqlite').DatabaseSync;
} catch (_err) {
  DatabaseSync = null;
}

/**
 * JSON-file fallback store when node:sqlite is unavailable (e.g. Node 18/20 hosts).
 */
function createJsonFallbackDatabase(dbPath) {
  const jsonPath = dbPath === ':memory:' ? null : dbPath.replace(/\.db$/i, '.json');
  let state = {
    profiles: [{ id: 1, name: 'Default', avatar_color: '#e50914', created_at: Date.now() }],
    timelines: [],
    events: []
  };

  if (jsonPath) {
    const dir = path.dirname(jsonPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(jsonPath)) {
      try {
        state = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      } catch (_e) {}
    }
  }

  function persist() {
    if (jsonPath) {
      fs.writeFileSync(jsonPath, JSON.stringify(state));
    }
  }

  return {
    getProfiles: function () { return state.profiles.slice(); },
    getProfileById: function (id) { return state.profiles.find(function (p) { return p.id === id; }); },
    createProfile: function (name, avatarColor) {
      const cleanName = String(name || '').trim().slice(0, 32);
      if (!cleanName) throw new Error('Profile name is required');
      const p = { id: state.profiles.length + 1, name: cleanName, avatar_color: avatarColor || '#2b6cb0', created_at: Date.now() };
      state.profiles.push(p);
      persist();
      return p;
    },
    getTimeline: function (profileId, movieId) {
      return state.timelines.find(function (t) { return t.profile_id === profileId && t.movie_id === String(movieId); });
    },
    getAllTimelines: function (profileId) {
      return state.timelines.filter(function (t) { return t.profile_id === profileId; })
        .sort(function (a, b) { return b.updated_at - a.updated_at; });
    },
    getContinueWatching: function (profileId, limit) {
      return state.timelines
        .filter(function (t) { return t.profile_id === profileId && t.completed === 0 && t.position_seconds >= 5; })
        .sort(function (a, b) { return b.updated_at - a.updated_at; })
        .slice(0, limit || 20);
    },
    upsertTimeline: function (profileId, movieId, currentTime, duration, forceCompleted) {
      const safeTime = Math.max(0, Number(currentTime) || 0);
      const safeDuration = Math.max(0, Number(duration) || 0);
      const ratio = safeDuration > 0 ? safeTime / safeDuration : 0;
      const completed = (forceCompleted || ratio >= 0.90) ? 1 : 0;
      const now = Date.now();
      let existing = state.timelines.find(function (t) { return t.profile_id === profileId && t.movie_id === String(movieId); });
      if (existing) {
        existing.position_seconds = safeTime;
        if (safeDuration > 0) existing.duration = safeDuration;
        existing.completed = completed;
        existing.updated_at = now;
      } else {
        existing = { profile_id: profileId, movie_id: String(movieId), position_seconds: safeTime, duration: safeDuration, completed: completed, updated_at: now };
        state.timelines.push(existing);
      }
      persist();
      return existing;
    },
    logWatchEvent: function (profileId, movieId, eventType, position, hourOfDay) {
      const now = Date.now();
      const hour = typeof hourOfDay === 'number' ? hourOfDay : new Date(now).getHours();
      state.events.unshift({ id: state.events.length + 1, profile_id: profileId, movie_id: String(movieId), event_type: String(eventType || 'progress'), position: Math.max(0, Number(position) || 0), hour_of_day: hour, created_at: now });
      if (state.events.length > 500) state.events.length = 500;
      persist();
    },
    getWatchEvents: function (profileId, limit) {
      return state.events.filter(function (e) { return e.profile_id === profileId; }).slice(0, limit || 200);
    },
    close: function () {}
  };
}

/**
 * Creates and initializes the SQLite database for profiles, watch timelines,
 * and behavioral watch events.
 */
function createDatabase(dbPath) {
  if (!DatabaseSync) {
    console.warn('node:sqlite not available on this Node version; using JSON file store.');
    return createJsonFallbackDatabase(dbPath);
  }

  let effectivePath = dbPath;
  if (effectivePath !== ':memory:') {
    const dir = path.dirname(effectivePath);
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    } catch (err) {
      if (err && (err.code === 'EROFS' || err.code === 'EACCES')) {
        effectivePath = '/tmp/streaming.db';
      } else {
        throw err;
      }
    }
  }

  const db = new DatabaseSync(effectivePath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      avatar_color TEXT NOT NULL DEFAULT '#e50914',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS watch_timelines (
      profile_id INTEGER NOT NULL,
      movie_id TEXT NOT NULL,
      position_seconds REAL NOT NULL DEFAULT 0,
      duration REAL NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (profile_id, movie_id),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS watch_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_id INTEGER NOT NULL,
      movie_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      position REAL NOT NULL DEFAULT 0,
      hour_of_day INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_timelines_profile_updated
      ON watch_timelines (profile_id, updated_at DESC);

    CREATE INDEX IF NOT EXISTS idx_events_profile_created
      ON watch_events (profile_id, created_at DESC);
  `);

  // Ensure a default profile always exists
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM profiles').get();
  if (countRow.cnt === 0) {
    db.prepare(
      'INSERT INTO profiles (name, avatar_color, created_at) VALUES (?, ?, ?)'
    ).run('Default', '#e50914', Date.now());
  }

  function getProfiles() {
    return db.prepare('SELECT id, name, avatar_color, created_at FROM profiles ORDER BY id ASC').all();
  }

  function getProfileById(profileId) {
    return db.prepare('SELECT id, name, avatar_color, created_at FROM profiles WHERE id = ?').get(profileId);
  }

  function createProfile(name, avatarColor) {
    const cleanName = String(name || '').trim().slice(0, 32);
    if (!cleanName) {
      throw new Error('Profile name is required');
    }
    const color = avatarColor || '#2b6cb0';
    const now = Date.now();
    const result = db.prepare(
      'INSERT INTO profiles (name, avatar_color, created_at) VALUES (?, ?, ?)'
    ).run(cleanName, color, now);
    return getProfileById(Number(result.lastInsertRowid));
  }

  function getTimeline(profileId, movieId) {
    return db.prepare(
      'SELECT profile_id, movie_id, position_seconds, duration, completed, updated_at FROM watch_timelines WHERE profile_id = ? AND movie_id = ?'
    ).get(profileId, String(movieId));
  }

  function getAllTimelines(profileId) {
    return db.prepare(
      'SELECT profile_id, movie_id, position_seconds, duration, completed, updated_at FROM watch_timelines WHERE profile_id = ? ORDER BY updated_at DESC'
    ).all(profileId);
  }

  function getContinueWatching(profileId, limit) {
    const maxRows = limit || 20;
    return db.prepare(
      `SELECT profile_id, movie_id, position_seconds, duration, completed, updated_at
       FROM watch_timelines
       WHERE profile_id = ? AND completed = 0 AND position_seconds >= 5
       ORDER BY updated_at DESC
       LIMIT ?`
    ).all(profileId, maxRows);
  }

  /**
   * Upserts a watch timeline entry and automatically marks completed = 1
   * when >= 90% of duration has been watched.
   */
  function upsertTimeline(profileId, movieId, currentTime, duration, forceCompleted) {
    const safeTime = Math.max(0, Number(currentTime) || 0);
    const safeDuration = Math.max(0, Number(duration) || 0);
    const ratio = safeDuration > 0 ? safeTime / safeDuration : 0;
    const completed = (forceCompleted || ratio >= 0.90) ? 1 : 0;
    const now = Date.now();

    db.prepare(
      `INSERT INTO watch_timelines (profile_id, movie_id, position_seconds, duration, completed, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(profile_id, movie_id) DO UPDATE SET
         position_seconds = excluded.position_seconds,
         duration = CASE WHEN excluded.duration > 0 THEN excluded.duration ELSE watch_timelines.duration END,
         completed = CASE WHEN excluded.completed = 1 THEN 1 ELSE 0 END,
         updated_at = excluded.updated_at`
    ).run(profileId, String(movieId), safeTime, safeDuration, completed, now);

    return getTimeline(profileId, movieId);
  }

  function logWatchEvent(profileId, movieId, eventType, position, hourOfDay) {
    const now = Date.now();
    const hour = typeof hourOfDay === 'number' ? hourOfDay : new Date(now).getHours();
    db.prepare(
      `INSERT INTO watch_events (profile_id, movie_id, event_type, position, hour_of_day, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(profileId, String(movieId), String(eventType || 'progress'), Math.max(0, Number(position) || 0), hour, now);
  }

  function getWatchEvents(profileId, limit) {
    return db.prepare(
      'SELECT id, profile_id, movie_id, event_type, position, hour_of_day, created_at FROM watch_events WHERE profile_id = ? ORDER BY created_at DESC LIMIT ?'
    ).all(profileId, limit || 200);
  }

  function close() {
    db.close();
  }

  return {
    db,
    getProfiles,
    getProfileById,
    createProfile,
    getTimeline,
    getAllTimelines,
    getContinueWatching,
    upsertTimeline,
    logWatchEvent,
    getWatchEvents,
    close
  };
}

module.exports = { createDatabase };
