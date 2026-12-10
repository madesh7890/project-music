/**
 * Genre Classification System (Phase 6)
 * Assigns canonical Tamil/Indian genres & subgenres from metadata, composer, album & lyrics hints,
 * and supports verified admin overrides.
 */

const CANONICAL_GENRES = [
  'Tamil Kuthu',
  'Gaana',
  'Folk',
  'Melody',
  'Romantic',
  'Love',
  'Sad',
  'Dance',
  'Hip-Hop',
  'Rap',
  'Devotional',
  'Instrumental'
];

const GENRE_RULES = [
  {
    genre: 'Tamil Kuthu',
    keywords: /\b(kuthu|kuththu|mass|dappankuthu|thara\s*local|local\s*boys|party|vera\s*level|naa\s*ready|vaathi|aaluma|doluma|rowdy\s*baby|manasilaayo|hukum|kaavaalaa|whistle\s*podu|badass|arakki|donu|simtaangaran|marana\s*mass|sodakku|chillax|thamizhan|appadipodu|appadi\s*podu|naakka\s*mukka|nakku\s*mukka|verithanam|chilla\s*chilla|danga\s*maari|jai\s*sulthan|maari\s*thara|pottu\s*thakku|dandana|appan\s*panna|inthadi|kai\s*kai|manmatha\s*raasa|matta|chikitu|monica|guleba|dandanakka|selfie\s*pulla|machi\s*open|vilaiyaadu\s*mankatha|daddy\s*mummy|saroja|pathala|ordinary\s*person|katchi\s*sera|kaathu\s*mela|alaakaa\s*loova|vaama|putaapu|ooroda|pala\s*palakura|adhaaru|rakita|jalabulajangu|yey\s*aatha|odi\s*odi|aai\s*mailapuru|uthungada|karigalan|kutti\s*story|mersal\s*arasan|otha\s*sollaala|ethir\s*neechal|taakkunu|vettaiyan|leo|jailer|beast|master)\b/i
  },
  {
    genre: 'Gaana',
    keywords: /\b(gaana|gana|chennai\s*gaana|local\s*gaana|theru|baila|deva\s*gaana|gana\s*bala|anthakudi|sabesh)\b/i
  },
  {
    genre: 'Folk',
    keywords: /\b(folk|naattupura|gramiya|karagattam|parai|kummi|oyilattam|therukoothu|villupattu|magizhini|enjoy\s*enjaami|katchi\s*sera|aasa\s*kooda|thenpandi|ooru\s*sanam)\b/i
  },
  {
    genre: 'Melody',
    keywords: /\b(melody|melodies|soothing|acoustic|breeze|unplugged|lullaby|poongatru|munbe|kaathalae|new\s*york|ennai\s*konjam|uyire|pachai\s*nirame|malargale|kurukku|sundari|thenpandi|nenjukkul)\b/i
  },
  {
    genre: 'Romantic',
    keywords: /\b(romantic|romance|kadhal|kaadhal|love|duet|anbe|uyire|venmathiye|vaseegara|kanmani|snehithane|hosanna|vinnaithaandi|minnale|alaipayuthey|mundhinam|ennodu\s*nee|idhayam)\b/i
  },
  {
    genre: 'Love',
    keywords: /\b(love|kadhal|kaadhal|lover|valentine|heart|crush|kanave|priya|en\s*iniya|poovukkul|oh\s*penne|aathadi|kanmoodi)\b/i
  },
  {
    genre: 'Sad',
    keywords: /\b(sad|soup\s*song|breakup|pain|cry|tears|sogam|pirivu|kanneer|unakkenna\s*venum|why\s*this\s*kolaveri|po\s*nee\s*po|loosu\s*penne|aval|kadhal\s*oruvan|en\s*kadhal\s*solla|thozha)\b/i
  },
  {
    genre: 'Dance',
    keywords: /\b(dance|dj|club|edm|disco|remix|party|step|arabic\s*kuthu|jimikki|vaathi\s*coming|selfie\s*pulla|rakita|pathala|ordinary\s*person|jalabulajangu)\b/i
  },
  {
    genre: 'Hip-Hop',
    keywords: /\b(hip[\s-]*hop|tamizha|adhi|urban|trap|swag|cypher|beatbox|paal\s*dabba|asa\s*kooda|arivu|therukural)\b/i
  },
  {
    genre: 'Rap',
    keywords: /\b(rap|rapper|freestyle|bars|mc|arivu|brodha|blaaaze|yogi\s*b|asuran\s*rap)\b/i
  },
  {
    genre: 'Devotional',
    keywords: /\b(devotional|bhakti|bakthi|bhajan|murugan|shiva|vinayagar|amman|krishna|perumal|ayyappan|mantra|suprabhatam|sloka|stotram|kandhan|thiruppugazh|kanda\s*sashti)\b/i
  },
  {
    genre: 'Instrumental',
    keywords: /\b(instrumental|bgm|theme|score|soundtrack\s*suite|piano|violin|flute|saxophone|veena|karaoke|minus\s*one|orchestra)\b/i
  }
];

