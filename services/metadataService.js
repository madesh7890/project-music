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

function requestSaavn(queryParamStr, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const fullUrl = `https://www.jiosaavn.com/api.php?${queryParamStr}`;
    const req = https.get(fullUrl, {
      family: 4,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: 'https://www.jiosaavn.com/',
        Cookie: 'L=tamil,malayalam,telugu,hindi,english;'
      },
      timeout: timeoutMs
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          const trimmed = data.trim();
          if (!trimmed) return resolve({});
          const jsonStr = trimmed.startsWith('{') ? trimmed : trimmed.replace(/^[^{]*/, '').replace(/[^}]*$/, '');
          resolve(JSON.parse(jsonStr));
        } catch (e) {
          resolve({});
        }
      });
    });

    req.on('error', () => resolve({}));
    req.on('timeout', () => {
      req.destroy();
      resolve({});
    });
  });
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

function normalizeSongTitle(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .toLowerCase()
    .replace(/\s*\([^)]*\)/gi, ' ')
    .replace(/\s*\[[^\]]*\]/gi, ' ')
    .replace(/\s*-\s*from\s+[^-\n]*/gi, ' ')
    .replace(/\s*-\s*trending\s+version/gi, ' ')
    .replace(/\s*-\s*female/gi, ' ')
    .replace(/\s*\(remix\)/gi, ' ')
    .replace(/[^a-z0-9]/gi, '')
    .trim();
}

function deduplicateSongs(songs) {
  if (!Array.isArray(songs)) return [];
  const seenIds = new Set();
  const seenTitles = new Set();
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
  fetchSongsFromArtist
};
