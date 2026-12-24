'use strict';

const config = require('../config');

function buildBingeEmbedUrl(tmdbId, mediaType, season, episode) {
  if (mediaType === 'tvshow') {
    const s = season || 1;
    const e = episode || 1;
    return 'https://bingeapi.st/embed/tv/' + encodeURIComponent(tmdbId) + '/' + s + '/' + e + '?autoplay=1&episodes=1&next=1&color=e50914';
  }
  return 'https://bingeapi.st/embed/movie/' + encodeURIComponent(tmdbId) + '?autoplay=1&color=e50914';
}

/**
 * Normalizes a TMDB API v3 movie or TV object into the canonical schema
 * and wires its playback URL to BingeAPI.
 */
function normalizeTmdbItem(raw, forcedMediaType, genreMap, imageBaseUrl) {
  const imgBase = imageBaseUrl || 'https://image.tmdb.org/t/p';
  const tmdbType = forcedMediaType || (raw.media_type === 'tv' || raw.first_air_date ? 'tv' : 'movie');
  const mediaType = tmdbType === 'tv' ? 'tvshow' : 'movie';
  const tmdbId = String(raw.id);

  let genres = [];
  if (Array.isArray(raw.genres) && raw.genres.length) {
    genres = raw.genres.map(function (g) { return g.name; }).filter(Boolean);
  } else if (Array.isArray(raw.genre_ids) && genreMap) {
    genres = raw.genre_ids.map(function (gid) { return genreMap[gid]; }).filter(Boolean);
  }

  let cast = [];
  let director = '';
  if (raw.credits && Array.isArray(raw.credits.cast)) {
    cast = raw.credits.cast.slice(0, 6).map(function (c) { return c.name; }).filter(Boolean);
  }
  if (raw.credits && Array.isArray(raw.credits.crew)) {
    const dir = raw.credits.crew.find(function (c) { return c.job === 'Director'; });
    if (dir) director = dir.name;
  }
  if (!director && Array.isArray(raw.created_by) && raw.created_by.length) {
    director = raw.created_by[0].name;
  }

  const dateStr = raw.release_date || raw.first_air_date || '';
  const year = dateStr ? (parseInt(String(dateStr).slice(0, 4), 10) || 0) : 0;
  const runtimeMins = raw.runtime || (Array.isArray(raw.episode_run_time) && raw.episode_run_time[0]) || 0;

  return {
    id: (mediaType === 'tvshow' ? 'tv-' : 'movie-') + tmdbId,
    tmdbId: tmdbId,
    title: String(raw.title || raw.name || 'Untitled'),
    description: String(raw.overview || ''),
    year: year,
    duration: Number(runtimeMins) * 60,
    genres: genres,
    tags: [],
    cast: cast,
    director: director,
    posterUrl: raw.poster_path ? (imgBase + '/w500' + raw.poster_path) : '/assets/posters/default.svg',
    backdropUrl: raw.backdrop_path
      ? (imgBase + '/w1280' + raw.backdrop_path)
      : (raw.poster_path ? (imgBase + '/w780' + raw.poster_path) : '/assets/posters/default.svg'),
    streamUrl: buildBingeEmbedUrl(tmdbId, mediaType, 1, 1),
    streamType: 'embed',
    type: mediaType,
    rating: Number(raw.vote_average || 0)
  };
}

