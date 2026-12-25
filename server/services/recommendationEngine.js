'use strict';

/**
 * Smart Recommendation Engine
 *
 * Combines:
 * 1. Content-based feature vectors (genres, tags, director, cast)
 * 2. Watch completion & early-abandonment behavioral weighting
 * 3. Time-of-day affinity (morning, afternoon, evening, night)
 * 4. Item-to-item cosine similarity ("Because You Watched <Title>")
 */

function getTimeBucket(hour) {
  const h = Number(hour);
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
}

function buildFeatureVector(movie) {
  const vec = Object.create(null);

  function addFeatures(list, prefix, weight) {
    if (!Array.isArray(list)) return;
    for (let i = 0; i < list.length; i++) {
      const key = prefix + ':' + String(list[i]).trim().toLowerCase();
      if (key !== prefix + ':') {
        vec[key] = (vec[key] || 0) + weight;
      }
    }
  }

  addFeatures(movie.genres, 'genre', 3.0);
  addFeatures(movie.tags, 'tag', 2.0);
  addFeatures(movie.cast, 'cast', 1.0);

  if (movie.director) {
    const dirKey = 'director:' + String(movie.director).trim().toLowerCase();
    vec[dirKey] = (vec[dirKey] || 0) + 2.0;
  }

  return vec;
}

