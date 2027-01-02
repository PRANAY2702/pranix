'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeTmdbItem, buildVidSrcEmbedUrl, buildVidRiftEmbedUrl, buildCinemaOsEmbedUrl } = require('../server/services/catalogAdapter');

test('tmdb: normalizes movie and TV items with hdplay4u.net IMDb embed URLs', function () {
  const genreMap = { 28: 'Action', 878: 'Sci-Fi', 18: 'Drama' };

  const movie = normalizeTmdbItem({
    id: 27205,
    imdb_id: 'tt1375666',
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
  assert.equal(movie.streamUrl, 'https://hdplay4u.net/tt1375666');
  assert.deepEqual(movie.genres, ['Action', 'Sci-Fi']);
  assert.equal(movie.posterUrl, 'https://image.tmdb.org/t/p/w342/poster.jpg');

  const tv = normalizeTmdbItem({
    id: 1396,
    external_ids: { imdb_id: 'tt0903747' },
    name: 'Breaking Bad',
    overview: 'Chemistry teacher.',
    first_air_date: '2008-01-20',
    genre_ids: [18],
    poster_path: '/bb.jpg',
    vote_average: 9.5
  }, 'tv', genreMap);

  assert.equal(tv.id, 'tv-1396');
  assert.equal(tv.type, 'tvshow');
  assert.equal(tv.streamUrl, 'https://hdplay4u.net/tt0903747');
  assert.equal(
    buildVidSrcEmbedUrl('tt0903747', 'tvshow', 0, 0, '1396'),
    'https://vidsrc.sh/embed/tv/tt0903747/1/1?autonext=1&ds_lang=en'
  );
  assert.equal(
    buildVidSrcEmbedUrl('tt0903747', 'tvshow', 2, 5, '1396'),
    'https://vidsrc.sh/embed/tv/tt0903747/2/5?autonext=1&ds_lang=en'
  );
  assert.equal(
    buildVidRiftEmbedUrl('27205', 'movie'),
    'https://embed.vidrift.net/embed/movie/27205'
  );
  assert.equal(
    buildVidRiftEmbedUrl('1396', 'tvshow', 2, 3),
    'https://embed.vidrift.net/embed/tv/1396/2/3'
  );
  assert.equal(
    buildCinemaOsEmbedUrl('550', 'movie'),
    'https://cinemaos.in/watch/movie/550'
  );
  assert.equal(
    buildCinemaOsEmbedUrl('1396', 'tvshow', 2, 3),
    'https://cinemaos.in/watch/tv/1396?season=2&episode=3'
  );
});
