/**
 * Metadata & Catalogue Provider Service (Phase 1, 4, 5)
 * Shared verified metadata fetcher, DES media URL decryptor, deduplicator & item normalizer.
 */

const https = require('https');
const CryptoJS = require('crypto-js');
const { normalizeSongModel } = require('../models/schemas');
const { matchesRequestedLanguage } = require('./languageDetector');

const SAAVN_DES_KEY = CryptoJS.enc.Utf8.parse('38346591');

function decryptMediaUrl(encUrl) {
  if (!encUrl) return null;
  try {
    const decrypted = CryptoJS.DES.decrypt(
      { ciphertext: CryptoJS.enc.Base64.parse(encUrl) },
      SAAVN_DES_KEY,
      { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 }
    );
    const rawUrl = decrypted.toString(CryptoJS.enc.Utf8);
    if (!rawUrl || !rawUrl.startsWith('http')) return null;

    const base = rawUrl.replace(/_[0-9]+\.(mp4|mp3|m4a)$/, '');
    const ext = rawUrl.endsWith('.mp3') ? '.mp3' : '.mp4';
    const stream320 = `${base}_320${ext}`;
    const stream160 = `${base}_160${ext}`;
    const stream96 = `${base}_96${ext}`;
    return {
      stream_320: stream320,
      stream_160: stream160,
      stream_96: stream96,
      mp4_320: stream320,
      mp4_160: stream160,
      mp4_96: stream96,
      mp3_stream: `/api/proxy-audio?format=mp3&url=${encodeURIComponent(stream320)}`,
      default_stream: rawUrl.includes('_96') ? stream320 : rawUrl
    };
  } catch (err) {
    return null;
  }
}

function decodeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

function getHDImage(imgUrl) {
  if (!imgUrl) return 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&h=500&fit=crop';
  return String(imgUrl)
    .replace('50x50', '500x500')
    .replace('150x150', '500x500')
    .replace('http://', 'https://');
}

