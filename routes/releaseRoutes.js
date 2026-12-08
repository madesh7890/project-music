/**
 * Automatic Releases & Cron API Router (Phases 4 & 5)
 */

const express = require('express');
const router = express.Router();
const {
  discoverLatestTamilMovies,
  discoverLatestTamilSongs,
  getStoredReleases
} = require('../services/releaseDetector');
const { executeReleaseSyncWithRetry, getJobLogs } = require('../jobs/releaseSyncJob');

router.get('/movies', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const movies = await discoverLatestTamilMovies({ force });
    res.json({
      success: true,
      total: movies.length,
      movies
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/songs', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const songs = await discoverLatestTamilSongs({ force });
    res.json({
      success: true,
      total: songs.length,
      songs
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/feed', async (req, res) => {
  try {
    const items = await getStoredReleases(req.query.type || null);
    res.json({ success: true, total: items.length, releases: items });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Vercel Cron / Manual Sync trigger endpoint
router.all('/sync', async (req, res) => {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}` && req.query.secret !== cronSecret) {
    return res.status(401).json({ success: false, error: 'Invalid cron authorization' });
  }
  const result = await executeReleaseSyncWithRetry(2);
  res.json({ success: result.status === 'success', result, logs: getJobLogs().slice(0, 5) });
});

module.exports = router;
