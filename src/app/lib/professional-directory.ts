import { Prisma } from "@/generated/prisma/client";
import { prisma } from "./prisma";
import type { DirectoryFilters } from "@/lib/directory-filters";
import { normalizeSearchTerm } from "@/lib/directory-filters";
import { ratingOnlyStatuses } from "./review-visibility";

export const visibleProfessional = { role: "PROFESSIONAL", status: "APPROVED", isPublic: true, termsAccepted: true, isSuspended: false } as const;
export type DirectoryProfessional = {
  id: number; name: string; businessName: string | null; specialty: string | null;
  description: string | null; experience: string | null; experienceYears: number | null;
  serviceCity: string | null; coveredAreas: string | null; priceRange: string | null;
  priceMin: number | null; priceMax: number | null; availability: string | null;
  verified: boolean; hasPhoto: boolean; rating: number | null; reviewCount: number;
};
export type DirectoryResponse = {
  favoriteIds?: number[];
  professionals: DirectoryProfessional[]; total: number; page: number; pageSize: number;
  specialties: string[]; locations: string[];
};

const base = Prisma.sql`
  WITH directory AS (
    SELECT u."id", u."name", u."businessName", c."name" AS "specialty", u."description", u."experience",
      u."experienceYears", u."serviceCity", u."coveredAreas", u."priceRange", u."priceMin", u."priceMax",
      u."availability", u."createdAt", (u."verifiedAt" IS NOT NULL) AS "verified",
      (u."profilePhotoMime" IS NOT NULL) AS "hasPhoto", CASE WHEN r."rating" IS NULL THEN NULL ELSE GREATEST(1::float8, r."rating" - COALESCE(s.penalty, 0)::float8 / 100) END AS "rating", COALESCE(r."reviewCount", 0)::int AS "reviewCount"
    FROM "User" u
    INNER JOIN "ServiceCategory" c ON c."isActive" = true AND (c.id = u."categoryId" OR (u."categoryId" IS NULL AND u."specialty" = ANY(c.aliases)))
    LEFT JOIN (
      SELECT "professionalId", AVG("rating")::float8 AS "rating", COUNT(*)::int AS "reviewCount"
      FROM "ProfessionalReview"
      WHERE "published" = true OR ("rating" IS NOT NULL AND "moderationStatus" IN (${Prisma.join(ratingOnlyStatuses)}))
      GROUP BY "professionalId"
    ) r ON r."professionalId" = u."id"
    LEFT JOIN (SELECT "professionalId", SUM("ratingHundredths") AS penalty FROM "ProfessionalSanction" WHERE status = 'APPLIED' GROUP BY "professionalId") s ON s."professionalId" = u."id"
    WHERE u."role" = 'PROFESSIONAL' AND u."status" = 'APPROVED' AND u."isSuspended" = false AND u."isPublic" = true AND u."termsAccepted" = true
  )`;

const cardColumns = Prisma.sql`"id", "name", "businessName", "specialty", "description", "experience", "experienceYears",
  "serviceCity", "coveredAreas", "priceRange", "priceMin", "priceMax", "availability", "verified", "hasPhoto", "rating", "reviewCount"`;

export async function favoriteProfessionals(clientId: number) {
  const favorites = await prisma.favorite.findMany({ where: { clientId }, select: { professionalId: true }, orderBy: { createdAt: "desc" }, take: 100 });
  if (!favorites.length) return [];
  const professionals = await prisma.$queryRaw<DirectoryProfessional[]>(Prisma.sql`
    ${base} SELECT ${cardColumns} FROM directory WHERE "id" IN (${Prisma.join(favorites.map((favorite) => favorite.professionalId))})`);
  const byId = new Map(professionals.map((professional) => [professional.id, professional]));
  return favorites.map(({ professionalId }) => ({ professionalId, professional: byId.get(professionalId) ?? null }));
}

