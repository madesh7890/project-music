/**
 * PROJECT MUSIC V2.0 — Comprehensive Unit & API Integration Test Suite (Phase 13 / Section 21)
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const {
  parseSearchIntent,
  computeSongRelevanceScore,
  deduplicateAndGroup
} = require('../search_engine');
const { classifySongGenres, setAdminGenreOverride } = require('../services/genreClassifier');
const { normalizeSongModel, normalizeMovieModel, parseVerifiedYear } = require('../models/schemas');
const {
  hashPasswordSecure,
  verifyPassword,
  signToken,
  verifyToken,
  validateExternalMediaUrl
} = require('../services/securityService');
const { analyzeUserTaste } = require('../services/recommendationEngine');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`✅ PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`❌ FAIL: ${name}\n  -> ${err.message}`);
  }
}

async function runTests() {
  console.log('====================================================');
  console.log('   PROJECT MUSIC V2.0 — AUTOMATED TEST SUITE');
  console.log('====================================================\n');

  await test('Search Engine: detects Tamil Kuthu intent & rejects Telugu/non-Kuthu', () => {
    const intent = parseSearchIntent('Tamil Kuthu Songs', 'tamil');
    assert.strictEqual(intent.lang, 'tamil');
    assert.strictEqual(intent.genre, 'Tamil Kuthu');
    assert.strictEqual(intent.explicitGenreRequested, true);

    const candidates = [
      { id: '1', title: 'Naa Ready (From "Leo")', album: 'Leo', language: 'tamil', year: '2023', playUrl: 'https://x/1.mp4' },
      { id: '2', title: 'Naa Ready (Telugu)', album: 'Leo [Telugu]', language: 'telugu', year: '2023', playUrl: 'https://x/2.mp4' },
      { id: '3', title: 'Kanda Sashti Kavasam Devotional', album: 'Bhakti', language: 'tamil', year: '2018', playUrl: 'https://x/3.mp4' }
    ];
    const grouped = deduplicateAndGroup(candidates, intent);
    assert.strictEqual(grouped.songs.length, 1);
    assert.strictEqual(grouped.songs[0].id, '1');
  });

  await test('Search Engine: detects Tamil Melody intent', () => {
    const intent = parseSearchIntent('Tamil Melody', 'tamil');
    assert.strictEqual(intent.lang, 'tamil');
    assert.strictEqual(intent.genre, 'Melody');
  });

  await test('Search Engine: detects Year 2026 & deduplicates duplicate titles', () => {
    const intent = parseSearchIntent('Tamil Songs 2026', 'tamil');
    assert.strictEqual(intent.year, '2026');
    const candidates = [
      { id: '10', title: 'Veezha Veera (From "O.M")', album: 'O.M', language: 'tamil', year: '2026', playUrl: 'https://x/10.mp4' },
      { id: '11', title: 'Veezha Veera (From "Think Indie")', album: 'Single', language: 'tamil', year: '2026', playUrl: 'https://x/11.mp4' }
    ];
    const grouped = deduplicateAndGroup(candidates, intent);
    assert.strictEqual(grouped.songs.length, 1);
  });

  await test('Deduplication & Cache Integrity: zero duplicate songs in shelves_cache, chartbusters & variants', () => {
    const { normalizeTitle } = require('../search_engine');
    const shelves = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'shelves_cache.json'), 'utf8'));
    const seenAcross = new Set();
    for (const sh of shelves) {
      for (const s of (sh.songs || [])) {
        const k = normalizeTitle(s.title);
        assert(!seenAcross.has(k), `Duplicate song "${s.title}" found in shelf "${sh.id}"`);
        seenAcross.add(k);
      }
    }
    const cb = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'chartbusters_2026.json'), 'utf8'));
    const seenCb = new Set();
    for (const s of cb.chartbusters2026) {
      const k = normalizeTitle(s.title);
      assert(!seenCb.has(k), `Duplicate chartbuster "${s.title}"`);
      seenCb.add(k);
    }

    const intent = parseSearchIntent('tamil songs 2026', 'tamil');
    const grouped = deduplicateAndGroup([
      { id: '1', title: 'Ala Bolelo (From "Jailer 2")', language: 'tamil', year: '2026', playUrl: 'https://a' },
      { id: '2', title: 'Ala Bolelo', language: 'tamil', year: '2026', playUrl: 'https://b' },
      { id: '3', title: 'Vaaroon', language: 'tamil', year: '2026', playUrl: 'https://c' },
      { id: '4', title: 'Vaaroon Trending Version', language: 'tamil', year: '2026', playUrl: 'https://d' },
      { id: '5', title: 'Radhimaa (From "Think Indie")', album: 'Radhimaa', language: 'tamil', year: '2026', playUrl: 'https://e' },
      { id: '6', title: 'Radhimaa (From "Think Indie")', album: 'iSaiAbhyankkar', language: 'tamil', year: '2026', playUrl: 'https://f' }
    ], intent);
    assert.strictEqual(grouped.songs.length, 3);
  });

  await test('Genre Classifier: classifies Kuthu, Sad, Devotional & supports Admin Override', () => {
    const g1 = classifySongGenres({ id: 'g1', title: 'Hukum Mass Kuthu', artist: 'Anirudh' });
    assert(g1.includes('Tamil Kuthu'));

    const g2 = classifySongGenres({ id: 'g2', title: 'Po Nee Po Sad Breakup Song', artist: 'Dhanush' });
    assert(g2.includes('Sad'));

    const overridden = setAdminGenreOverride('g_custom', ['Folk', 'Gaana']);
    assert.deepStrictEqual(overridden, ['Folk', 'Gaana']);
    assert.deepStrictEqual(classifySongGenres({ id: 'g_custom', title: 'Random' }), ['Folk', 'Gaana']);
  });

  await test('Year Verification & Movie Status Models: unknown date is marked unverified', () => {
    const yrUnknown = parseVerifiedYear('', '');
    assert.strictEqual(yrUnknown.verified, false);
    assert.strictEqual(yrUnknown.year, null);

    const song = normalizeSongModel({ id: 's1', title: 'Test', year: '', playUrl: 'https://a' });
    assert.strictEqual(song.yearVerified, false);

    const unreleasedMovie = normalizeMovieModel({ id: 'm1', title: 'Upcoming Film', year: '2026', songs: [] });
    assert.strictEqual(unreleasedMovie.songsAvailable, false);
    assert.strictEqual(unreleasedMovie.releaseStatus, 'movie_announced');
  });

  await test('Security Service: scrypt hashing, JWT tokens & SSRF protection', async () => {
    const hash = hashPasswordSecure('StrongPass123!');
    assert(hash.startsWith('scrypt:'));
    assert.strictEqual(verifyPassword('StrongPass123!', hash), true);
    assert.strictEqual(verifyPassword('WrongPass', hash), false);

    const token = signToken({ id: 'u_1', email: 'test@example.com' }, 3600);
    const decoded = verifyToken(token);
    assert.strictEqual(decoded.id, 'u_1');
    assert.strictEqual(verifyToken(token + 'tamper'), null);

    const ssrfLocal = await validateExternalMediaUrl('http://127.0.0.1:3000/secret');
    assert.strictEqual(ssrfLocal.ok, false);
    const ssrfMeta = await validateExternalMediaUrl('http://169.254.169.254/latest/meta-data/');
    assert.strictEqual(ssrfMeta.ok, false);
    const ssrfValid = await validateExternalMediaUrl('https://aac.saavncdn.com/test.mp4');
    assert.strictEqual(ssrfValid.ok, true);
  });

  await test('Recommendation Engine: analyzes user taste accurately', () => {
    const taste = analyzeUserTaste([
      { id: '1', title: 'Hukum Kuthu', music: 'Anirudh', year: 2023 },
      { id: '2', title: 'Naa Ready Kuthu', music: 'Anirudh', year: 2023 },
      { id: '3', title: 'Sundari Melody', music: 'Ilaiyaraaja', year: 1991 }
    ]);
    assert.strictEqual(taste.topGenres[0], 'Tamil Kuthu');
    assert.strictEqual(taste.topArtists[0], 'Anirudh');
  });

  // Live Express API integration tests (ephemeral port, no external network calls needed for core endpoints)
  const usersFile = path.join(__dirname, '..', 'users.json');
  const usersBackup = fs.existsSync(usersFile) ? fs.readFileSync(usersFile, 'utf8') : null;
  const app = require('../server');
  const srv = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${srv.address().port}`;

  try {
    await test('API Integration: /api/health, /api/genres, /api/yearwise, /api/youtube/status', async () => {
      const h = await fetch(`${baseUrl}/api/health`).then(r => r.json());
      assert.strictEqual(h.success, true);
      assert.strictEqual(h.version, '2.0.0');

      const g = await fetch(`${baseUrl}/api/genres`).then(r => r.json());
      assert.strictEqual(g.success, true);
      assert(g.genres.includes('Tamil Kuthu'));

      const y = await fetch(`${baseUrl}/api/yearwise`).then(r => r.json());
      assert.strictEqual(y.success, true);
      assert(y.years.some(b => b.id === '2026'));
      assert(y.years.some(b => b.id === '1970-1979'));

      const yt = await fetch(`${baseUrl}/api/youtube/status`).then(r => r.json());
      assert.strictEqual(yt.success, true);
    });

    await test('API Integration: Register -> Login -> Cloud Library Sync with JWT', async () => {
      const email = `v2test_${Date.now()}@example.com`;
      const reg = await fetch(`${baseUrl}/api/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, username: `user_${Date.now()}`, password: 'password123' })
      }).then(r => r.json());
      assert.strictEqual(reg.success, true);
      assert(reg.token);

      const syncSave = await fetch(`${baseUrl}/api/v2/user/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${reg.token}`
        },
        body: JSON.stringify({ favorites: [{ id: 'fav1', title: 'Test Song' }] })
      }).then(r => r.json());
      assert.strictEqual(syncSave.success, true);

      const syncLoad = await fetch(`${baseUrl}/api/v2/user/sync`, {
        headers: { Authorization: `Bearer ${reg.token}` }
      }).then(r => r.json());
      assert.strictEqual(syncLoad.success, true);
      assert.strictEqual(syncLoad.favorites[0].id, 'fav1');
    });

    await test('API Integration: Friends Jam create -> join -> poll sync', async () => {
      const created = await fetch(`${baseUrl}/api/jam/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostName: 'Madesh', currentTime: 12, isPlaying: true })
      }).then(r => r.json());
      assert.strictEqual(created.success, true);
      assert(created.roomId.startsWith('JAM-'));

      const joined = await fetch(`${baseUrl}/api/jam/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: created.roomId, userName: 'Nanban' })
      }).then(r => r.json());
      assert.strictEqual(joined.success, true);

      const polled = await fetch(`${baseUrl}/api/jam/poll/${created.roomId}`).then(r => r.json());
      assert.strictEqual(polled.success, true);
      assert.strictEqual(polled.room.listenersCount, 2);
    });

    await test('API Integration: /api/proxy-audio SSRF protection blocks localhost', async () => {
      const res = await fetch(`${baseUrl}/api/proxy-audio?url=${encodeURIComponent('http://127.0.0.1:3000/api/health')}`);
      assert.strictEqual(res.status, 403);
    });

    await test('API Integration: /api/radio/fallback/:id returns curated multi-song radio queue & proxy-fm SSRF blocks private IP', async () => {
      const fb = await fetch(`${baseUrl}/api/radio/fallback/shakthi_fm`).then(r => r.json());
      assert.strictEqual(fb.success, true);
      assert(Array.isArray(fb.results) && fb.results.length >= 10, 'Expected >=10 station fallback tracks');

      const blocked = await fetch(`${baseUrl}/api/proxy-fm?url=${encodeURIComponent('http://127.0.0.1:8086/stream')}`);
      assert.strictEqual(blocked.status, 403);
    });
  } finally {
    srv.close();
    if (usersBackup !== null) fs.writeFileSync(usersFile, usersBackup);
  }

  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(err => {
  console.error('Test runner fatal error:', err);
  process.exit(1);
});
