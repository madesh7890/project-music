const fs = require('fs');
const path = require('path');
const { normalizeTitle } = require('./search_engine');
const { searchSongsCatalog, deduplicateSongs } = require('./services/metadataService');

const CATEGORIES = [
  { id: 'brand_new_releases', title: '🎬 New Movie Releases & Fresh Tracks (2026)', subtitle: 'Latest soundtrack drops, single releases & cinematic anthems', query: 'Latest Tamil 2026', lang: 'tamil' },
  { id: 'tamil_trending', title: '🔥 Trending Tamil Hits', subtitle: 'Latest chartbusters and blockbuster anthems (2025 - 2026)', query: 'Tamil Hits 2025', lang: 'tamil' },
  { id: 'malayalam_melodies', title: "🌴 God's Own Melodies (Malayalam)", subtitle: 'Aavesham, Manjummel Boys, Premam & Soulful Beats', query: 'Latest Malayalam Hits', lang: 'malayalam' },
  { id: 'ilayaraja_gold', title: '🎼 The Maestro Ilaiyaraaja (80s & 90s)', subtitle: 'Evergreen vintage classics that shaped Tamil cinema', query: 'Ilaiyaraaja Evergreen 80s 90s Tamil', lang: 'tamil' },
  { id: 'spb_chithra', title: '💖 SPB & K.S. Chithra Melodies', subtitle: 'Immortal romantic duets from the golden era', query: 'SPB KS Chithra Tamil Hits', lang: 'tamil' },
  { id: 'anirudh_party', title: '⚡ Rockstar Anirudh Hits', subtitle: 'High-voltage beats, Leo, Jailer, Master, Vikram & more', query: 'Anirudh Ravichander Tamil Hits', lang: 'tamil' },
  { id: 'ar_rahman_magic', title: '💎 A.R. Rahman Evergreen Magic', subtitle: 'Roja, Bombay, Jeans, Alaipayuthey, PS-1 & PS-2', query: 'A.R. Rahman Tamil Hits', lang: 'tamil' },
  { id: 'malayalam_classics', title: '📻 Vintage Malayalam Classics', subtitle: 'K.J. Yesudas, M.G. Sreekumar, Johnson master classics', query: 'KJ Yesudas Malayalam Hits', lang: 'malayalam' },
  { id: 'hindi_blockbusters', title: '🎧 Bollywood Hits', subtitle: 'Arijit Singh, Shreya Ghoshal & trending Hindi songs', query: 'Latest Hindi Hits', lang: 'hindi' }
];

async function generateCache() {
  console.log('1. Deduplicating chartbusters_2026.json...');
  const cbPath = path.join(__dirname, 'chartbusters_2026.json');
  if (fs.existsSync(cbPath)) {
    const cb = JSON.parse(fs.readFileSync(cbPath, 'utf8'));
    const seenCb = new Set();
    cb.chartbusters2026 = (cb.chartbusters2026 || []).filter(s => {
      const k = normalizeTitle(s.title);
      if (!k || seenCb.has(k)) return false;
      seenCb.add(k);
      return true;
    });
    const seenOm = new Set();
    cb.omChapter1Songs = (cb.omChapter1Songs || []).filter(s => {
      const k = normalizeTitle(s.title);
      if (!k || seenOm.has(k)) return false;
      seenOm.add(k);
      return true;
    });
    fs.writeFileSync(cbPath, JSON.stringify(cb, null, 2));
    console.log(`   -> chartbusters2026: ${cb.chartbusters2026.length}, omChapter1Songs: ${cb.omChapter1Songs.length}`);
  }

  console.log('2. Fetching clean deduplicated shelves...');
  const seenAcross = new Set();
  const shelves = [];
  for (const cat of CATEGORIES) {
    const raw = await searchSongsCatalog(cat.query, { count: 25, language: cat.lang });
    const unique = deduplicateSongs(raw, seenAcross).slice(0, 12);
    if (unique.length > 0) {
      shelves.push({ id: cat.id, title: cat.title, subtitle: cat.subtitle, songs: unique });
      console.log(`   -> ${cat.id}: ${unique.length} unique tracks`);
    }
  }

  if (shelves.length > 0) {
    const outPath = path.join(__dirname, 'shelves_cache.json');
    fs.writeFileSync(outPath, JSON.stringify(shelves, null, 2));
    console.log('✅ Rebuilt clean shelves_cache.json with zero duplicates!');
  }
}

generateCache().catch(err => {
  console.error('Cache build failed:', err);
  process.exit(1);
});
