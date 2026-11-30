import { z } from "zod";

const databaseId = z.number()
  .int()
  .min(1)
  .max(2147483647);

export const recommendationRequestSchema = z.object({
  category_id: databaseId,

  latitude: z.number()
    .finite()
    .min(-90)
    .max(90),

  longitude: z.number()
    .finite()
    .min(-180)
    .max(180),

  search_radius_km: z.number()
    .finite()
    .min(1)
    .max(30)
    .default(15),

  limit: z.number()
    .int()
    .min(1)
    .max(20)
    .default(5),
}).strict();

export const recommendationItemSchema = z.object({
  rank: z.number().int().positive(),
  professional_id: databaseId,
  distance_km: z.number().finite().nonnegative(),
  score: z.number().finite().min(0).max(1),
  personalized: z.boolean(),
}).strict();

export const recommendationMetadataSchema = z.object({
  model_version: z.literal("V4"),

  ranking_mode: z.enum([
    "hybrid",
    "cold_start",
    "mixed_fallback",
    "no_candidates",
  ]),

  candidate_count: z.number().int().nonnegative(),
  returned_count: z.number().int().nonnegative(),

  requested_limit: z.number().int().min(1).max(20),

  search_radius_km: z.number().finite().min(1).max(30),

  radius_expanded: z.literal(false),
  can_expand_radius: z.boolean(),

  processing_time_ms: z.number().finite().nonnegative(),
}).strict();

export const fastApiRecommendationSchema = z.object({
  metadata: recommendationMetadataSchema,

  recommendations: z.array(
    recommendationItemSchema
  ).max(20),
}).strict();

export type RecommendationRequest = z.infer<
  typeof recommendationRequestSchema
>;

export type FastApiRecommendation = z.infer<
  typeof fastApiRecommendationSchema
>;