// Verified admin overrides map: songId -> string[]
const adminGenreOverrides = new Map();

function normalizeGenreName(input) {
  if (!input) return null;
  const q = String(input).trim().toLowerCase();
  const aliasMap = {
    kuthu: 'Tamil Kuthu',
    'tamil kuthu': 'Tamil Kuthu',
    kuththu: 'Tamil Kuthu',
    mass: 'Tamil Kuthu',
    gaana: 'Gaana',
    gana: 'Gaana',
    folk: 'Folk',
    naattupura: 'Folk',
    melody: 'Melody',
    melodies: 'Melody',
    romantic: 'Romantic',
    romance: 'Romantic',
    love: 'Love',
    kadhal: 'Love',
    kaadhal: 'Love',
    sad: 'Sad',
    sogam: 'Sad',
    breakup: 'Sad',
    dance: 'Dance',
    party: 'Dance',
    'hip-hop': 'Hip-Hop',
    hiphop: 'Hip-Hop',
    'hip hop': 'Hip-Hop',
    rap: 'Rap',
    devotional: 'Devotional',
    bakthi: 'Devotional',
    bhakti: 'Devotional',
    instrumental: 'Instrumental',
    bgm: 'Instrumental'
  };
  if (aliasMap[q]) return aliasMap[q];
  const exact = CANONICAL_GENRES.find(g => g.toLowerCase() === q);
  return exact || null;
}

function classifySongGenres(song) {
  if (!song) return [];
  const songId = String(song.id || '');
  if (songId && adminGenreOverrides.has(songId)) {
    return [...adminGenreOverrides.get(songId)];
  }
  if (song._trustedGenre) {
    const base = normalizeGenreName(song._trustedGenre);
    if (base) return Array.from(new Set([base, ...(Array.isArray(song.genres) ? song.genres : [])]));
  }

  const haystack = [
    song.title || '',
    song.album || '',
    song.artist || '',
    song.music || '',
    Array.isArray(song.tags) ? song.tags.join(' ') : ''
  ].join(' ');

  const matched = new Set();
  for (const rule of GENRE_RULES) {
    if (rule.keywords.test(haystack)) {
      matched.add(rule.genre);
    }
  }

  // Composer-informed secondary hints when no explicit keyword matched
  if (matched.size === 0) {
    const composer = `${song.music || ''} ${song.artist || ''}`.toLowerCase();
    if (/ilaiyaraaja|vidyasagar|harris|karthik|chinmayi|shreya|chithra|spb|ar rahman|rahman/.test(composer)) {
      matched.add('Melody');
    } else if (/anirudh|santhosh narayanan|thaman|dsp|hiphop/.test(composer)) {
      matched.add('Tamil Kuthu');
      matched.add('Dance');
    } else if (/deva/.test(composer)) {
      matched.add('Gaana');
    } else {
      matched.add('Melody');
    }
  }

  // Ensure Romantic and Love align smoothly for discovery
  if (matched.has('Romantic') && !matched.has('Love')) {
    matched.add('Love');
  }

  return Array.from(matched);
}

function setAdminGenreOverride(songId, genres) {
  if (!songId || !Array.isArray(genres)) return null;
  const cleaned = genres.map(normalizeGenreName).filter(Boolean);
  if (cleaned.length === 0) return null;
  adminGenreOverrides.set(String(songId), Array.from(new Set(cleaned)));
  return adminGenreOverrides.get(String(songId));
}

function getAllAdminOverrides() {
  const out = {};
  for (const [k, v] of adminGenreOverrides.entries()) {
    out[k] = v;
  }
  return out;
}

module.exports = {
  CANONICAL_GENRES,
  normalizeGenreName,
  classifySongGenres,
  setAdminGenreOverride,
  getAllAdminOverrides
};
