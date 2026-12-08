/**
 * Recommendations & Cloud User Sync API Router (Phases 9 & 15)
 */

const express = require('express');
const router = express.Router();
const { generateRecommendations } = require('../services/recommendationEngine');
const { authOptionalMiddleware, authRequiredMiddleware } = require('../services/securityService');
const { findOne, upsertItem } = require('../services/dbService');

router.use(authOptionalMiddleware);

router.post('/personalized', async (req, res) => {
  try {
    let { history = [], favorites = [], limit = 16 } = req.body || {};
    if (req.user?.id) {
      const savedFav = await findOne('favorites', 'userId', req.user.id);
      const savedHist = await findOne('history', 'userId', req.user.id);
      if (savedFav?.items?.length) favorites = savedFav.items;
      if (savedHist?.items?.length) history = savedHist.items;
    }
    const result = await generateRecommendations({ history, favorites, limit });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Cloud User Library Synchronization (Favorites, Playlists, History, Stats)
router.get('/sync', authRequiredMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;
    const [favorites, playlists, history, stats] = await Promise.all([
      findOne('favorites', 'userId', userId),
      findOne('playlists', 'userId', userId),
      findOne('history', 'userId', userId),
      findOne('listening_stats', 'userId', userId)
    ]);
    res.json({
      success: true,
      favorites: favorites?.items || [],
      playlists: playlists?.items || [],
      history: history?.items || [],
      stats: stats?.data || {}
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/sync', authRequiredMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;
    const { favorites, playlists, history, stats } = req.body || {};
    const tasks = [];
    if (Array.isArray(favorites)) {
      tasks.push(upsertItem('favorites', 'userId', { userId, items: favorites.slice(0, 300), updatedAt: new Date().toISOString() }));
    }
    if (Array.isArray(playlists)) {
      tasks.push(upsertItem('playlists', 'userId', { userId, items: playlists.slice(0, 100), updatedAt: new Date().toISOString() }));
    }
    if (Array.isArray(history)) {
      tasks.push(upsertItem('history', 'userId', { userId, items: history.slice(0, 150), updatedAt: new Date().toISOString() }));
    }
    if (stats && typeof stats === 'object') {
      tasks.push(upsertItem('listening_stats', 'userId', { userId, data: stats, updatedAt: new Date().toISOString() }));
    }
    await Promise.all(tasks);
    res.json({ success: true, syncedAt: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