export async function searchProfessionals(filters: DirectoryFilters): Promise<DirectoryResponse> {
  const conditions: Prisma.Sql[] = [Prisma.sql`true`];
  const pattern = (value: string) => `%${value.replace(/[\\%_]/g, "\\$&")}%`;
  for (const word of filters.q.split(/\s+/).filter(Boolean)) {
    conditions.push(Prisma.sql`translate(lower(concat_ws(' ', "name", "businessName", "specialty", "description")), 'àâäéèêëîïôöùûüç', 'aaaeeeeiioouuuc') LIKE ${pattern(normalizeSearchTerm(word))}`);
  }
  if (filters.specialty) conditions.push(Prisma.sql`"specialty" ILIKE ${pattern(filters.specialty)}`);
  if (filters.location) conditions.push(Prisma.sql`concat_ws(' ', "serviceCity", "coveredAreas") ILIKE ${pattern(filters.location)}`);
  if (filters.minExperience !== null) conditions.push(Prisma.sql`"experienceYears" >= ${filters.minExperience}`);
  if (filters.maxExperience !== null) conditions.push(Prisma.sql`"experienceYears" <= ${filters.maxExperience}`);
  if (filters.minRating !== null) conditions.push(Prisma.sql`"rating" >= ${filters.minRating}`);
  if (filters.minPrice !== null) conditions.push(Prisma.sql`COALESCE("priceMax", "priceMin") >= ${filters.minPrice}`);
  if (filters.maxPrice !== null) conditions.push(Prisma.sql`"priceMin" <= ${filters.maxPrice}`);
  if (filters.availability) conditions.push(Prisma.sql`"availability" = ${filters.availability}`);
  if (filters.verified) conditions.push(Prisma.sql`"verified" = true`);
  const order = {
    recent: Prisma.sql`"createdAt" DESC`, rating: Prisma.sql`"rating" DESC NULLS LAST`,
    experience: Prisma.sql`"experienceYears" DESC NULLS LAST`,
    price_asc: Prisma.sql`"priceMin" ASC NULLS LAST`, price_desc: Prisma.sql`"priceMin" DESC NULLS LAST`,
  }[filters.sort] ?? Prisma.sql`"createdAt" DESC`;
  const where = Prisma.join(conditions, " AND ");
  const pageSize = 9;
  return prisma.$transaction(async (tx) => {
    const counts = await tx.$queryRaw<{ total: number }[]>(Prisma.sql`${base} SELECT COUNT(*)::int AS total FROM directory WHERE ${where}`);
    const total = counts[0].total;
    const page = Math.min(filters.page, Math.max(1, Math.ceil(total / pageSize)));
    const professionals = await tx.$queryRaw<DirectoryProfessional[]>(Prisma.sql`
      ${base} SELECT ${cardColumns}
      FROM directory WHERE ${where} ORDER BY ${order}, "id" DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
    const facets = await tx.$queryRaw<{ specialties: string[]; locations: string[] }[]>(Prisma.sql`
      ${base} SELECT
      ARRAY(SELECT name FROM "ServiceCategory" WHERE "isActive" = true ORDER BY name) AS specialties,
      ARRAY(SELECT DISTINCT "serviceCity" FROM directory WHERE "serviceCity" IS NOT NULL AND "serviceCity" <> '' ORDER BY "serviceCity") AS locations`);
    return { professionals, total, page, pageSize,
      specialties: facets[0].specialties, locations: facets[0].locations,
    };
  }, { isolationLevel: "RepeatableRead" });
}


/**
 * Internal recommendation candidates.
 *
 * Geographic service areas must never be returned
 * directly to the browser.
 */
export type RecommendationProfessional =
  DirectoryProfessional & {
    categoryId: number;
    categoryActive: boolean;

    status: string;
    isPublic: boolean;
    isSuspended: boolean;
    termsAccepted: boolean;

    serviceLatitude: number;
    serviceLongitude: number;
    serviceRadiusKm: number;

    createdAt: Date;
    verifiedAt: Date;
  };

export async function recommendationProfessionals(
  categoryId: number
): Promise<RecommendationProfessional[]> {

  return prisma.$queryRaw<RecommendationProfessional[]>(
    Prisma.sql`
      ${base}
      SELECT
        d."id",
        d."name",
        d."businessName",
        d."specialty",
        d."description",
        d."experience",
        d."experienceYears",
        d."serviceCity",
        d."coveredAreas",
        d."priceRange",
        d."priceMin",
        d."priceMax",
        d."availability",
        d."verified",
        d."hasPhoto",
        d."rating",
        d."reviewCount",

        u."categoryId",
        c."isActive" AS "categoryActive",

        u."status",
        u."isPublic",
        u."isSuspended",
        u."termsAccepted",

        u."serviceLatitude",
        u."serviceLongitude",
        u."serviceRadiusKm",

        u."createdAt",
        u."verifiedAt"

      FROM directory d

      INNER JOIN "User" u
        ON u."id" = d."id"

      INNER JOIN "ServiceCategory" c
        ON c."id" = u."categoryId"

      WHERE
        u."categoryId" = ${categoryId}
        AND c."isActive" = true
        AND u."verifiedAt" IS NOT NULL
        AND u."verifiedAt" <= CURRENT_TIMESTAMP
        AND u."createdAt" <= CURRENT_TIMESTAMP

        AND u."serviceLatitude" IS NOT NULL
        AND u."serviceLongitude" IS NOT NULL
        AND u."serviceRadiusKm" IS NOT NULL

      ORDER BY d."id"
      LIMIT 5001
    `
  );
}
