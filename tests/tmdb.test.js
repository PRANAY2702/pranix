'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeTmdbItem } = require('../server/services/catalogAdapter');

test('tmdb: normalizes movie and TV items with BingeAPI embed URLs', function () {
  const genreMap = { 28: 'Action', 878: 'Sci-Fi', 18: 'Drama' };

  const movie = normalizeTmdbItem({
    id: 27205,
    title: 'Inception',
    overview: 'Dream heist.',
    release_date: '2010-07-16',
    genre_ids: [28, 878],
    poster_path: '/poster.jpg',
    backdrop_path: '/backdrop.jpg',
    vote_average: 8.4
  }, 'movie', genreMap);

  assert.equal(movie.id, 'movie-27205');
  assert.equal(movie.type, 'movie');
  assert.equal(movie.streamType, 'embed');
  assert.ok(movie.streamUrl.indexOf('https://bingeapi.st/embed/movie/27205') === 0);
  assert.deepEqual(movie.genres, ['Action', 'Sci-Fi']);
  assert.equal(movie.posterUrl, 'https://image.tmdb.org/t/p/w342/poster.jpg');

  const tv = normalizeTmdbItem({
    id: 1396,
    name: 'Breaking Bad',
    overview: 'Chemistry teacher.',
    first_air_date: '2008-01-20',
    genre_ids: [18],
    poster_path: '/bb.jpg',
    vote_average: 9.5
  }, 'tv', genreMap);

  assert.equal(tv.id, 'tv-1396');
  assert.equal(tv.type, 'tvshow');
  assert.ok(tv.streamUrl.indexOf('https://bingeapi.st/embed/tv/1396/1/1') === 0);
});

