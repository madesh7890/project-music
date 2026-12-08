/**
 * YouTube Discovery Service (Phase 7)
 * Integrates YouTube Data API v3 when YOUTUBE_API_KEY is configured, prioritizing
 * official Tamil/Indian music label channels & embedded playback compatibility.
 */

const { getCacheAsync, setCacheAsync } = require('./cacheService');

const OFFICIAL_LABEL_HINTS = [
  'sony music south',
  'think music india',
  'sun tv',
  'zee music',
  't-series',
  'tseries',
  'saregama',
  'aditya music',
  'lahari music',
  'divo',
  'anand audio',
  'wunderbar',
  'muzic247',
  'vevo',
  'official'
];

function isYouTubeConfigured() {
  return Boolean(process.env.YOUTUBE_API_KEY && process.env.YOUTUBE_API_KEY.trim().length > 10);
}

function scoreYouTubeItem(item, query) {
  const title = (item.title || '').toLowerCase();
  const channel = (item.channelTitle || '').toLowerCase();
  let score = 0;

  if (OFFICIAL_LABEL_HINTS.some(lbl => channel.includes(lbl))) score += 100;
  if (title.includes('official') || title.includes('video song') || title.includes('lyric')) score += 40;
  if (title.includes('tamil')) score += 25;
  if (query && title.includes(query.toLowerCase())) score += 50;
  return score;
}

async function searchYouTubeVideos(query, { maxResults = 16, regionCode = 'IN' } = {}) {
  const cleanQ = String(query || '').trim();
  if (!cleanQ) {
    return { configured: isYouTubeConfigured(), results: [], query: cleanQ };
  }

  const cacheKey = `yt_search_${cleanQ.toLowerCase()}_${maxResults}`;
  const cached = await getCacheAsync(cacheKey);
  if (cached) return { ...cached, cached: true };

  if (!isYouTubeConfigured()) {
    return {
      configured: false,
      query: cleanQ,
      results: [],
      message: 'YouTube Data API key (YOUTUBE_API_KEY) is not configured yet. Add it in .env / Vercel to enable live official YouTube music video search.'
    };
  }

  const params = new URLSearchParams({
    part: 'snippet',
    q: `${cleanQ} official music video`,
    type: 'video',
    videoCategoryId: '10',
    videoEmbeddable: 'true',
    regionCode,
    maxResults: String(Math.min(25, Math.max(5, maxResults))),
    key: process.env.YOUTUBE_API_KEY.trim()
  });

  const url = `https://www.googleapis.com/youtube/v3/search?${params.toString()}`;
  const res = await fetch(url);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`YouTube API error ${res.status}: ${errText.slice(0, 140)}`);
  }

  const data = await res.json();
  const mapped = (data.items || [])
    .filter(it => it?.id?.videoId)
    .map(it => {
      const videoId = it.id.videoId;
      const snippet = it.snippet || {};
      const item = {
        videoId,
        title: snippet.title || '',
        description: snippet.description || '',
        channelTitle: snippet.channelTitle || '',
        publishedAt: snippet.publishedAt || '',
        thumbnail: snippet.thumbnails?.high?.url || snippet.thumbnails?.medium?.url || snippet.thumbnails?.default?.url || '',
        embedUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0`,
        watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
        isOfficialLabel: OFFICIAL_LABEL_HINTS.some(lbl => (snippet.channelTitle || '').toLowerCase().includes(lbl))
      };
      return { ...item, _score: scoreYouTubeItem(item, cleanQ) };
    })
    .sort((a, b) => b._score - a._score)
    .map(({ _score, ...rest }) => rest);

  const payload = {
    configured: true,
    query: cleanQ,
    total: mapped.length,
    results: mapped
  };

  // Cache for 6 hours to preserve YouTube API daily quota
  await setCacheAsync(cacheKey, payload, 6 * 60 * 60 * 1000);
  return payload;
}

module.exports = {
  isYouTubeConfigured,
  searchYouTubeVideos
};
