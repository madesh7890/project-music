/**
 * Language Detector & Isolation Utility (Phase 3 & 6)
 */

const MAJOR_LANGUAGES = ['tamil', 'malayalam', 'hindi', 'telugu', 'kannada', 'english', 'punjabi', 'marathi', 'bengali'];

function detectSongLanguage(song) {
  if (!song) return 'unknown';
  const metaLang = String(song.language || '').toLowerCase().trim();
  const title = String(song.title || '').toLowerCase();
  const album = String(song.album || '').toLowerCase();

  if (MAJOR_LANGUAGES.includes(metaLang)) return metaLang;
  for (const lang of MAJOR_LANGUAGES) {
    if (title.includes(`[${lang}]`) || title.includes(`(${lang})`) || album.includes(`[${lang}]`) || album.includes(`(${lang})`)) {
      return lang;
    }
  }
  return metaLang || 'unknown';
}

function matchesRequestedLanguage(song, targetLang = 'tamil') {
  if (!song || !targetLang || targetLang === 'all' || targetLang === 'retro') return true;
  const reqLang = String(targetLang).toLowerCase();
  const sLang = String(song.language || '').toLowerCase();
  const sTitle = String(song.title || '').toLowerCase();
  const sAlbum = String(song.album || '').toLowerCase();

  const otherLangs = MAJOR_LANGUAGES.filter(l => l !== reqLang);
  const hasOtherTag = otherLangs.some(l =>
    sTitle.includes(`[${l}]`) || sTitle.includes(`(${l})`) ||
    sAlbum.includes(`[${l}]`) || sAlbum.includes(`(${l})`) ||
    new RegExp(`\\b${l}\\b`, 'i').test(sTitle)
  );
  if (hasOtherTag && !sTitle.includes(reqLang) && !sAlbum.includes(reqLang)) {
    return false;
  }
  if (sLang && sLang !== reqLang && !sTitle.includes(reqLang) && !sAlbum.includes(reqLang)) {
    return false;
  }
  return true;
}

module.exports = {
  MAJOR_LANGUAGES,
  detectSongLanguage,
  matchesRequestedLanguage
};