async function requestSaavn(queryParamStr, timeoutMs = 8000) {
  const fullUrl = `https://www.jiosaavn.com/api.php?${queryParamStr}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(fullUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: 'https://www.jiosaavn.com/',
        Cookie: 'L=tamil,malayalam,telugu,hindi,english;'
      },
      signal: ctrl.signal
    });
    const data = await res.text();
    const trimmed = data.trim();
    if (!trimmed) return {};
    const jsonStr = trimmed.startsWith('{') ? trimmed : trimmed.replace(/^[^{]*/, '').replace(/[^}]*$/, '');
    return JSON.parse(jsonStr);
  } catch (e) {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

function formatSongItem(raw) {
  if (!raw) return null;
  const id = raw.id || raw.songid;
  const songName = decodeHtml(raw.song || raw.title || raw.name);
  const albumName = decodeHtml(raw.album || raw.more_info?.album || '');
  const artistMapPrimary = Array.isArray(raw.more_info?.artistMap?.primary_artists)
    ? raw.more_info.artistMap.primary_artists.map(a => a.name).filter(Boolean).join(', ')
    : '';
  const artistMapMusic = Array.isArray(raw.more_info?.artistMap?.music)
    ? raw.more_info.artistMap.music.map(a => a.name).filter(Boolean).join(', ')
    : '';
  const primaryArtists = decodeHtml(
    raw.primary_artists || artistMapPrimary || raw.singers || raw.more_info?.singers || raw.music || artistMapMusic || ''
  );
  const musicDirector = decodeHtml(raw.music || raw.more_info?.music || artistMapMusic || '');
  const year = raw.year || raw.more_info?.year || '';
  const releaseDate = raw.release_date || raw.more_info?.release_date || '';
  const language = (raw.language || raw.more_info?.language || 'tamil').toLowerCase();
  const duration = parseInt(raw.duration || raw.more_info?.duration || '240', 10);

  const encMedia = raw.encrypted_media_url || raw.more_info?.encrypted_media_url;
  const mediaStreams = decryptMediaUrl(encMedia);

  const rawImage = raw.image || raw.more_info?.image;
  const imageHD = getHDImage(rawImage);
  const imageLow = rawImage ? String(rawImage).replace('50x50', '150x150').replace('http://', 'https://') : imageHD;
  const albumId = raw.albumid || raw.more_info?.album_id || '';

  return normalizeSongModel({
    id,
    title: songName,
    album: albumName,
    albumId,
    artist: primaryArtists,
    music: musicDirector,
    year,
    releaseDate,
    language,
    duration,
    image: imageHD,
    imageLow,
    hasLyrics: raw.has_lyrics === 'true' || raw.more_info?.has_lyrics === 'true',
    streams: mediaStreams,
    playUrl: mediaStreams?.stream_320 || mediaStreams?.stream_160 || mediaStreams?.default_stream || raw.media_preview_url || ''
  });
}

const { normalizeTitle: normalizeSongTitle } = require('../search_engine');
const { getCacheAsync, setCacheAsync } = require('./cacheService');

function deduplicateSongs(songs, seenTitlesExternal = null) {
  if (!Array.isArray(songs)) return [];
  const seenIds = new Set();
  const seenTitles = seenTitlesExternal || new Set();
  const unique = [];

  for (const s of songs) {
    if (!s || !s.id || !s.playUrl) continue;
    if (seenIds.has(s.id)) continue;
    const norm = normalizeSongTitle(s.title);
    if (norm && seenTitles.has(norm)) continue;
    seenIds.add(s.id);
    if (norm) seenTitles.add(norm);
    unique.push(s);
  }
  return unique;
}

async function searchSongsCatalog(query, { count = 15, page = 1, language = null } = {}) {
  const param = `__call=search.getResults&_format=json&_marker=0&cc=in&p=${page}&n=${count}&q=${encodeURIComponent(query)}`;
  const data = await requestSaavn(param);
  const formatted = (data?.results || []).map(formatSongItem).filter(s => s && s.playUrl);
  const filtered = language ? formatted.filter(s => matchesRequestedLanguage(s, language)) : formatted;
  return deduplicateSongs(filtered);
}

async function searchAlbumsCatalog(query, { count = 12, page = 1 } = {}) {
  const param = `__call=search.getAlbumResults&_format=json&cc=in&p=${page}&n=${count}&q=${encodeURIComponent(query)}`;
  const data = await requestSaavn(param);
  return Array.isArray(data?.results) ? data.results : [];
}

async function fetchSongsFromAlbum(albId, albInfo = null, timeoutMs = 8000) {
  if (!albId) return [];
  try {
    const details = await requestSaavn(`__call=content.getAlbumDetails&_format=json&cc=in&albumid=${albId}`, timeoutMs);
    const songList = details?.songs || details?.list;
    if (Array.isArray(songList)) {
      const results = [];
      songList.forEach(rawSong => {
        if (!rawSong.image && albInfo?.image) rawSong.image = albInfo.image;
        if (!rawSong.album && (details.title || albInfo?.title)) rawSong.album = details.title || albInfo.title;
        const fmt = formatSongItem(rawSong);
        if (fmt && fmt.playUrl) results.push(fmt);
      });
      return results;
    }
  } catch (e) {}
  return [];
}

async function fetchSongsFromPlaylist(listId, timeoutMs = 8000) {
  if (!listId) return [];
  try {
    const data = await requestSaavn(`__call=playlist.getDetails&_format=json&cc=in&listid=${listId}`, timeoutMs);
    if (Array.isArray(data?.songs)) {
      return data.songs.map(formatSongItem).filter(s => s && s.playUrl);
    }
  } catch (e) {}
  return [];
}

async function fetchSongsFromArtist(artistId, count = 25, timeoutMs = 8000) {
  if (!artistId) return [];
  try {
    const data = await requestSaavn(`__call=artist.getArtistPageDetails&_format=json&cc=in&artistId=${artistId}&n_song=${count}`, timeoutMs);
    const songs = data?.topSongs?.songs || (Array.isArray(data?.topSongs) ? data.topSongs : []);
    return songs.map(formatSongItem).filter(s => s && s.playUrl);
  } catch (e) {}
  return [];
}

// Curated High-Energy Tamil Kuthu Playlists across all movie eras
const TAMIL_KUTHU_PLAYLIST_IDS = ['109815423', '853594948', '809058495'];

async function fetchCuratedKuthuTracks({ language = 'tamil', limit = 40 } = {}) {
  const cacheKey = `curated_kuthu_${language}_${limit}`;
  const cached = await getCacheAsync(cacheKey);
  if (cached && cached.length > 0) return cached;

  const playlistBatches = await Promise.all(
    TAMIL_KUTHU_PLAYLIST_IDS.map(pid => fetchSongsFromPlaylist(pid, 9000))
  );

  const interleaved = [];
  const pLists = playlistBatches.filter(l => Array.isArray(l) && l.length > 0);
  const maxLen = Math.max(0, ...pLists.map(l => l.length));
  for (let i = 0; i < maxLen; i++) {
    for (const list of pLists) {
      if (list[i]) interleaved.push(list[i]);
    }
  }

  let extra = [];
  if (interleaved.length < 15) {
    const searchBatches = await Promise.all([
      searchSongsCatalog(`${language} kuthu hits`, { count: 16, language }),
      searchSongsCatalog('anirudh mass kuthu tamil', { count: 14, language })
    ]);
    extra = searchBatches.flat();
  }

  const combined = [...interleaved, ...extra]
    .filter(s => s && s.playUrl && matchesRequestedLanguage(s, language))
    .map(s => ({
      ...s,
      _trustedGenre: 'Tamil Kuthu',
      genres: Array.from(new Set(['Tamil Kuthu', 'Dance', ...(s.genres || [])]))
    }));

  const final = deduplicateSongs(combined).slice(0, limit);
  if (final.length > 0) {
    await setCacheAsync(cacheKey, final, 30 * 60 * 1000);
  }
  return final;
}

module.exports = {
  decryptMediaUrl,
  decodeHtml,
  getHDImage,
  requestSaavn,
  formatSongItem,
  normalizeSongTitle,
  deduplicateSongs,
  searchSongsCatalog,
  searchAlbumsCatalog,
  fetchSongsFromAlbum,
  fetchSongsFromPlaylist,
  fetchSongsFromArtist,
  fetchCuratedKuthuTracks,
  TAMIL_KUTHU_PLAYLIST_IDS
};
