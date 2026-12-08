import {
  recommendationProfessionals,
  type RecommendationProfessional,
  type DirectoryProfessional,
} from "./professional-directory";

import {
  fastApiRecommendationSchema,
  type RecommendationRequest,
  type FastApiRecommendation,
} from "@/lib/recommendation-contract";


import {
  approximateDistanceKm,
} from "./recommendation-privacy";


export class RecommendationUnavailable extends Error {
  constructor() {
    super("Recommendation service unavailable");
    this.name = "RecommendationUnavailable";
  }
}


export function distanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const rad = Math.PI / 180;

  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) *
    Math.cos(lat2 * rad) *
    Math.sin(dLon / 2) ** 2;

  return 2 * 6371.0088 *
    Math.asin(Math.sqrt(Math.max(0, Math.min(1, a))));
}


export function publicProfessional(
  p: RecommendationProfessional,
): DirectoryProfessional {
  return {
    id: p.id,
    name: p.name,
    businessName: p.businessName,
    specialty: p.specialty,
    description: p.description,
    experience: p.experience,
    experienceYears: p.experienceYears,
    serviceCity: p.serviceCity,
    coveredAreas: p.coveredAreas,
    priceRange: p.priceRange,
    priceMin: p.priceMin,
    priceMax: p.priceMax,
    availability: p.availability,
    verified: p.verified,
    hasPhoto: p.hasPhoto,
    rating: p.rating,
    reviewCount: p.reviewCount,
  };
}


export function toFastApiProfessional(
  p: RecommendationProfessional,
) {
  return {
    id: p.id,
    categoryId: p.categoryId,
    categoryActive: p.categoryActive,

    status: p.status,
    isPublic: p.isPublic,
    isSuspended: p.isSuspended,
    termsAccepted: p.termsAccepted,

    serviceLatitude: p.serviceLatitude,
    serviceLongitude: p.serviceLongitude,
    serviceRadiusKm: p.serviceRadiusKm,

    createdAt: p.createdAt.toISOString(),
    verifiedAt: p.verifiedAt.toISOString(),

    avg_rating: p.rating,
  };
}


export function validateRecommendationResult(
  result: FastApiRecommendation,
  candidates: RecommendationProfessional[],
  input: RecommendationRequest,
) {
  const { metadata, recommendations } = result;

  if (
    metadata.requested_limit !== input.limit ||
    metadata.search_radius_km !== input.search_radius_km ||
    metadata.returned_count !== recommendations.length ||
    metadata.candidate_count > candidates.length ||
    metadata.returned_count !== Math.min(
      metadata.candidate_count,
      input.limit,
    )
  ) {
    throw new RecommendationUnavailable();
  }

  if (
    (metadata.ranking_mode === "no_candidates") !==
    (metadata.candidate_count === 0)
  ) {
    throw new RecommendationUnavailable();
  }

  const byId = new Map(
    candidates.map(p => [p.id, p])
  );

  const seen = new Set<number>();

  let previousScore = Infinity;

  for (const [index, item] of recommendations.entries()) {
    const professional = byId.get(item.professional_id);

    if (
      !professional ||
      seen.has(item.professional_id) ||
      item.rank !== index + 1 ||
      item.score > previousScore + 1e-10
    ) {
      throw new RecommendationUnavailable();
    }

    if (
      item.personalized !==
      (metadata.ranking_mode === "hybrid")
    ) {
      throw new RecommendationUnavailable();
    }

    const actualDistance = distanceKm(
      input.latitude,
      input.longitude,
      professional.serviceLatitude,
      professional.serviceLongitude,
    );

    const tolerance = 1e-6;

    if (
      Math.abs(item.distance_km - actualDistance) > tolerance ||
      actualDistance > input.search_radius_km + tolerance ||
      actualDistance > professional.serviceRadiusKm + tolerance
    ) {
      throw new RecommendationUnavailable();
    }

    seen.add(item.professional_id);
    previousScore = item.score;
  }

  return recommendations.map(item => ({
    rank: item.rank,
    distance_km: approximateDistanceKm(item.distance_km),
    personalized: item.personalized,

    professional: publicProfessional(
      byId.get(item.professional_id)!
    ),
  }));
}


const RENDER_RECOMMENDATION_ORIGIN = "https://homefix-recommendation-ml.onrender.com";

export function isAllowedRecommendationUrl(url: string | undefined): url is string {
  if (url === RENDER_RECOMMENDATION_ORIGIN) return true;

  const port = url?.match(/^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})$/)?.[1];
  return port !== undefined && Number(port) <= 65535 && url === `http://127.0.0.1:${port}`;
}

export async function recommendProfessionals(
  clientId: number,
  input: RecommendationRequest,
) {
  const candidates = await recommendationProfessionals(
    input.category_id
  );

  if (candidates.length > 5000) {
    throw new RecommendationUnavailable();
  }

  const url = process.env.HOMEFIX_AI_URL;
  const key = process.env.HOMEFIX_AI_API_KEY;

  const isRender = url === RENDER_RECOMMENDATION_ORIGIN;
  const maxTimeout = isRender ? 75000 : 30000;
  const timeout = Number(
    process.env.HOMEFIX_AI_TIMEOUT_MS || (isRender ? maxTimeout : 5000)
  );

  if (
    !isAllowedRecommendationUrl(url) ||
    !key ||
    key.length < 32 ||
    !Number.isInteger(timeout) ||
    timeout < 100 ||
    timeout > maxTimeout
  ) {
    throw new RecommendationUnavailable();
  }

  try {
    const response = await fetch(
      `${url}/v4/recommendations`,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          "X-API-Key": key,
        },

        body: JSON.stringify({
          client_id: clientId,
          ...input,
          professionals: candidates.map(
            toFastApiProfessional
          ),
        }),

        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(timeout),
      },
    );

    if (!response.ok) {
      throw new RecommendationUnavailable();
    }

    const parsed = fastApiRecommendationSchema.safeParse(
      await response.json()
    );

    if (!parsed.success) {
      throw new RecommendationUnavailable();
    }

    const recommendations = validateRecommendationResult(
      parsed.data,
      candidates,
      input,
    );

    return {
      metadata: parsed.data.metadata,
      recommendations,
    };

  } catch {
    throw new RecommendationUnavailable();
  }
}
