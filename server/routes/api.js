'use strict';

const express = require('express');
const {
  buildHomeRecommendations,
  getSimilarMovies
} = require('../services/recommendationEngine');
const {
  buildHdPlayEmbedUrl,
  buildVidRiftEmbedUrl,
  buildBingeEmbedUrl,
  buildVidSrcEmbedUrl
} = require('../services/catalogAdapter');

function parseBodySafely(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch (_err) {
      return {};
    }
  }
  return {};
}

function stripStreamFields(movie) {
  if (!movie) return null;
  const copy = Object.assign({}, movie);
  delete copy.streamUrl;
  return copy;
}

function createApiRouter(deps) {
  const router = express.Router();
  const db = deps.db;
  const catalog = deps.catalog;

  function resolveProfile(req) {
    const rawId = req.query.profileId || (req.body && req.body.profileId);
    const parsedId = parseInt(rawId, 10);
    if (parsedId) {
      const found = db.getProfileById(parsedId);
      if (found) return found;
    }
    const all = db.getProfiles();
    return all[0];
  }

  // Profiles
  router.get('/profiles', function (_req, res) {
    res.json({ profiles: db.getProfiles() });
  });

  router.post('/profiles', function (req, res) {
    const body = parseBodySafely(req);
    try {
      const profile = db.createProfile(body.name, body.avatarColor);
      res.status(201).json({ profile: profile });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Home screen (Hero + Continue Watching + Smart Recommendations + Genre Rows)
  router.get('/home', async function (req, res) {
    try {
      const profile = resolveProfile(req);
      const typeFilter = String(req.query.type || '').toLowerCase();
      let movies = await catalog.getMovies(false);
      if (typeFilter === 'movie' || typeFilter === 'tvshow') {
        movies = movies.filter(function (m) { return m.type === typeFilter; });
      }
      const timelines = db.getAllTimelines(profile.id);
      const watchEvents = db.getWatchEvents(profile.id, 200);

      const homeData = buildHomeRecommendations({
        movies: movies,
        timelines: timelines,
        watchEvents: watchEvents,
        profileName: profile.name
      });

      res.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      res.json({
        profile: profile,
        hero: stripStreamFields(homeData.hero),
        rows: homeData.rows.map(function (r) {
          return {
            id: r.id,
            title: r.title,
            items: (r.items || []).map(stripStreamFields)
          };
        })
      });
    } catch (err) {
      console.error('/api/home error:', err.message);
      res.status(502).json({ error: 'Failed to load catalog: ' + err.message });
    }
  });

  // Movie detail + timeline + similar movies
  router.get('/movies/:id', async function (req, res) {
    try {
      const profile = resolveProfile(req);
      const movie = await catalog.getMovieById(req.params.id);
      if (!movie) {
        return res.status(404).json({ error: 'Movie not found' });
      }
      const allMovies = await catalog.getMovies(false);
      const tl = db.getTimeline(profile.id, movie.id);
      const similar = getSimilarMovies(movie, allMovies, 6);

      res.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      res.json({
        movie: stripStreamFields(Object.assign({}, movie, {
          timeline: tl
            ? {
                currentTime: tl.position_seconds,
                duration: tl.duration,
                completed: Boolean(tl.completed),
                updatedAt: tl.updated_at
              }
            : null
        })),
        similar: similar.map(stripStreamFields)
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Search
  router.get('/search', async function (req, res) {
    try {
      const profile = resolveProfile(req);
      const query = String(req.query.q || '');
      const typeFilter = String(req.query.type || '').toLowerCase();
      let matches = await catalog.searchMovies(query);
      if (typeFilter === 'movie' || typeFilter === 'tvshow') {
        matches = matches.filter(function (m) { return m.type === typeFilter; });
      }
      const timelines = db.getAllTimelines(profile.id);
      const tlMap = Object.create(null);
      for (let i = 0; i < timelines.length; i++) {
        tlMap[timelines[i].movie_id] = timelines[i];
      }

      const results = matches.map(function (m) {
        const tl = tlMap[m.id];
        return stripStreamFields(Object.assign({}, m, {
          timeline: tl
            ? {
                currentTime: tl.position_seconds,
                duration: tl.duration,
                completed: Boolean(tl.completed),
                updatedAt: tl.updated_at
              }
            : null
        }));
      });

      res.json({ query: query, results: results });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // TV season episode list
  router.get('/tv/:id/season/:season', async function (req, res) {
    try {
      const result = await catalog.getTvSeasonEpisodes(req.params.id, req.params.season);
      res.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // On-demand stream URL resolution (keeps streamUrl out of catalog/search responses)
  router.get('/play/:id', async function (req, res) {
    try {
      const movie = await catalog.getMovieById(req.params.id);
      if (!movie) {
        return res.status(404).json({ error: 'Movie not found' });
      }
      const provider = String(req.query.provider || 'hdplay4u').toLowerCase();
      const season = parseInt(req.query.season, 10) || 1;
      const episode = parseInt(req.query.episode, 10) || 1;
      let streamUrl = '';
      let activeProvider = provider;

      if (provider === 'vidrift') {
        activeProvider = 'vidrift';
        streamUrl = buildVidRiftEmbedUrl(movie.tmdbId, movie.type, season, episode);
      } else if (provider === 'bingebang' || provider === 'bingeapi') {
        activeProvider = 'bingebang';
        streamUrl = buildBingeEmbedUrl(movie.tmdbId, movie.type, season, episode);
      } else if (provider === 'vidsrc') {
        activeProvider = 'vidsrc';
        streamUrl = buildVidSrcEmbedUrl(movie.imdbId, movie.type, season, episode, movie.tmdbId);
      } else {
        activeProvider = 'hdplay4u';
        streamUrl = buildHdPlayEmbedUrl(movie.imdbId);
      }

      if (!streamUrl) {
        return res.status(404).json({ error: 'Stream not available for this provider' });
      }
      res.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      res.json({
        streamUrl: streamUrl,
        streamType: movie.streamType || 'embed',
        provider: activeProvider
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Timeline Sync (supports application/json and text/plain from sendBeacon)
  router.post('/timeline', function (req, res) {
    const body = parseBodySafely(req);
    const movieId = body.movieId;
    if (!movieId) {
      return res.status(400).json({ error: 'movieId is required' });
    }

    const profileId = parseInt(body.profileId, 10) || resolveProfile(req).id;
    const currentTime = Number(body.currentTime) || 0;
    const duration = Number(body.duration) || 0;
    const eventType = body.eventType || 'progress';
    const forceCompleted = eventType === 'complete';

    const saved = db.upsertTimeline(profileId, movieId, currentTime, duration, forceCompleted);
    if (eventType === 'play' || eventType === 'pause' || eventType === 'complete' || eventType === 'skip') {
      db.logWatchEvent(profileId, movieId, eventType, currentTime);
    }

    res.json({
      timeline: {
        profileId: saved.profile_id,
        movieId: saved.movie_id,
        currentTime: saved.position_seconds,
        duration: saved.duration,
        completed: Boolean(saved.completed),
        updatedAt: saved.updated_at
      }
    });
  });

  return router;
}

module.exports = { createApiRouter };
