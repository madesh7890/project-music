/**
 * Genre Classification & Discovery API Router (Phase 6)
 */

const express = require('express');
const router = express.Router();
const {
  CANONICAL_GENRES,
  normalizeGenreName,
  setAdminGenreOverride,
  getAllAdminOverrides
} = require('../services/genreClassifier');
const { searchSongsCatalog, deduplicateSongs, fetchCuratedKuthuTracks } = require('../services/metadataService');
const { getCacheAsync, setCacheAsync } = require('../services/cacheService');

router.get('/', (req, res) => {
  res.json({
    success: true,
    genres: CANONICAL_GENRES,
    overridesCount: Object.keys(getAllAdminOverrides()).length
  });
});

router.get('/:genre', async (req, res) => {
  try {
    const canonical = normalizeGenreName(req.params.genre);
    if (!canonical) {
      return res.status(404).json({ success: false, error: 'Genre not supported', available: CANONICAL_GENRES });
    }
    const lang = (req.query.language || 'tamil').toLowerCase();
    const cacheKey = `genre_${canonical}_${lang}`;
    const cached = await getCacheAsync(cacheKey);
    if (cached) return res.json({ success: true, ...cached, cached: true });

    let strict = [];
    if (canonical === 'Tamil Kuthu') {
      strict = await fetchCuratedKuthuTracks({ language: lang, limit: 30 });
    } else {
      const batches = await Promise.all([
        searchSongsCatalog(`${lang} ${canonical} songs`, { count: 20, language: lang }),
        searchSongsCatalog(`best ${canonical} ${lang} hits`, { count: 16, language: lang })
      ]);

      strict = deduplicateSongs(batches.flat()).filter(s =>
        (s.genres || []).includes(canonical) ||
        (canonical === 'Love' && (s.genres || []).includes('Romantic'))
      );
    }

    const payload = {
      genre: canonical,
      language: lang,
      total: strict.length,
      songs: strict.slice(0, 24)
    };
    await setCacheAsync(cacheKey, payload, 40 * 60 * 1000);
    res.json({ success: true, ...payload });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin verification override endpoint
router.post('/admin/override', (req, res) => {
  const adminKey = process.env.ADMIN_SECRET || 'dev_admin_key';
  const providedKey = req.headers['x-admin-key'] || req.body?.adminKey;
  if (providedKey !== adminKey && process.env.NODE_ENV === 'production') {
    return res.status(403).json({ success: false, error: 'Unauthorized admin action' });
  }
  const { songId, genres } = req.body || {};
  const updated = setAdminGenreOverride(songId, genres);
  if (!updated) {
    return res.status(400).json({ success: false, error: 'Provide valid songId and canonical genres array' });
  }
  res.json({ success: true, songId, genres: updated });
});

module.exports = router;
