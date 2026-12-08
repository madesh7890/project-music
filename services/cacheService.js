/**
 * Hybrid Cache Service (Phase 2, 11 & 20)
 * Uses Upstash Redis REST API when UPSTASH_REDIS_REST_URL & UPSTASH_REDIS_REST_TOKEN are set,
 * otherwise falls back transparently to an in-memory TTL cache.
 */

const memoryStore = new Map();

function isRedisConfigured() {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

async function redisCommand(commandArgs) {
  if (!isRedisConfigured()) return null;
  const baseUrl = process.env.UPSTASH_REDIS_REST_URL.replace(/\/$/, '');
  try {
    const res = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(commandArgs)
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.result ?? null;
  } catch (e) {
    console.warn('Upstash Redis warning:', e.message);
    return null;
  }
}

function getMemory(key) {
  const entry = memoryStore.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryStore.delete(key);
    return null;
  }
  return entry.value;
}

function setMemory(key, value, ttlMs = 30 * 60 * 1000) {
  if (memoryStore.size > 1500) {
    const firstKey = memoryStore.keys().next().value;
    memoryStore.delete(firstKey);
  }
  memoryStore.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function getCacheAsync(key) {
  const local = getMemory(key);
  if (local !== null) return local;

  if (isRedisConfigured()) {
    const raw = await redisCommand(['GET', key]);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        setMemory(key, parsed, 5 * 60 * 1000);
        return parsed;
      } catch (e) {
        return raw;
      }
    }
  }
  return null;
}

async function setCacheAsync(key, value, ttlMs = 30 * 60 * 1000) {
  setMemory(key, value, ttlMs);
  if (isRedisConfigured()) {
    const ttlSec = Math.max(10, Math.round(ttlMs / 1000));
    await redisCommand(['SET', key, JSON.stringify(value), 'EX', String(ttlSec)]);
  }
}

async function deleteCacheAsync(key) {
  memoryStore.delete(key);
  if (isRedisConfigured()) {
    await redisCommand(['DEL', key]);
  }
}

async function deleteByPrefix(prefix) {
  for (const k of memoryStore.keys()) {
    if (k.startsWith(prefix)) memoryStore.delete(k);
  }
}

module.exports = {
  isRedisConfigured,
  getMemory,
  setMemory,
  getCacheAsync,
  setCacheAsync,
  deleteCacheAsync,
  deleteByPrefix
};
