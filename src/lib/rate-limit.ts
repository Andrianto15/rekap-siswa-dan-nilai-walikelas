// ponytail: in-memory sliding-window store is per-instance (serverless multi-instance ceiling); upgrade to Upstash Redis / Supabase RPC if distributed strictness is needed.
const rateLimitBuckets = new Map<string, number[]>();

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
  now?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Sliding-window in-memory rate limiter keyed by user/route.
 */
export function checkRateLimit(key: string, options: RateLimitOptions): RateLimitResult {
  const { limit, windowMs, now = Date.now() } = options;
  const windowStart = now - windowMs;
  const existing = rateLimitBuckets.get(key) ?? [];
  const active = existing.filter((ts) => ts > windowStart);

  if (active.length >= limit) {
    const oldest = active[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateLimitBuckets.set(key, active);
    return { allowed: false, retryAfterSeconds };
  }

  active.push(now);
  rateLimitBuckets.set(key, active);
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Clear rate-limit buckets (for unit tests).
 */
export function resetRateLimitStore(): void {
  rateLimitBuckets.clear();
}
