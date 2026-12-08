import test from "node:test";
import assert from "node:assert/strict";

import {
  recommendationRequestSchema,
  fastApiRecommendationSchema,
} from "../src/lib/recommendation-contract.ts";

import {
  distanceKm,
  isAllowedRecommendationUrl,
  publicProfessional,
  toFastApiProfessional,
  validateRecommendationResult,
  RecommendationUnavailable,
} from "../src/app/lib/recommendation-service.ts";


const input = {
  category_id: 12,
  latitude: 36.8065,
  longitude: 10.1815,
  search_radius_km: 15,
  limit: 5,
};


const professional = {
  id: 504,
  name: "Professionnel de test",
  businessName: null,
  specialty: "Plomberie",
  description: null,
  experience: null,
  experienceYears: 5,
  serviceCity: "Tunis",
  coveredAreas: null,
  priceRange: null,
  priceMin: 30,
  priceMax: 50,
  availability: null,
  verified: true,
  hasPhoto: false,
  rating: 4.5,
  reviewCount: 10,

  categoryId: 12,
  categoryActive: true,
  status: "APPROVED",
  isPublic: true,
  isSuspended: false,
  termsAccepted: true,

  serviceLatitude: 36.8065,
  serviceLongitude: 10.1815,
  serviceRadiusKm: 15,

  createdAt: new Date("2026-07-01T00:00:00Z"),
  verifiedAt: new Date("2026-07-01T00:00:00Z"),
};


function result() {
  return {
    metadata: {
      model_version: "V4",
      ranking_mode: "hybrid",
      candidate_count: 1,
      returned_count: 1,
      requested_limit: 5,
      search_radius_km: 15,
      radius_expanded: false,
      can_expand_radius: true,
      processing_time_ms: 2,
    },

    recommendations: [{
      rank: 1,
      professional_id: 504,
      distance_km: 0,
      score: 0.94,
      personalized: true,
    }],
  };
}


test("recommendation service accepts a configurable loopback port", () => {
  assert.equal(isAllowedRecommendationUrl("http://127.0.0.1:8000"), true);
  assert.equal(isAllowedRecommendationUrl("http://127.0.0.1:8001"), true);
  assert.equal(isAllowedRecommendationUrl("http://127.0.0.1:65535"), true);
  for (const url of [
    undefined,
    "http://127.0.0.1",
    "http://127.0.0.1:0",
    "http://127.0.0.1:65536",
    "http://127.0.0.1:8001/ready",
    "http://127.0.0.1:8001@outside.test",
    "http://127.1:8001",
    "http://localhost:8001",
    "http://outside.test:8001",
  ]) {
    assert.equal(isAllowedRecommendationUrl(url), false, url);
  }
});

test("recommendation service accepts only the exact Render origin remotely", () => {
  const origin = "https://homefix-recommendation-ml.onrender.com";
  assert.equal(isAllowedRecommendationUrl(origin), true);

  for (const url of [
    "http://homefix-recommendation-ml.onrender.com",
    "https://another-service.onrender.com",
    "https://homefix-recommendation-ml.onrender.com.outside.test",
    "https://user:password@homefix-recommendation-ml.onrender.com",
    `${origin}@outside.test`,
    `${origin}:443`,
    `${origin}/`,
    `${origin}/v4/recommendations`,
    `${origin}?query=1`,
    `${origin}#fragment`,
    `${origin}\n`,
  ]) {
    assert.equal(isAllowedRecommendationUrl(url), false, url);
  }
});

test("valid recommendation input", () => {
  assert.equal(
    recommendationRequestSchema.safeParse(input).success,
    true,
  );
});


test("default radius and limit", () => {
  const data = recommendationRequestSchema.parse({
    category_id: 12,
    latitude: 36.8,
    longitude: 10.1,
  });

  assert.equal(data.search_radius_km, 15);
  assert.equal(data.limit, 5);
});


const invalidInputs = [
  ["client identity injection", { client_id: 1 }],
  ["professional injection", { professionals: [] }],
  ["invalid category", { category_id: 0 }],
  ["string category", { category_id: "12" }],
  ["invalid latitude", { latitude: 91 }],
  ["invalid longitude", { longitude: -181 }],
  ["string coordinates", { latitude: "36.8" }],
  ["boolean coordinates", { latitude: true }],
  ["NaN coordinates", { latitude: NaN }],
  ["infinite coordinates", { longitude: Infinity }],
  ["radius too small", { search_radius_km: 0 }],
  ["radius too large", { search_radius_km: 31 }],
  ["invalid limit", { limit: 21 }],
  ["fractional limit", { limit: 1.5 }],
];


for (const [name, changes] of invalidInputs) {
  test(name, () => {
    assert.equal(
      recommendationRequestSchema.safeParse({
        ...input,
        ...changes,
      }).success,
      false,
    );
  });
}


test("zero distance", () => {
  assert.equal(
    distanceKm(36.8, 10.1, 36.8, 10.1),
    0,
  );
});


