/**
 * Core Data Models & Normalizers (Phase 1 & 17)
 * Compatible with both MongoDB Atlas documents and local JSON/in-memory stores.
 */

const { classifySongGenres } = require('../services/genreClassifier');

function parseVerifiedYear(rawYear, rawDate) {
  const dateStr = String(rawDate || '').trim();
  const dateMatch = dateStr.match(/\b(19[5-9]\d|20[0-2]\d)\b/);
  if (dateMatch) {
    return { year: parseInt(dateMatch[1], 10), verified: true };
  }
  const yrNum = parseInt(rawYear, 10);
  if (yrNum >= 1950 && yrNum <= 2030) {
    return { year: yrNum, verified: true };
  }
  return { year: null, verified: false };
}

function normalizeSongModel(song, overrides = {}) {
  if (!song || !song.id) return null;
  const { year, verified } = parseVerifiedYear(song.year, song.releaseDate || song.release_date);
  const genres = Array.isArray(song.genres) && song.genres.length > 0
    ? song.genres
    : classifySongGenres(song);

  return {
    id: String(song.id),
    title: String(song.title || '').trim(),
    album: String(song.album || '').trim(),
    albumId: String(song.albumId || ''),
    movieId: String(song.movieId || song.albumId || ''),
    artist: String(song.artist || '').trim(),
    singers: String(song.singers || song.artist || '').trim(),
    music: String(song.music || '').trim(),
    language: String(song.language || 'tamil').toLowerCase(),
    year,
    yearVerified: verified,
    releaseDate: song.releaseDate || (year ? `${year}` : null),
    genres,
    subgenres: Array.isArray(song.subgenres) ? song.subgenres : genres.slice(1),
    duration: parseInt(song.duration, 10) || 240,
    image: song.image || '',
    imageLow: song.imageLow || song.image || '',
    hasLyrics: Boolean(song.hasLyrics),
    streams: song.streams || {},
    playUrl: song.playUrl || '',
    provider: song.provider || 'jiosaavn',
    verifiedSource: Boolean(song.verifiedSource !== false),
    updatedAt: song.updatedAt || new Date().toISOString(),
    ...overrides
  };
}

function normalizeMovieModel(movie = {}) {
  const { year, verified } = parseVerifiedYear(movie.year, movie.releaseDate);
  const songs = Array.isArray(movie.songs) ? movie.songs.map(s => normalizeSongModel(s)).filter(Boolean) : [];
  const hasSoundtrack = Boolean(movie.soundtrackReleased || songs.length > 0);
  return {
    id: String(movie.id || movie.albumId || movie.title || '').trim(),
    title: String(movie.title || movie.name || '').trim(),
    language: String(movie.language || 'tamil').toLowerCase(),
    year,
    yearVerified: verified,
    releaseDate: movie.releaseDate || (year ? `${year}` : null),
    musicDirector: String(movie.musicDirector || movie.music || '').trim(),
    poster: movie.poster || movie.image || '',
    albumId: String(movie.albumId || movie.id || ''),
    movieReleased: Boolean(movie.movieReleased !== false),
    soundtrackReleased: hasSoundtrack,
    songsAvailable: songs.length > 0,
    songCount: songs.length || parseInt(movie.songCount || 0, 10),
    songs,
    releaseStatus: songs.length > 0
      ? 'songs_available'
      : hasSoundtrack
        ? 'soundtrack_released'
        : 'movie_announced',
    updatedAt: movie.updatedAt || new Date().toISOString()
  };
}

function normalizeAlbumModel(album = {}) {
  const { year, verified } = parseVerifiedYear(album.year, album.releaseDate);
  return {
    id: String(album.id || album.albumId || '').trim(),
    title: String(album.title || '').trim(),
    language: String(album.language || 'tamil').toLowerCase(),
    year,
    yearVerified: verified,
    artist: String(album.artist || '').trim(),
    image: album.image || '',
    songCount: parseInt(album.songCount || 0, 10)
  };
}

function normalizeArtistModel(artist = {}) {
  return {
    id: String(artist.id || artist.name || '').toLowerCase().replace(/\s+/g, '_'),
    name: String(artist.name || '').trim(),
    role: artist.role || 'Composer / Singer',
    language: String(artist.language || 'tamil').toLowerCase(),
    image: artist.image || '',
    query: artist.query || `${artist.name || ''} tamil hits`.trim()
  };
}

function normalizeReleaseModel(release = {}) {
  return {
    id: String(release.id || `${release.type || 'song'}_${Date.now()}`),
    type: release.type === 'movie' ? 'movie' : 'song',
    title: String(release.title || '').trim(),
    language: String(release.language || 'tamil').toLowerCase(),
    releaseDate: release.releaseDate || new Date().toISOString().slice(0, 10),
    releaseStatus: release.releaseStatus || 'songs_available',
    artwork: release.artwork || release.image || '',
    source: release.source || 'verified_catalog',
    detectedAt: release.detectedAt || new Date().toISOString(),
    item: release.item || null
  };
}

module.exports = {
  parseVerifiedYear,
  normalizeSongModel,
  normalizeMovieModel,
  normalizeAlbumModel,
  normalizeArtistModel,
  normalizeReleaseModel
};
