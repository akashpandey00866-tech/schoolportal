/**
 * Response Cache Middleware
 * Provides in-memory caching for GET API responses
 * Supports TTL, cache keys by user role, and manual invalidation
 */

const cache = new Map();
let generation = 0;
// Only for identical, already-authorized reads. Never retain settled values.
const pendingReads = new Map();
function sharePendingRead(key, load) {
  if (pendingReads.has(key)) return pendingReads.get(key);
  const pending = Promise.resolve().then(load).finally(() => {
    if (pendingReads.get(key) === pending) pendingReads.delete(key);
  });
  pendingReads.set(key, pending);
  return pending;
}
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes default TTL
const MAX_CACHE_SIZE = 1000; // Maximum number of cached entries
const MAX_PATTERN_LENGTH = 200;

// Detect nested/repeated quantifiers commonly used for catastrophic regex backtracking.
const NESTED_QUANTIFIER_PATTERN = /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)\s*(?:[+*]|\{\d+,?\d*\})/;

function escapeRegExp(value) {
  return String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function validateCachePattern(pattern) {
  const invalid = (message) => {
    const err = new Error(message);
    err.statusCode = 400;
    err.errorCode = 'INVALID_CACHE_PATTERN';
    return err;
  };

  if (typeof pattern !== 'string' || pattern.trim() === '') {
    throw invalid('Cache invalidation pattern must be a non-empty string.');
  }
  if (pattern.length > MAX_PATTERN_LENGTH) {
    throw invalid(`Cache invalidation pattern must be at most ${MAX_PATTERN_LENGTH} characters.`);
  }
  if (/[\x00-\x1f\x7f]/.test(pattern)) {
    throw invalid('Cache invalidation pattern contains invalid control characters.');
  }
  if (NESTED_QUANTIFIER_PATTERN.test(pattern)) {
    throw invalid('Cache invalidation pattern contains unsupported nested quantifiers.');
  }
  try {
    return new RegExp(pattern);
  } catch (_) {
    throw invalid('Cache invalidation pattern is not a valid regular expression.');
  }
}

// Cache entry structure: { data, timestamp, ttl, userRole, userId }
function createCacheKey(req) {
  // Create cache key based on URL, query params, user role, and user ID
  const user = req.user || { role: 'anonymous', _id: 'none' };
  const queryString = JSON.stringify(req.query);
  return `${req.originalUrl}:${queryString}:${user.role}:${user._id}`;
}

function isCacheable(req) {
  // Only cache GET requests
  if (req.method !== 'GET') return false;

  // Don't cache requests with authorization-sensitive data
  const nonCacheablePaths = [
    '/api/auth/',
    '/api/webhooks/',
    '/api/razorpay/',
    '/api/photo/',
    '/api/upload',
  ];

  for (const path of nonCacheablePaths) {
    if (req.originalUrl.includes(path)) return false;
  }

  return true;
}

function getCachedResponse(key) {
  const entry = cache.get(key);
  if (!entry) return null;

  const now = Date.now();
  if (now - entry.timestamp > entry.ttl) {
    cache.delete(key);
    return null;
  }

  return entry.data;
}

function setCachedResponse(key, data, ttl = CACHE_TTL, userRole = 'default', userId = 'default') {
  // Evict oldest entries if cache is full
  if (cache.size >= MAX_CACHE_SIZE) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }

  cache.set(key, {
    data,
    timestamp: Date.now(),
    ttl,
    userRole,
    userId,
  });
}

function invalidateCache(pattern) {
  const regex = validateCachePattern(pattern);
  for (const key of cache.keys()) {
    if (regex.test(key)) {
      cache.delete(key);
    }
  }
}

function invalidateUserCache(userId) {
  for (const [key, entry] of cache.entries()) {
    if (entry.userId === userId) {
      cache.delete(key);
    }
  }
}

function invalidateRoleCache(role) {
  for (const [key, entry] of cache.entries()) {
    if (entry.userRole === role) {
      cache.delete(key);
    }
  }
}

function clearCache() {
  generation++;
  pendingReads.clear();
  cache.clear();
}

function getCacheStats() {
  return {
    size: cache.size,
    maxSize: MAX_CACHE_SIZE,
    keys: Array.from(cache.keys()).slice(0, 50), // Limit output
  };
}

/**
 * Express middleware for response caching
 * @param {Object} options - Cache options
 * @param {number} options.ttl - Time to live in milliseconds
 * @param {Function} options.keyGenerator - Custom cache key generator
 * @param {boolean} options.skipCache - Function to determine if caching should be skipped
 */
function responseCacheMiddleware(options = {}) {
  const ttl = options.ttl || CACHE_TTL;
  const keyGenerator = options.keyGenerator || createCacheKey;
  const skipCache = options.skipCache || (() => false);

  return async (req, res, next) => {
    // Skip caching for non-cacheable requests
    if (!isCacheable(req) || skipCache(req)) {
      return next();
    }

    const startedAt = generation;
    const cacheKey = keyGenerator(req);
    const cachedData = getCachedResponse(cacheKey);

    if (cachedData) {
      // Return cached response
      return res.set('X-Cache', 'HIT').json(cachedData);
    }

    // Capture original json method
    const originalJson = res.json.bind(res);

    // Override json to cache response
    res.json = (data) => {
      // Only cache successful responses
      if (startedAt === generation && res.statusCode >= 200 && res.statusCode < 300 && data?.success !== false) {
        setCachedResponse(cacheKey, data, ttl, req.user?.role || 'anonymous', req.user?._id || 'none');
      }
      return originalJson(data);
    };

    next();
  };
}

module.exports = {
  sharePendingRead,
  responseCacheMiddleware,
  invalidateCache,
  invalidateUserCache,
  invalidateRoleCache,
  clearCache,
  getCacheStats,
  createCacheKey,
  validateCachePattern,
  escapeRegExp,
  CACHE_TTL,
  MAX_CACHE_SIZE,
  MAX_PATTERN_LENGTH,
};
