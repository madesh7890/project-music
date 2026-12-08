/**
 * Personalised Recommendation Engine (Phase 9)
 * Rule-based preference profiler analyzing user listening history, genres, composers & eras
 * to generate tailored "Made For You" collections & next-listen recommendations.
 */

const { searchSongsCatalog, deduplicateSongs } = require('./metadataService');
const { classifySongGenres } = require('./genreClassifier');
const { getCacheAsync, setCacheAsync } = require('./cacheService');

function analyzeUserTaste(history = [], favorites = []) {
  const combined = [...favorites, ...history];
  const genreCounts = {};
  const artistCounts = {};
  const eraCounts = {};

  for (const song of combined) {
    if (!song) continue;
    const genres = Array.isArray(song.genres) && song.genres.length > 0
      ? song.genres
      : classifySongGenres(song);
    genres.forEach(g => {
      genreCounts[g] = (genreCounts[g] || 0) + 1;
    });

    const primaryArtist = String(song.music || song.artist || '').split(',')[0].trim();
    if (primaryArtist) {
      artistCounts[primaryArtist] = (artistCounts[primaryArtist] || 0) + 1;
    }

    const yr = parseInt(song.year, 10);
    if (yr >= 2020) eraCounts['2020s'] = (eraCounts['2020s'] || 0) + 1;
    else if (yr >= 2010) eraCounts['2010s'] = (eraCounts['2010s'] || 0) + 1;
    else if (yr >= 2000) eraCounts['2000s'] = (eraCounts['2000s'] || 0) + 1;
    else if (yr >= 1990) eraCounts['90s'] = (eraCounts['90s'] || 0) + 1;
    else if (yr >= 1980) eraCounts['80s'] = (eraCounts['80s'] || 0) + 1;
  }

  const topGenres = Object.entries(genreCounts).sort((a, b) => b[1] - a[1]).map(e => e[0]);
  const topArtists = Object.entries(artistCounts).sort((a, b) => b[1] - a[1]).map(e => e[0]);
  const topEras = Object.entries(eraCounts).sort((a, b) => b[1] - a[1]).map(e => e[0]);

  return { topGenres, topArtists, topEras };
}

async function generateRecommendations({ history = [], favorites = [], limit = 16 } = {}) {
  const taste = analyzeUserTaste(history, favorites);
  const queries = [];

  if (taste.topGenres.length > 0) {
    const g = taste.topGenres[0];
    queries.push(`${g} tamil songs`);
  }
  if (taste.topArtists.length > 0) {
    queries.push(`${taste.topArtists[0]} tamil hits`);
  }
  if (taste.topEras.length > 0) {
    const era = taste.topEras[0];
    if (era === '80s' || era === '90s') {
      queries.push(`Vintage ${era} Tamil Hits`);
    } else {
      queries.push(`Latest Tamil Hits 2026`);
    }
  }

  if (queries.length === 0) {
    queries.push('Latest Tamil 2026', 'Tamil Melody Hits', 'Anirudh Tamil Hits');
  }

  const cacheKey = `rec_${queries.join('|').toLowerCase()}`;
  const cached = await getCacheAsync(cacheKey);
  if (cached) {
    return { taste, recommendations: cached.slice(0, limit), reason: queries[0] };
  }

  const batches = await Promise.all(
    queries.slice(0, 3).map(q => searchSongsCatalog(q, { count: 10, language: 'tamil' }))
  );
  const playedIds = new Set(history.map(s => s?.id).filter(Boolean));
  const merged = deduplicateSongs(batches.flat());

  // Slightly prioritize fresh unplayed matches while keeping top favorites if sparse
  const freshFirst = [
    ...merged.filter(s => !playedIds.has(s.id)),
    ...merged.filter(s => playedIds.has(s.id))
  ];

  await setCacheAsync(cacheKey, freshFirst, 20 * 60 * 1000);
  return {
    taste,
    reason: queries[0],
    recommendations: freshFirst.slice(0, limit)
  };
}

module.exports = {
  analyzeUserTaste,
  generateRecommendations
};
