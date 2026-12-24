'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeTmdbItem } = require('../server/services/catalogAdapter');
const {
  buildHomeRecommendations,
  getSimilarMovies
} = require('../server/services/recommendationEngine');

const genreMap = { 28: 'Action', 878: 'Sci-Fi', 18: 'Drama', 53: 'Thriller' };

const movies = [
  normalizeTmdbItem({
    id: 27205,
    title: 'Inception',
    overview: 'Dream heist.',
    release_date: '2010-07-16',
    genre_ids: [28, 878, 53],
    vote_average: 8.4
  }, 'movie', genreMap),
  normalizeTmdbItem({
    id: 157336,
    title: 'Interstellar',
    overview: 'Space travel.',
    release_date: '2014-11-05',
    genre_ids: [878, 18],
    vote_average: 8.7
  }, 'movie', genreMap),
  normalizeTmdbItem({
    id: 155,
    title: 'The Dark Knight',
    overview: 'Gotham.',
    release_date: '2008-07-18',
    genre_ids: [28, 18, 53],
    vote_average: 9.0
  }, 'movie', genreMap)
];

test('recommendations: getSimilarMovies ranks shared genres/tags highest', function () {
  const inception = movies[0];
  const similar = getSimilarMovies(inception, movies, 2);

  assert.ok(similar.length > 0);
  for (let i = 0; i < similar.length; i++) {
    const sharesGenre = similar[i].genres.some(function (g) {
      return inception.genres.includes(g);
    });
    assert.ok(sharesGenre, similar[i].title + ' should share a genre with Inception');
  }
});

test('recommendations: buildHomeRecommendations generates Continue Watching and Because You Watched', function () {
  const home = buildHomeRecommendations({
    movies: movies,
    profileName: 'Alex',
    currentHour: 20,
    timelines: [
      { movie_id: 'movie-27205', position_seconds: 8880, duration: 8880, completed: 1, updated_at: 2000 },
      { movie_id: 'movie-157336', position_seconds: 1200, duration: 10140, completed: 0, updated_at: 3000 }
    ],
    watchEvents: [
      { movie_id: 'movie-27205', event_type: 'complete', position: 8880, hour_of_day: 20 }
    ]
  });

  const rowIds = home.rows.map(function (r) { return r.id; });
  assert.ok(rowIds.includes('continue-watching'));
  assert.ok(rowIds.includes('top-picks'));
  assert.ok(rowIds.includes('because-you-watched'));

  const cwRow = home.rows.find(function (r) { return r.id === 'continue-watching'; });
  assert.equal(cwRow.items[0].id, 'movie-157336');
  assert.equal(cwRow.items[0].timeline.currentTime, 1200);
});
