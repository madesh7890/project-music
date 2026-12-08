/**
 * YouTube Video Discovery API Router (Phase 7)
 */

const express = require('express');
const router = express.Router();
const { searchYouTubeVideos, isYouTubeConfigured } = require('../services/youtubeService');

router.get('/status', (req, res) => {
  res.json({ success: true, configured: isYouTubeConfigured() });
});

router.get('/search', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    const maxResults = parseInt(req.query.limit || '16', 10);
    const data = await searchYouTubeVideos(q, { maxResults });
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(502).json({ success: false, error: err.message });
  }
});

module.exports = router;