function createCatalogAdapter(options) {
  const tmdbOpts = (options && options.tmdb) || options || config.tmdb;
  let cachedMovies = null;
  let cacheExpiresAt = 0;
  let cachedGenreMap = null;

  async function fetchTmdbJson(endpointPath) {
    const key = tmdbOpts.apiKey;
    if (!key) {
      throw new Error('TMDB_API_KEY is missing in environment variables');
    }
    const isBearer = key.indexOf('eyJ') === 0 || key.length > 64;
    const sep = endpointPath.indexOf('?') === -1 ? '?' : '&';
    const headers = { Accept: 'application/json' };
    if (isBearer) {
      headers.Authorization = 'Bearer ' + key;
    }

    const hosts = [tmdbOpts.baseUrl];
    if (tmdbOpts.baseUrl !== 'https://api.themoviedb.org/3') {
      hosts.push('https://api.themoviedb.org/3');
    }

    let lastErr = null;
    for (let i = 0; i < hosts.length; i++) {
      const url = hosts[i] + endpointPath + (isBearer ? '' : sep + 'api_key=' + encodeURIComponent(key));
      try {
        const response = await fetch(url, {
          headers: headers,
          signal: AbortSignal.timeout(8000)
        });
        if (!response.ok) {
          throw new Error('TMDB API error: ' + response.status + ' ' + response.statusText);
        }
        return response.json();
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  }

  async function getTmdbGenreMap() {
    if (cachedGenreMap) return cachedGenreMap;
    const [movieGenres, tvGenres] = await Promise.all([
      fetchTmdbJson('/genre/movie/list?language=en-US'),
      fetchTmdbJson('/genre/tv/list?language=en-US')
    ]);
    const map = Object.create(null);
    const all = (movieGenres.genres || []).concat(tvGenres.genres || []);
    for (let i = 0; i < all.length; i++) {
      map[all[i].id] = all[i].name;
    }
    cachedGenreMap = map;
    return map;
  }

  async function getMovies(forceRefresh) {
    const now = Date.now();
    if (!forceRefresh && cachedMovies && now < cacheExpiresAt) {
      return cachedMovies;
    }

    const genreMap = await getTmdbGenreMap();
    const [trendMovies, popMovies, trendTv, popTv] = await Promise.all([
      fetchTmdbJson('/trending/movie/week?language=en-US'),
      fetchTmdbJson('/movie/popular?language=en-US&page=1'),
      fetchTmdbJson('/trending/tv/week?language=en-US'),
      fetchTmdbJson('/tv/popular?language=en-US&page=1')
    ]);

    const seen = Object.create(null);
    const merged = [];

    function addBatch(results, tmdbType) {
      if (!Array.isArray(results)) return;
      for (let i = 0; i < results.length; i++) {
        const normalized = normalizeTmdbItem(results[i], tmdbType, genreMap, tmdbOpts.imageBaseUrl);
        if (!seen[normalized.id]) {
          seen[normalized.id] = true;
          merged.push(normalized);
        }
      }
    }

    addBatch(trendMovies.results, 'movie');
    addBatch(popMovies.results, 'movie');
    addBatch(trendTv.results, 'tv');
    addBatch(popTv.results, 'tv');

    cachedMovies = merged;
    cacheExpiresAt = now + (tmdbOpts.cacheTtlMs || 300000);
    return cachedMovies;
  }

  async function getMovieById(movieId) {
    const targetId = String(movieId);
    let tmdbType = 'movie';
    let rawId = targetId;
    if (targetId.indexOf('tv-') === 0) {
      tmdbType = 'tv';
      rawId = targetId.slice(3);
    } else if (targetId.indexOf('movie-') === 0) {
      tmdbType = 'movie';
      rawId = targetId.slice(6);
    }

    const genreMap = await getTmdbGenreMap();
    const detail = await fetchTmdbJson(
      '/' + tmdbType + '/' + encodeURIComponent(rawId) + '?append_to_response=credits&language=en-US'
    );
    return normalizeTmdbItem(detail, tmdbType, genreMap, tmdbOpts.imageBaseUrl);
  }

  async function searchMovies(query) {
    const q = String(query || '').trim();
    if (!q) {
      return getMovies(false);
    }

    const genreMap = await getTmdbGenreMap();
    const data = await fetchTmdbJson(
      '/search/multi?query=' + encodeURIComponent(q) + '&include_adult=false&language=en-US&page=1'
    );
    const results = (data.results || []).filter(function (item) {
      return item.media_type === 'movie' || item.media_type === 'tv';
    });
    return results.map(function (item) {
      return normalizeTmdbItem(item, item.media_type, genreMap, tmdbOpts.imageBaseUrl);
    });
  }

  return {
    getMovies: getMovies,
    getMovieById: getMovieById,
    searchMovies: searchMovies,
    normalizeTmdbItem: normalizeTmdbItem,
    buildBingeEmbedUrl: buildBingeEmbedUrl
  };
}

module.exports = {
  createCatalogAdapter: createCatalogAdapter,
  normalizeTmdbItem: normalizeTmdbItem,
  buildBingeEmbedUrl: buildBingeEmbedUrl
};
