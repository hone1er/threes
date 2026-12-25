/** Simple in-memory sliding-window rate limiter with automatic key cleanup. */
class RateLimiter {
  constructor({ windowMs, max }) {
    this.windowMs = windowMs;
    this.max = max;
    this.hits = new Map();
  }

  /** Record a hit for `key` and return true if allowed, false if rate-limited. */
  allow(key, now = Date.now()) {
    const cutoff = now - this.windowMs;
    const list = (this.hits.get(key) || []).filter((ts) => ts > cutoff);
    if (list.length >= this.max) {
      this.hits.set(key, list);
      return false;
    }
    list.push(now);
    this.hits.set(key, list);
    return true;
  }

  /** Check without recording (useful when only failed attempts count). */
  isLimited(key, now = Date.now()) {
    const cutoff = now - this.windowMs;
    const list = (this.hits.get(key) || []).filter((ts) => ts > cutoff);
    if (list.length === 0) {
      this.hits.delete(key);
      return false;
    }
    this.hits.set(key, list);
    return list.length >= this.max;
  }

  /** Record a hit (e.g. a failed password attempt). */
  record(key, now = Date.now()) {
    const cutoff = now - this.windowMs;
    const list = (this.hits.get(key) || []).filter((ts) => ts > cutoff);
    list.push(now);
    this.hits.set(key, list);
  }

  /** Remove expired entries to bound memory usage. */
  prune(now = Date.now()) {
    const cutoff = now - this.windowMs;
    this.hits.forEach((list, key) => {
      const fresh = list.filter((ts) => ts > cutoff);
      if (fresh.length === 0) this.hits.delete(key);
      else this.hits.set(key, fresh);
    });
  }
}

module.exports = { RateLimiter };
