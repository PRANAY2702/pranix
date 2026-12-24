'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDatabase } = require('../server/db/database');

test('timeline persistence: creates default profile and saves/updates resume position', function () {
  const db = createDatabase(':memory:');

  const profiles = db.getProfiles();
  assert.equal(profiles.length, 1);
  assert.equal(profiles[0].name, 'Default');

  const profileId = profiles[0].id;
  const saved = db.upsertTimeline(profileId, 'sintel', 120, 888, false);
  assert.equal(saved.position_seconds, 120);
  assert.equal(saved.duration, 888);
  assert.equal(saved.completed, 0);

  const cw = db.getContinueWatching(profileId);
  assert.equal(cw.length, 1);
  assert.equal(cw[0].movie_id, 'sintel');

  db.close();
});

test('timeline persistence: marks completed when >= 90% watched', function () {
  const db = createDatabase(':memory:');
  const profileId = db.getProfiles()[0].id;

  const almostDone = db.upsertTimeline(profileId, 'big-buck-bunny', 540, 596, false);
  assert.equal(almostDone.completed, 1);

  const cw = db.getContinueWatching(profileId);
  assert.equal(cw.length, 0);

  db.close();
});

test('timeline persistence: isolates timelines across profiles', function () {
  const db = createDatabase(':memory:');
  const p1 = db.getProfiles()[0];
  const p2 = db.createProfile('Kids', '#38a169');

  db.upsertTimeline(p1.id, 'tears-of-steel', 300, 734, false);
  db.upsertTimeline(p2.id, 'big-buck-bunny', 50, 596, false);

  const cw1 = db.getContinueWatching(p1.id);
  const cw2 = db.getContinueWatching(p2.id);

  assert.equal(cw1.length, 1);
  assert.equal(cw1[0].movie_id, 'tears-of-steel');
  assert.equal(cw2.length, 1);
  assert.equal(cw2[0].movie_id, 'big-buck-bunny');

  db.close();
});
