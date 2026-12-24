'use strict';

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

/**
 * Creates and initializes the SQLite database for profiles, watch timelines,
 * and behavioral watch events.
 */
function createDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(dbPath);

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
