/**
 * Security, Authentication & SSRF Protection Service (Phase 15 & 20)
 */

const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');

const JWT_SECRET = process.env.JWT_SECRET || 'music_v2_dev_secret_change_in_prod_9x7k';

// ── Password Hashing (scrypt + backwards compatibility with v1 sha256) ──
function hashPasswordSecure(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function hashLegacySha256(password) {
  return crypto.createHash('sha256').update(String(password) + 'music_salt_9x7k').digest('hex');
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !password) return false;
  if (storedHash.startsWith('scrypt:')) {
    const [, salt, hash] = storedHash.split(':');
    const derived = crypto.scryptSync(String(password), salt, 64);
    const hashBuf = Buffer.from(hash, 'hex');
    if (derived.length !== hashBuf.length) return false;
    return crypto.timingSafeEqual(derived, hashBuf);
  }
  return storedHash === hashLegacySha256(password);
}

// ── Zero-dependency HMAC-SHA256 JWT Tokens ──
function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function signToken(payload, expiresInSeconds = 30 * 24 * 60 * 60) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(JSON.stringify({ ...payload, iat: now, exp: now + expiresInSeconds }));
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (decoded.exp && Math.floor(Date.now() / 1000) > decoded.exp) return null;
    return decoded;
  } catch (e) {
    return null;
  }
}

function authOptionalMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (token) {
    const decoded = verifyToken(token);
    if (decoded) req.user = decoded;
  }
  next();
}

function authRequiredMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const decoded = verifyToken(token);
  if (!decoded) {
    return res.status(401).json({ success: false, error: 'Authentication required. Please sign in.' });
  }
  req.user = decoded;
  next();
}

// ── Sliding-Window API Rate Limiter ──
function createRateLimiter({ windowMs = 60000, maxRequests = 180 } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const ip = (req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
    const now = Date.now();
    let record = hits.get(ip);
    if (!record || now > record.resetAt) {
      record = { count: 0, resetAt: now + windowMs };
    }
    record.count += 1;
    hits.set(ip, record);
    if (hits.size > 5000) {
      const oldest = hits.keys().next().value;
      hits.delete(oldest);
    }
    if (record.count > maxRequests) {
      return res.status(429).json({
        success: false,
        error: 'Too many requests. Please slow down briefly.'
      });
    }
    next();
  };
}

// ── Security Headers Middleware ──
function securityHeadersMiddleware(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  next();
}

// ── SSRF Protection for Media / FM / Image Proxies ──
function isPrivateOrReservedIp(ip) {
  if (!ip) return true;
  if (ip === '::1' || ip === '::' || ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) {
    return true;
  }
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  if (!net.isIPv4(ip)) return false;
  const parts = ip.split('.').map(Number);
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

async function validateExternalMediaUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return { ok: false, reason: 'Missing URL' };
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (e) {
    return { ok: false, reason: 'Malformed URL' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: 'Unsupported protocol' };
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, reason: 'Internal host blocked' };
  }
  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    return { ok: false, reason: 'Private IP blocked' };
  }
  try {
    const records = await dns.lookup(host, { all: true });
    for (const r of records) {
      if (isPrivateOrReservedIp(r.address)) {
        return { ok: false, reason: 'Resolved private IP blocked' };
      }
    }
  } catch (e) {
    // Allow hostname lookup errors to fail downstream fetch rather than blocking valid DNS transients,
    // except explicit numeric IPs already checked above.
  }
  return { ok: true, parsed };
}

module.exports = {
  hashPasswordSecure,
  hashLegacySha256,
  verifyPassword,
  signToken,
  verifyToken,
  authOptionalMiddleware,
  authRequiredMiddleware,
  createRateLimiter,
  securityHeadersMiddleware,
  validateExternalMediaUrl
};
