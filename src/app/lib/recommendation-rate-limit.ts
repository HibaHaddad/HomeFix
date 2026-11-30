export const RECOMMENDATION_RATE_LIMIT = 20;
export const RECOMMENDATION_WINDOW_MS = 60_000;

type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfter: number;
};

export class RecommendationRateLimiter {
  private readonly requests = new Map<number, number[]>();

  private readonly limit: number;
  private readonly windowMs: number;
  private readonly maxClients: number;

  constructor(
    limit = RECOMMENDATION_RATE_LIMIT,
    windowMs = RECOMMENDATION_WINDOW_MS,
    maxClients = 10_000,
  ) {
    if (
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      !Number.isSafeInteger(windowMs) ||
      windowMs < 1 ||
      !Number.isSafeInteger(maxClients) ||
      maxClients < 1
    ) {
      throw new Error("Invalid rate limit configuration");
    }

    this.limit = limit;
    this.windowMs = windowMs;
    this.maxClients = maxClients;
  }

  private cleanup(now: number): void {
    const cutoff = now - this.windowMs;

    for (const [clientId, timestamps] of this.requests) {
      const active = timestamps.filter(
        timestamp => timestamp > cutoff
      );

      if (active.length === 0) {
        this.requests.delete(clientId);
      } else if (active.length !== timestamps.length) {
        this.requests.set(clientId, active);
      }
    }
  }

  consume(
    clientId: number,
    now = Date.now(),
  ): RateLimitResult {
    if (
      !Number.isSafeInteger(clientId) ||
      clientId < 1 ||
      clientId > 2147483647
    ) {
      throw new Error("Invalid client identity");
    }

    if (!Number.isFinite(now)) {
      throw new Error("Invalid timestamp");
    }

    this.cleanup(now);

    const existing = this.requests.get(clientId);

    if (
      !existing &&
      this.requests.size >= this.maxClients
    ) {
      return {
        allowed: false,
        remaining: 0,
        retryAfter: Math.ceil(this.windowMs / 1000),
      };
    }

    const timestamps = existing ?? [];

    if (timestamps.length >= this.limit) {
      const retryAfter = Math.max(
        1,
        Math.ceil(
          (
            timestamps[0] +
            this.windowMs -
            now
          ) / 1000
        )
      );

      return {
        allowed: false,
        remaining: 0,
        retryAfter,
      };
    }

    timestamps.push(now);

    this.requests.set(clientId, timestamps);

    return {
      allowed: true,
      remaining: this.limit - timestamps.length,
      retryAfter: 0,
    };
  }
}

const globalRateLimit = globalThis as typeof globalThis & {
  homefixRecommendationRateLimiter?:
    RecommendationRateLimiter;
};

export const recommendationRateLimiter =
  globalRateLimit.homefixRecommendationRateLimiter ??=
    new RecommendationRateLimiter();
