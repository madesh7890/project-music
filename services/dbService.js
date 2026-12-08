/**
 * Hybrid Database Service (Phase 8 & 17)
 * Uses MongoDB Atlas when MONGODB_URI is set (and mongodb driver is available),
 * otherwise falls back transparently to JSON/in-memory collections for zero-config operation.
 */

const fs = require('fs');
const path = require('path');

const COLLECTIONS = [
  'users',
  'songs',
  'movies',
  'albums',
  'artists',
  'genres',
  'releases',
  'playlists',
  'favorites',
  'history',
  'listening_stats',
  'radio_stations',
  'jam_rooms'
];

const memoryCollections = new Map(COLLECTIONS.map(c => [c, new Map()]));
let mongoDb = null;
let mongoAttempted = false;

function isMongoConfigured() {
  return Boolean(process.env.MONGODB_URI);
}

async function connectMongoIfAvailable() {
  if (mongoDb) return mongoDb;
  if (mongoAttempted || !isMongoConfigured()) return null;
  mongoAttempted = true;

  try {
    // Optional dynamic require so project runs smoothly even before `npm install mongodb`
    const { MongoClient } = require('mongodb');
    const client = new MongoClient(process.env.MONGODB_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000
    });
    await client.connect();
    mongoDb = client.db(process.env.MONGODB_DB_NAME || 'project_music_v2');

    // Ensure essential indexes (Phase 17)
    await Promise.all([
      mongoDb.collection('users').createIndex({ email: 1 }, { unique: true }),
      mongoDb.collection('songs').createIndex({ id: 1 }, { unique: true }),
      mongoDb.collection('songs').createIndex({ language: 1, year: -1 }),
      mongoDb.collection('songs').createIndex({ genres: 1 }),
      mongoDb.collection('movies').createIndex({ id: 1 }, { unique: true }),
      mongoDb.collection('movies').createIndex({ language: 1, year: -1 }),
      mongoDb.collection('history').createIndex({ userId: 1, playedAt: -1 })
    ]).catch(() => {});

    console.log('✅ Connected to MongoDB Atlas (V2.0 Cloud Store)');
    return mongoDb;
  } catch (e) {
    console.warn('MongoDB fallback to local JSON/Memory store:', e.message);
    return null;
  }
}

function getLocalStorePath(name) {
  const dir = path.join(__dirname, '..', 'data_backup');
  return path.join(dir, `${name}.json`);
}

function hydrateLocalCollection(name) {
  const map = memoryCollections.get(name) || new Map();
  if (map.size > 0) return map;

  const candidatePaths = [getLocalStorePath(name), `/tmp/v2_${name}.json`];
  for (const p of candidatePaths) {
    try {
      if (fs.existsSync(p)) {
        const arr = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (Array.isArray(arr)) {
          arr.forEach(item => {
            const key = String(item.id || item._id || item.email || item.userId || '');
            if (key) map.set(key, item);
          });
        }
        break;
      }
    } catch (e) {}
  }
  memoryCollections.set(name, map);
  return map;
}

function persistLocalCollection(name, map) {
  const arr = Array.from(map.values());
  try {
    const dir = path.join(__dirname, '..', 'data_backup');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(getLocalStorePath(name), JSON.stringify(arr, null, 2));
  } catch (e) {
    try {
      fs.writeFileSync(`/tmp/v2_${name}.json`, JSON.stringify(arr));
    } catch (err) {}
  }
}

async function upsertItem(collectionName, keyField, doc) {
  const keyVal = String(doc[keyField] || doc.id || '');
  if (!keyVal) return doc;

  const db = await connectMongoIfAvailable();
  if (db) {
    await db.collection(collectionName).updateOne(
      { [keyField]: keyVal },
      { $set: doc },
      { upsert: true }
    );
    return doc;
  }

  const map = hydrateLocalCollection(collectionName);
  map.set(keyVal, doc);
  persistLocalCollection(collectionName, map);
  return doc;
}

async function upsertMany(collectionName, keyField, docs) {
  if (!Array.isArray(docs) || docs.length === 0) return 0;
  const db = await connectMongoIfAvailable();
  if (db) {
    const ops = docs
      .filter(d => d && d[keyField])
      .map(d => ({
        updateOne: {
          filter: { [keyField]: String(d[keyField]) },
          update: { $set: d },
          upsert: true
        }
      }));
    if (ops.length > 0) await db.collection(collectionName).bulkWrite(ops, { ordered: false });
    return ops.length;
  }

  const map = hydrateLocalCollection(collectionName);
  let count = 0;
  for (const d of docs) {
    if (!d || !d[keyField]) continue;
    map.set(String(d[keyField]), d);
    count++;
  }
  persistLocalCollection(collectionName, map);
  return count;
}

async function findAll(collectionName, filterFn = null) {
  const db = await connectMongoIfAvailable();
  if (db) {
    const list = await db.collection(collectionName).find({}).toArray();
    return filterFn ? list.filter(filterFn) : list;
  }
  const map = hydrateLocalCollection(collectionName);
  const list = Array.from(map.values());
  return filterFn ? list.filter(filterFn) : list;
}

async function findOne(collectionName, keyField, keyVal) {
  const db = await connectMongoIfAvailable();
  if (db) {
    return await db.collection(collectionName).findOne({ [keyField]: String(keyVal) });
  }
  const map = hydrateLocalCollection(collectionName);
  return map.get(String(keyVal)) || null;
}

async function getDbHealth() {
  const db = await connectMongoIfAvailable();
  return {
    mode: db ? 'mongodb_atlas' : 'local_json_memory_fallback',
    mongoConfigured: isMongoConfigured(),
    connected: Boolean(db),
    collections: COLLECTIONS.length
  };
}

module.exports = {
  COLLECTIONS,
  isMongoConfigured,
  connectMongoIfAvailable,
  upsertItem,
  upsertMany,
  findAll,
  findOne,
  getDbHealth
};
