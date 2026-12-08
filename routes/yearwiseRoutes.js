/**
 * Year-wise Tamil Songs Catalogue API Router (Phase 5 / Section 6)
 * Categories: 2026..2020, 2010-2019, 2000-2009, 1990-1999, 1980-1989, 1970-1979 & Unverified
 * Subcategories: All, New Movie Songs, Independent Songs, Kuthu Songs, Melody Songs, Love Songs, Folk Songs, Devotional Songs
 */

const express = require('express');
const router = express.Router();
const { searchSongsCatalog, deduplicateSongs } = require('../services/metadataService');
const { getCacheAsync, setCacheAsync } = require('../services/cacheService');
const { normalizeGenreName } = require('../services/genreClassifier');

const YEAR_BUCKETS = [
  { id: '2026', label: '2026', start: 2026, end: 2026, query: 'Tamil Songs 2026' },
  { id: '2025', label: '2025', start: 2025, end: 2025, query: 'Tamil Hits 2025' },
  { id: '2024', label: '2024', start: 2024, end: 2024, query: 'Tamil Hits 2024' },
  { id: '2023', label: '2023', start: 2023, end: 2023, query: 'Tamil Hits 2023' },
  { id: '2022', label: '2022', start: 2022, end: 2022, query: 'Tamil Hits 2022' },
  { id: '2021', label: '2021', start: 2021, end: 2021, query: 'Tamil Hits 2021' },
  { id: '2020', label: '2020', start: 2020, end: 2020, query: 'Tamil Hits 2020' },
  { id: '2010-2019', label: '2010–2019', start: 2010, end: 2019, query: 'Tamil Hits 2010s' },
  { id: '2000-2009', label: '2000–2009', start: 2000, end: 2009, query: '2000s Tamil Hits Harris Yuvan' },
  { id: '1990-1999', label: '1990–1999', start: 1990, end: 1999, query: '90s Tamil Hits AR Rahman Deva' },
  { id: '1980-1989', label: '1980–1989', start: 1980, end: 1989, query: '80s Tamil Hits Ilaiyaraaja' },
  { id: '1970-1979', label: '1970–1979', start: 1970, end: 1979, query: '70s Tamil Evergreen MSV TMS' },
  { id: 'unverified', label: 'Unverified Date', start: null, end: null, query: 'Tamil Classical Rare Songs' }
];

const SUBCATEGORIES = [
  'All',
  'New Movie Songs',
  'Independent Songs',
  'Kuthu Songs',
  'Melody Songs',
  'Love Songs',
  'Folk Songs',
  'Devotional Songs'
];

function filterBySubcategory(songs, sub = 'All') {
  if (!sub || sub === 'All') return songs;
  const mapSubToGenre = {
    'Kuthu Songs': 'Tamil Kuthu',
    'Melody Songs': 'Melody',
    'Love Songs': 'Love',
    'Folk Songs': 'Folk',
    'Devotional Songs': 'Devotional'
  };
  if (sub === 'Independent Songs') {
    return songs.filter(s =>
      /indie|independent|single|album|think indie/i.test(`${s.title} ${s.album}`) ||
      !s.album ||
      s.album === s.title
    );
  }
  if (sub === 'New Movie Songs') {
    return songs.filter(s => s.album && s.album !== s.title && !/indie/i.test(s.album));
  }
  const targetGenre = normalizeGenreName(mapSubToGenre[sub] || sub);
  return songs.filter(s => {
    const genres = s.genres || [];
    if (targetGenre === 'Love') return genres.includes('Love') || genres.includes('Romantic');
    return genres.includes(targetGenre);
  });
}

router.get('/', (req, res) => {
  res.json({
    success: true,
    years: YEAR_BUCKETS.map(({ id, label, start, end }) => ({ id, label, start, end })),
    subcategories: SUBCATEGORIES
  });
});

router.get('/:yearId', async (req, res) => {
  try {
    const { yearId } = req.params;
    const { subcategory = 'All', page = 1, limit = 16 } = req.query;
    const bucket = YEAR_BUCKETS.find(b => b.id === yearId);
    if (!bucket) {
      return res.status(404).json({ success: false, error: 'Year category not found' });
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(40, Math.max(6, parseInt(limit, 10) || 16));
    const cacheKey = `yearwise_${bucket.id}_${subcategory}_${pageNum}`;
    const cached = await getCacheAsync(cacheKey);
    if (cached) return res.json({ success: true, ...cached, cached: true });

    const subSuffix = subcategory !== 'All' ? ` ${subcategory}` : '';
    const queries = [
      `${bucket.query}${subSuffix}`,
      bucket.start === bucket.end && bucket.start
        ? `Tamil Movie Songs ${bucket.start}${subSuffix}`
        : `${bucket.label} Tamil Melodies`
    ];

    const rawBatches = await Promise.all(
      queries.map(q => searchSongsCatalog(q, { count: 22, page: pageNum, language: 'tamil' }))
    );

    const merged = deduplicateSongs(rawBatches.flat());
    const verifiedSongs = [];
    const unverifiedSongs = [];

    for (const s of merged) {
      if (!s.yearVerified || !s.year) {
        unverifiedSongs.push({ ...s, yearBucketStatus: 'unverified' });
      } else if (bucket.start !== null && s.year >= bucket.start && s.year <= bucket.end) {
        verifiedSongs.push(s);
      }
    }

    let pool = bucket.id === 'unverified' ? unverifiedSongs : verifiedSongs;
    pool = filterBySubcategory(pool, subcategory);

    // If subcategory filtering is strict and narrow, preserve matches and report accurate count
    const paged = pool.slice(0, limitNum);

    const payload = {
      yearId: bucket.id,
      label: bucket.label,
      subcategory,
      page: pageNum,
      total: pool.length,
      unverifiedSkippedCount: bucket.id === 'unverified' ? 0 : unverifiedSongs.length,
      songs: paged
    };

    await setCacheAsync(cacheKey, payload, 45 * 60 * 1000);
    res.json({ success: true, ...payload });
  } catch (err) {
    console.error('Yearwise route error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