function cosineSimilarity(vecA, vecB) {
  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (const key in vecA) {
    const valA = vecA[key];
    magA += valA * valA;
    if (vecB[key]) {
      dot += valA * vecB[key];
    }
  }
  for (const key in vecB) {
    const valB = vecB[key];
    magB += valB * valB;
  }

  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

function computeTimelineWeight(timeline) {
  if (!timeline) return 0;
  if (timeline.completed === 1) return 1.5;

  const duration = Number(timeline.duration) || 0;
  const current = Number(timeline.position_seconds) || 0;
  if (duration <= 0) {
    return current >= 30 ? 0.5 : 0;
  }

  const ratio = current / duration;
  if (ratio >= 0.80) return 1.3;
  if (ratio >= 0.15) return 0.5;
  if (current > 5 && ratio < 0.15) return -0.5; // Early abandonment penalty
  return 0;
}

function buildUserPreferenceVector(moviesById, timelines, watchEvents, currentHour) {
  const prefVec = Object.create(null);
  const currentBucket = getTimeBucket(
    typeof currentHour === 'number' ? currentHour : new Date().getHours()
  );

  // 1. Weight from watch timelines
  for (let i = 0; i < timelines.length; i++) {
    const tl = timelines[i];
    const movie = moviesById[tl.movie_id];
    if (!movie) continue;

    const weight = computeTimelineWeight(tl);
    if (weight === 0) continue;

    const mVec = buildFeatureVector(movie);
    for (const key in mVec) {
      prefVec[key] = (prefVec[key] || 0) + mVec[key] * weight;
    }
  }

  // 2. Time-of-day affinity boost from watch events
  for (let i = 0; i < watchEvents.length; i++) {
    const ev = watchEvents[i];
    if (getTimeBucket(ev.hour_of_day) !== currentBucket) continue;
    const movie = moviesById[ev.movie_id];
    if (!movie) continue;

    const mVec = buildFeatureVector(movie);
    for (const key in mVec) {
      prefVec[key] = (prefVec[key] || 0) + mVec[key] * 0.25;
    }
  }

  return prefVec;
}

function getSimilarMovies(targetMovie, allMovies, limit) {
  const targetVec = buildFeatureVector(targetMovie);
  const scored = [];

  for (let i = 0; i < allMovies.length; i++) {
    const candidate = allMovies[i];
    if (candidate.id === targetMovie.id) continue;
    const sim = cosineSimilarity(targetVec, buildFeatureVector(candidate));
    if (sim > 0) {
      scored.push({ movie: candidate, score: sim });
    }
  }

  scored.sort(function (a, b) {
    return b.score - a.score;
  });

  return scored.slice(0, limit || 10).map(function (entry) {
    return entry.movie;
  });
}

function buildHomeRecommendations(options) {
  const movies = options.movies || [];
  const timelines = options.timelines || [];
  const watchEvents = options.watchEvents || [];
  const profileName = options.profileName || 'You';
  const currentHour = options.currentHour;

  const moviesById = Object.create(null);
  const timelinesById = Object.create(null);

  for (let i = 0; i < movies.length; i++) {
    moviesById[movies[i].id] = movies[i];
  }
  for (let i = 0; i < timelines.length; i++) {
    timelinesById[timelines[i].movie_id] = timelines[i];
  }

  function attachTimeline(movie) {
    const tl = timelinesById[movie.id];
    return Object.assign({}, movie, {
      timeline: tl
        ? {
            currentTime: tl.position_seconds,
            duration: tl.duration,
            completed: Boolean(tl.completed),
            updatedAt: tl.updated_at
          }
        : null
    });
  }

  const rows = [];

  // Row 1: Continue Watching
  const continueItems = timelines
    .filter(function (tl) {
      return tl.completed === 0 && tl.position_seconds >= 5 && moviesById[tl.movie_id];
    })
    .map(function (tl) {
      return attachTimeline(moviesById[tl.movie_id]);
    });

  if (continueItems.length > 0) {
    rows.push({
      id: 'continue-watching',
      title: 'Continue Watching for ' + profileName,
      items: continueItems
    });
  }

  // Row 2: Top Picks for Profile (personalized score)
  const prefVec = buildUserPreferenceVector(moviesById, timelines, watchEvents, currentHour);
  const hasPreferences = Object.keys(prefVec).length > 0;

  const topPicks = movies
    .map(function (m) {
      const mVec = buildFeatureVector(m);
      const prefScore = hasPreferences ? cosineSimilarity(prefVec, mVec) : 0;
      const ratingBonus = (m.rating || 0) / 100;
      const tl = timelinesById[m.id];
      const completedPenalty = tl && tl.completed === 1 ? -0.35 : 0;
      return {
        movie: attachTimeline(m),
        score: prefScore + ratingBonus + completedPenalty
      };
    })
    .sort(function (a, b) {
      return b.score - a.score;
    })
    .map(function (entry) {
      return entry.movie;
    });

  if (topPicks.length > 0) {
    rows.push({
      id: 'top-picks',
      title: hasPreferences ? 'Top Picks for ' + profileName : 'Trending Now',
      items: topPicks.slice(0, 14)
    });
  }

  // Row 3: Because You Watched <Last Completed or Most Watched Movie>
  const anchorTimeline = timelines.find(function (tl) {
    return tl.completed === 1 && moviesById[tl.movie_id];
  }) || timelines.find(function (tl) {
    return tl.position_seconds >= 15 && moviesById[tl.movie_id];
  });

  if (anchorTimeline) {
    const anchorMovie = moviesById[anchorTimeline.movie_id];
    const similar = getSimilarMovies(anchorMovie, movies, 10).map(attachTimeline);
    if (similar.length > 0) {
      rows.push({
        id: 'because-you-watched',
        title: 'Because You Watched ' + anchorMovie.title,
        items: similar
      });
    }
  }

  // Row 4+: Genre Rows ordered by user's genre affinity
  const genreBuckets = Object.create(null);
  for (let i = 0; i < movies.length; i++) {
    const m = movies[i];
    for (let g = 0; g < m.genres.length; g++) {
      const genreName = m.genres[g];
      if (!genreBuckets[genreName]) {
        genreBuckets[genreName] = [];
      }
      genreBuckets[genreName].push(attachTimeline(m));
    }
  }

  const genreNames = Object.keys(genreBuckets).sort(function (a, b) {
    const scoreA = prefVec['genre:' + a.toLowerCase()] || 0;
    const scoreB = prefVec['genre:' + b.toLowerCase()] || 0;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return genreBuckets[b].length - genreBuckets[a].length;
  });

  const maxGenreRows = 6;
  let addedGenreRows = 0;
  for (let i = 0; i < genreNames.length && addedGenreRows < maxGenreRows; i++) {
    const genre = genreNames[i];
    if (genreBuckets[genre].length >= 2) {
      rows.push({
        id: 'genre-' + genre.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        title: genre,
        items: genreBuckets[genre].slice(0, 14)
      });
      addedGenreRows++;
    }
  }

  const hero = continueItems[0] || topPicks[0] || (movies[0] ? attachTimeline(movies[0]) : null);

  return {
    hero: hero,
    rows: rows
  };
}

module.exports = {
  getTimeBucket,
  buildFeatureVector,
  cosineSimilarity,
  computeTimelineWeight,
  buildUserPreferenceVector,
  getSimilarMovies,
  buildHomeRecommendations
};
