/**
 * PhantomFrame Collective — Security Middleware & Validation Helpers
 * Zero-dependency security headers, sliding-window rate limiting, and strict input sanitization.
 */

export function securityHeaders(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
}

/**
 * In-memory sliding-window rate limiter keyed by client IP + bucket.
 * Suitable for single-instance deployment; swap with shared store when scaling horizontally.
 */
export function createRateLimiter({ windowMs = 60_000, max = 60, bucket = "api", onLimit = null } = {}) {
  const hits = new Map();

  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, list] of hits.entries()) {
      const fresh = list.filter((ts) => ts > cutoff);
      if (fresh.length === 0) hits.delete(key);
      else hits.set(key, fresh);
    }
  }, Math.max(30_000, windowMs));
  cleanupTimer.unref?.();

  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    const key = `${bucket}:${ip}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (hits.get(key) || []).filter((ts) => ts > cutoff);

    if (recent.length >= max) {
      const retryAfterSec = Math.ceil((recent[0] + windowMs - now) / 1000);
      res.setHeader("Retry-After", String(Math.max(1, retryAfterSec)));
      if (typeof onLimit === "function") {
        onLimit({ ip, bucket, count: recent.length });
      }
      return res.status(429).json({
        error: "Rate limit exceeded. Please wait briefly before retrying.",
        retry_after_seconds: Math.max(1, retryAfterSec),
      });
    }

    recent.push(now);
    hits.set(key, recent);
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, max - recent.length)));
    return next();
  };
}

export const ALLOWED_REGIONS = new Set([
  "us-west",
  "us-central",
  "us-east",
  "latam",
  "eu-west",
  "eu-central",
  "asia-south",
  "asia-east",
  "ap-southeast",
]);

export const ALLOWED_STRATEGIES = new Set([
  "balanced",
  "latency",
  "reliability",
  "region",
]);

export const ALLOWED_PRIORITIES = new Set(["high", "normal", "low"]);

export function sanitizeText(value, { maxLen = 120, fallback = "" } = {}) {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

export function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}
