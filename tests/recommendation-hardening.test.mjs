import test from "node:test";
import assert from "node:assert/strict";

import {
  RecommendationRateLimiter,
  RECOMMENDATION_RATE_LIMIT,
  RECOMMENDATION_WINDOW_MS,
} from "../src/app/lib/recommendation-rate-limit.ts";

import {
  approximateDistanceKm,
} from "../src/app/lib/recommendation-privacy.ts";


test("default rate limit configuration", () => {
  assert.equal(RECOMMENDATION_RATE_LIMIT, 20);
  assert.equal(RECOMMENDATION_WINDOW_MS, 60000);
});


test("first request allowed", () => {
  const limiter = new RecommendationRateLimiter();

  assert.deepEqual(
    limiter.consume(1, 1000),
    {
      allowed: true,
      remaining: 19,
      retryAfter: 0,
    }
  );
});


test("twenty requests allowed", () => {
  const limiter = new RecommendationRateLimiter();

  for (let i = 0; i < 20; i++) {
    assert.equal(
      limiter.consume(1, 1000).allowed,
      true
    );
  }
});


test("twenty-first request rejected", () => {
  const limiter = new RecommendationRateLimiter();

  for (let i = 0; i < 20; i++) {
    limiter.consume(1, 1000);
  }

  assert.deepEqual(
    limiter.consume(1, 1000),
    {
      allowed: false,
      remaining: 0,
      retryAfter: 60,
    }
  );
});


test("clients have independent limits", () => {
  const limiter = new RecommendationRateLimiter();

  for (let i = 0; i < 20; i++) {
    limiter.consume(1, 1000);
  }

  assert.equal(
    limiter.consume(1, 1000).allowed,
    false
  );

  assert.equal(
    limiter.consume(2, 1000).allowed,
    true
  );
});


test("retry after decreases", () => {
  const limiter = new RecommendationRateLimiter(1);

  limiter.consume(1, 1000);

  assert.equal(
    limiter.consume(1, 31000).retryAfter,
    30
  );
});


test("request allowed after expiration", () => {
  const limiter = new RecommendationRateLimiter(1);

  limiter.consume(1, 1000);

  assert.equal(
    limiter.consume(1, 60999).allowed,
    false
  );

  assert.equal(
    limiter.consume(1, 61000).allowed,
    true
  );
});


test("sliding window expires individual requests", () => {
  const limiter = new RecommendationRateLimiter(2);

  limiter.consume(1, 1000);
  limiter.consume(1, 31000);

  assert.equal(
    limiter.consume(1, 60000).allowed,
    false
  );

  assert.equal(
    limiter.consume(1, 61000).allowed,
    true
  );

  assert.equal(
    limiter.consume(1, 61001).allowed,
    false
  );
});


test("rejected requests do not extend the window", () => {
  const limiter = new RecommendationRateLimiter(1);

  limiter.consume(1, 1000);
  limiter.consume(1, 30000);
  limiter.consume(1, 60000);

  assert.equal(
    limiter.consume(1, 61000).allowed,
    true
  );
});


test("memory capacity is bounded", () => {
  const limiter = new RecommendationRateLimiter(
    20, 60000, 2
  );

  limiter.consume(1, 1000);
  limiter.consume(2, 1000);

  assert.equal(
    limiter.consume(3, 1000).allowed,
    false
  );
});


test("expired clients release memory capacity", () => {
  const limiter = new RecommendationRateLimiter(
    20, 60000, 1
  );

  limiter.consume(1, 1000);

  assert.equal(
    limiter.consume(2, 61000).allowed,
    true
  );
});


test("invalid client identities rejected", () => {
  const limiter = new RecommendationRateLimiter();

  for (const id of [
    0, -1, 1.5, NaN, Infinity, "1", true,
    2147483648,
  ]) {
    assert.throws(() => limiter.consume(id));
  }
});


test("invalid configuration rejected", () => {
  assert.throws(
    () => new RecommendationRateLimiter(0)
  );

  assert.throws(
    () => new RecommendationRateLimiter(20, 0)
  );

  assert.throws(
    () => new RecommendationRateLimiter(20, 60000, 0)
  );
});


const distances = [
  [0, 0],
  [0.12, 0],
  [0.249, 0],
  [0.25, 0.5],
  [0.34, 0.5],
  [0.74, 0.5],
  [0.75, 1],
  [1.63, 1.5],
  [2.49, 2.5],
  [3.41, 3.5],
  [5.08, 5],
  [14.87, 15],
  [30, 30],
];

for (const [input, expected] of distances) {
  test(`public distance ${input} km`, () => {
    assert.equal(
      approximateDistanceKm(input),
      expected
    );
  });
}


test("invalid distances rejected", () => {
  for (const distance of [
    -1, NaN, Infinity, -Infinity,
    null, undefined, "2", true,
  ]) {
    assert.throws(
      () => approximateDistanceKm(distance)
    );
  }
});


test("public distance rounding error bounded", () => {
  for (let i = 0; i <= 30000; i++) {
    const exact = i / 1000;

    const approximate = approximateDistanceKm(exact);

    assert.ok(
      Math.abs(exact - approximate) <= 0.250000001
    );

    assert.equal(
      Number.isInteger(approximate * 2),
      true
    );
  }
});