test("distance symmetry", () => {
  assert.equal(
    distanceKm(36.8, 10.1, 35.8, 10.6),
    distanceKm(35.8, 10.6, 36.8, 10.1),
  );
});


test("public profile excludes private geographic fields", () => {
  const data = publicProfessional({
    ...professional,
    password: "secret",
    email: "private@example.test",
  });

  for (const key of [
    "serviceLatitude",
    "serviceLongitude",
    "serviceRadiusKm",
    "password",
    "email",
    "createdAt",
  ]) {
    assert.equal(Object.hasOwn(data, key), false);
  }
});


test("FastAPI payload excludes unnecessary personal data", () => {
  const data = toFastApiProfessional(professional);

  assert.equal(data.id, 504);
  assert.equal(data.avg_rating, 4.5);

  for (const key of [
    "name",
    "email",
    "password",
    "description",
    "businessName",
  ]) {
    assert.equal(Object.hasOwn(data, key), false);
  }
});


test("valid FastAPI response", () => {
  assert.equal(
    fastApiRecommendationSchema.safeParse(result()).success,
    true,
  );
});


test("invalid model version", () => {
  const data = result();
  data.metadata.model_version = "V3";

  assert.equal(
    fastApiRecommendationSchema.safeParse(data).success,
    false,
  );
});


test("automatic radius expansion rejected", () => {
  const data = result();
  data.metadata.radius_expanded = true;

  assert.equal(
    fastApiRecommendationSchema.safeParse(data).success,
    false,
  );
});


test("valid result enrichment", () => {
  const rows = validateRecommendationResult(
    result(),
    [professional],
    input,
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].professional.id, 504);
  assert.equal(rows[0].personalized, true);
  assert.equal(Object.hasOwn(rows[0], "score"), false);
});


const invalidResults = [
  ["unknown professional", data => {
    data.recommendations[0].professional_id = 999999;
  }],

  ["incorrect rank", data => {
    data.recommendations[0].rank = 2;
  }],

  ["incorrect returned count", data => {
    data.metadata.returned_count = 2;
  }],

  ["incorrect candidate count", data => {
    data.metadata.candidate_count = 2;
  }],

  ["incorrect distance", data => {
    data.recommendations[0].distance_km = 10;
  }],

  ["incorrect personalization", data => {
    data.recommendations[0].personalized = false;
  }],

  ["incorrect requested radius", data => {
    data.metadata.search_radius_km = 30;
  }],
];


for (const [name, mutate] of invalidResults) {
  test(name, () => {
    const data = result();

    mutate(data);

    assert.throws(
      () => validateRecommendationResult(
        data,
        [professional],
        input,
      ),
      RecommendationUnavailable,
    );
  });
}


test("professional outside geographic search rejected", () => {
  const far = {
    ...professional,
    serviceLatitude: 35.8256,
  };

  const data = result();

  data.recommendations[0].distance_km = distanceKm(
    input.latitude,
    input.longitude,
    far.serviceLatitude,
    far.serviceLongitude,
  );

  assert.throws(
    () => validateRecommendationResult(data, [far], input),
    RecommendationUnavailable,
  );
});


test("empty recommendation result", () => {
  const data = result();

  data.metadata.ranking_mode = "no_candidates";
  data.metadata.candidate_count = 0;
  data.metadata.returned_count = 0;
  data.recommendations = [];

  assert.deepEqual(
    validateRecommendationResult(data, [], input),
    [],
  );
});


test("public response rounds distance after exact validation", () => {
  const nearby = {
    ...professional,
    serviceLatitude: input.latitude + 0.0147,
  };

  const exact = distanceKm(
    input.latitude,
    input.longitude,
    nearby.serviceLatitude,
    nearby.serviceLongitude,
  );

  const data = result();

  data.recommendations[0].distance_km = exact;

  const rows = validateRecommendationResult(
    data,
    [nearby],
    input,
  );

  assert.equal(rows.length, 1);

  assert.equal(
    rows[0].distance_km,
    Math.round(exact * 2) / 2
  );

  assert.notEqual(
    rows[0].distance_km,
    exact
  );

  assert.equal(rows[0].rank, 1);
  assert.equal(rows[0].personalized, true);
});


test("rounded distance cannot bypass exact radius validation", () => {
  const nearby = {
    ...professional,
    serviceLatitude: input.latitude + 0.0147,
  };

  const exact = distanceKm(
    input.latitude,
    input.longitude,
    nearby.serviceLatitude,
    nearby.serviceLongitude,
  );

  const rounded = Math.round(exact * 2) / 2;

  assert.ok(rounded < exact);

  const data = result();

  data.metadata.search_radius_km = rounded;
  data.recommendations[0].distance_km = exact;

  assert.throws(
    () => validateRecommendationResult(
      data,
      [nearby],
      {
        ...input,
        search_radius_km: rounded,
      }
    ),
    RecommendationUnavailable,
  );
});
