/**
 * V2.0 Advanced Homepage API Router (Phase 2)
 * Serves Hero Spotlight, Latest Tamil Movies, Latest Tamil Songs, Trending Tamil Songs,
 * Tamil Songs 2026, Tamil Kuthu, Tamil Melody, Tamil Love Songs, Malayalam/Hindi/Telugu,
 * Popular Artists, Recently Played & Made For You sections.
 */

const express = require('express');
const router = express.Router();
const { searchSongsCatalog, deduplicateSongs, fetchCuratedKuthuTracks } = require('../services/metadataService');
const { discoverLatestTamilMovies, discoverLatestTamilSongs } = require('../services/releaseDetector');
const { generateRecommendations } = require('../services/recommendationEngine');
const { getCacheAsync, setCacheAsync } = require('../services/cacheService');

const POPULAR_ARTISTS = [
  { id: 'anirudh', name: 'Anirudh Ravichander', role: 'Rockstar Composer', language: 'tamil', query: 'Anirudh Tamil Hits', image: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=400&h=400&fit=crop' },
  { id: 'ar_rahman', name: 'A.R. Rahman', role: 'Isaipuyal • Academy Winner', language: 'tamil', query: 'AR Rahman Tamil Hits', image: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=400&h=400&fit=crop' },
  { id: 'ilaiyaraaja', name: 'Ilaiyaraaja', role: 'Isaignani • 80s & 90s Legend', language: 'tamil', query: 'Ilaiyaraaja Tamil Classics', image: 'https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=400&h=400&fit=crop' },
  { id: 'yuvan', name: 'Yuvan Shankar Raja', role: 'U1 • Soul & Rhythm', language: 'tamil', query: 'Yuvan Shankar Raja Tamil Hits', image: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=400&h=400&fit=crop' },
  { id: 'gv_prakash', name: 'G.V. Prakash Kumar', role: 'Melody & Mass Hitmaker', language: 'tamil', query: 'GV Prakash Tamil Hits', image: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=400&h=400&fit=crop' },
  { id: 'sai_abhyankkar', name: 'Sai Abhyankkar', role: '2026 Indie & Cinema Sensation', language: 'tamil', query: 'Sai Abhyankkar Tamil', image: 'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=400&h=400&fit=crop' },
  { id: 'harris', name: 'Harris Jayaraj', role: 'Romantic Classics Maestro', language: 'tamil', query: 'Harris Jayaraj Tamil Melodies', image: 'https://images.unsplash.com/photo-1507676184212-d03ab07a01bf?w=400&h=400&fit=crop' },
  { id: 'spb', name: 'S.P. Balasubrahmanyam', role: 'Evergreen Playback Legend', language: 'tamil', query: 'SPB Tamil Evergreen Hits', image: 'https://images.unsplash.com/photo-1516280440614-37939bbacd81?w=400&h=400&fit=crop' }
];

const V2_SHELF_DEFINITIONS = [
  { id: 'latest_tamil_songs', title: '🆕 Latest Tamil Songs', subtitle: 'Freshly released Tamil tracks & movie singles', query: 'Latest Tamil 2026', lang: 'tamil' },
  { id: 'trending_tamil_songs', title: '🔥 Trending Tamil Songs', subtitle: 'Top viral Tamil hits & chartbusters right now', query: 'Tamil Trending Hits 2026', lang: 'tamil' },
  { id: 'tamil_songs_2026', title: '📅 Tamil Songs 2026', subtitle: 'Verified 2026 Tamil cinema & indie releases', query: 'Tamil Songs 2026', lang: 'tamil', filterYear: 2026 },
  { id: 'tamil_kuthu', title: '🥁 Tamil Kuthu', subtitle: 'High-energy mass, dance & local kuthu bangers', query: 'Tamil Kuthu Mass Hits', lang: 'tamil' },
  { id: 'tamil_melody', title: '🎶 Tamil Melody', subtitle: 'Soulful, soothing Tamil acoustic & breeze hits', query: 'Tamil Evergreen Melodies', lang: 'tamil' },
  { id: 'tamil_love', title: '💖 Tamil Love Songs', subtitle: 'Timeless romantic duets & heart-melting melodies', query: 'Tamil Romantic Love Hits', lang: 'tamil' },
  { id: 'malayalam_new', title: '🌴 Malayalam New Releases', subtitle: 'Fresh Mollywood & indie hits', query: 'Latest Malayalam Hits', lang: 'malayalam' },
  { id: 'hindi_trending', title: '🎧 Hindi Trending Songs', subtitle: 'Bollywood top chartbusters & romantic hits', query: 'Latest Hindi Hits', lang: 'hindi' },
  { id: 'telugu_latest', title: '🎬 Telugu Latest Songs', subtitle: 'Tollywood trending blockbusters', query: 'Latest Telugu Hits', lang: 'telugu' }
];

async function buildHomePayload() {
  const cacheKey = 'v2_home_payload_v1';
  const cached = await getCacheAsync(cacheKey);
  if (cached) return { ...cached, cached: true };

  const [latestMovies, latestSongs, ...shelfResults] = await Promise.all([
    discoverLatestTamilMovies(),
    discoverLatestTamilSongs(),
    ...V2_SHELF_DEFINITIONS.map(async (def) => {
      let songs = def.id === 'tamil_kuthu'
        ? await fetchCuratedKuthuTracks({ language: 'tamil', limit: 16 })
        : await searchSongsCatalog(def.query, { count: 14, language: def.lang });
      if (def.filterYear) {
        const strict = songs.filter(s => s.year === def.filterYear);
        if (strict.length >= 4) songs = strict;
      }
      return {
        id: def.id,
        title: def.title,
        subtitle: def.subtitle,
        language: def.lang,
        songs: deduplicateSongs(songs).slice(0, 12)
      };
    })
  ]);

  // Inject discovered latest Tamil songs into the first shelf so they stay unified & fresh
  if (shelfResults[0] && latestSongs.length > 0) {
    shelfResults[0].songs = deduplicateSongs([...latestSongs, ...shelfResults[0].songs]).slice(0, 14);
  }

  const spotlight = (latestSongs[0]) || (shelfResults[0]?.songs?.[0]) || null;

  const payload = {
    spotlight,
    latestTamilMovies: latestMovies.slice(0, 12),
    popularArtists: POPULAR_ARTISTS,
    sections: shelfResults.filter(s => s.songs && s.songs.length > 0),
    generatedAt: new Date().toISOString()
  };

  await setCacheAsync(cacheKey, payload, 25 * 60 * 1000);
  return payload;
}

router.get('/', async (req, res) => {
  try {
    const payload = await buildHomePayload();
    res.json({ success: true, ...payload });
  } catch (err) {
    console.error('V2 Home error:', err);
    res.status(500).json({ success: false, error: 'Failed to load homepage sections.' });
  }
});

router.post('/personalized', async (req, res) => {
  try {
    const { history = [], favorites = [] } = req.body || {};
    const rec = await generateRecommendations({ history, favorites, limit: 12 });
    res.json({ success: true, ...rec });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
