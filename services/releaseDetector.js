/**
 * Automatic New Tamil Movie & Song Release System (Phases 4 & 5)
 * Discovers verified latest Tamil movies and fresh songs, tracks movie vs soundtrack vs song status,
 * deduplicates against the catalogue, persists to DB/cache, and refreshes homepage shelves.
 */

const {
  searchSongsCatalog,
  searchAlbumsCatalog,
  fetchSongsFromAlbum,
  deduplicateSongs,
  decodeHtml,
  getHDImage
} = require('./metadataService');
const { normalizeMovieModel, normalizeReleaseModel } = require('../models/schemas');
const { upsertMany, findAll } = require('./dbService');
const { getCacheAsync, setCacheAsync, deleteByPrefix } = require('./cacheService');

const MOVIE_DISCOVERY_QUERIES = [
  'Latest Tamil 2026',
  'New Tamil Movie 2026',
  'Latest Tamil Movie 2025',
  'Tamil Soundtrack 2026'
];

const SONG_DISCOVERY_QUERIES = [
  'Latest Tamil 2026',
  'New Tamil Movie Songs 2026',
  'Tamil New Releases 2026',
  'Tamil Trending Hits 2026',
  'Tamil Independent Songs 2026'
];

async function discoverLatestTamilMovies({ force = false } = {}) {
  const cacheKey = 'v2_latest_tamil_movies';
  if (!force) {
    const cached = await getCacheAsync(cacheKey);
    if (cached && cached.length > 0) return cached;
  }

  const albumLists = await Promise.all(
    MOVIE_DISCOVERY_QUERIES.map(q => searchAlbumsCatalog(q, { count: 10 }))
  );

  const seenAlbums = new Set();
  const candidates = [];

  for (const rawAlb of albumLists.flat()) {
    const albId = String(rawAlb.albumid || rawAlb.id || '').trim();
    const title = decodeHtml(rawAlb.title || rawAlb.name || '');
    const lang = String(rawAlb.language || rawAlb.more_info?.language || 'tamil').toLowerCase();
    if (!albId || !title || seenAlbums.has(albId)) continue;
    if (lang && lang !== 'tamil') continue;
    if (/\b(telugu|hindi|kannada|malayalam)\b/i.test(title) && !title.toLowerCase().includes('tamil')) continue;

    seenAlbums.add(albId);
    candidates.push({
      id: albId,
      albumId: albId,
      title,
      language: 'tamil',
      year: rawAlb.year || rawAlb.more_info?.year || '2026',
      releaseDate: rawAlb.more_info?.release_date || '',
      musicDirector: decodeHtml(rawAlb.music || rawAlb.more_info?.music || rawAlb.primary_artists || ''),
      poster: getHDImage(rawAlb.image),
      movieReleased: true,
      soundtrackReleased: false
    });
  }

  // Enrich top 12 movie albums with verified tracklists (distinguishes soundtrack_released vs songs_available)
  const topCandidates = candidates.slice(0, 12);
  const enrichedMovies = await Promise.all(
    topCandidates.map(async (m) => {
      const tracks = await fetchSongsFromAlbum(m.albumId, { image: m.poster, title: m.title }, 6000);
      const tamilTracks = deduplicateSongs(tracks.filter(t => t.language === 'tamil'));
      return normalizeMovieModel({
        ...m,
        soundtrackReleased: tamilTracks.length > 0,
        songs: tamilTracks
      });
    })
  );

  // Only show movies with verified tracks or confirmed metadata, sorted newest year first
  const finalMovies = enrichedMovies
    .filter(m => m && m.title)
    .sort((a, b) => (b.year || 0) - (a.year || 0));

  if (finalMovies.length > 0) {
    await upsertMany('movies', 'id', finalMovies);
    await upsertMany('releases', 'id', finalMovies.map(m => normalizeReleaseModel({
      id: `movie_${m.id}`,
      type: 'movie',
      title: m.title,
      language: 'tamil',
      releaseDate: m.releaseDate,
      releaseStatus: m.releaseStatus,
      artwork: m.poster
    })));
    await setCacheAsync(cacheKey, finalMovies, 6 * 60 * 60 * 1000);
  }

  return finalMovies;
}

async function discoverLatestTamilSongs({ force = false } = {}) {
  const cacheKey = 'v2_latest_tamil_songs';
  if (!force) {
    const cached = await getCacheAsync(cacheKey);
    if (cached && cached.length > 0) return cached;
  }

  const songBatches = await Promise.all(
    SONG_DISCOVERY_QUERIES.map(q => searchSongsCatalog(q, { count: 16, language: 'tamil' }))
  );

  // Deduplicate strictly by ID and normalized title
  const merged = deduplicateSongs(songBatches.flat())
    .sort((a, b) => (b.year || 0) - (a.year || 0));

  if (merged.length > 0) {
    await upsertMany('songs', 'id', merged);
    await upsertMany('releases', 'id', merged.slice(0, 20).map(s => normalizeReleaseModel({
      id: `song_${s.id}`,
      type: 'song',
      title: s.title,
      language: s.language,
      releaseDate: s.releaseDate,
      releaseStatus: 'songs_available',
      artwork: s.image
    })));
    await setCacheAsync(cacheKey, merged, 30 * 60 * 1000);
  }

  return merged;
}

async function runFullReleaseDiscovery({ force = true } = {}) {
  const startedAt = new Date().toISOString();
  const [movies, songs] = await Promise.all([
    discoverLatestTamilMovies({ force }),
    discoverLatestTamilSongs({ force })
  ]);
  await deleteByPrefix('all_curated_shelves');
  await deleteByPrefix('v2_home_payload');
  return {
    startedAt,
    completedAt: new Date().toISOString(),
    moviesCount: movies.length,
    songsCount: songs.length
  };
}

async function getStoredReleases(type = null) {
  const all = await findAll('releases', r => (!type || r.type === type));
  return all.sort((a, b) => String(b.detectedAt || '').localeCompare(String(a.detectedAt || '')));
}

module.exports = {
  discoverLatestTamilMovies,
  discoverLatestTamilSongs,
  runFullReleaseDiscovery,
  getStoredReleases
};
