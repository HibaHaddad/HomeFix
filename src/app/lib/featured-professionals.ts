import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { visibleProfessional } from "./professional-directory";
import { prisma } from "./prisma";

export type FeaturedProfessional = {
  id: number;
  name: string;
  specialty: string;
  serviceCity: string | null;
  completed: number;
  hasPhoto: boolean;
};

const visibility = visibleProfessional;
const featuredRanking = Prisma.sql`
    WITH candidates AS (
      SELECT u.id, COALESCE(NULLIF(TRIM(u."businessName"), ''), u.name) AS name,
        u."serviceCity", category.id AS "specialtyId", category.name AS specialty, category.aliases
      FROM "User" u
      JOIN "ServiceCategory" category ON category."isActive" AND (
        category.id = u."categoryId"
        OR (u."categoryId" IS NULL AND (u.specialty = category.name OR u.specialty = ANY(category.aliases)))
      )
      WHERE u.role = ${visibility.role} AND u.status = ${visibility.status}
        AND u."isPublic" = ${visibility.isPublic} AND u."termsAccepted" = ${visibility.termsAccepted}
        AND u."isSuspended" = ${visibility.isSuspended}
    ), completed AS (
      SELECT r.id, c.id AS "professionalId", c."specialtyId"
      FROM candidates c
      JOIN "ServiceRequest" r ON r."professionalId" = c.id
      WHERE r.status = 'COMPLETED' AND r.kind <> 'MESSAGE' AND (
        r."categoryId" = c."specialtyId"
        OR (r."categoryId" IS NULL AND (r.category = c.specialty OR r.category = ANY(c.aliases)))
      )
    ), paymentTotals AS (
      SELECT r."professionalId", r."specialtyId", SUM(
        CASE WHEN a."paymentId" IS NOT NULL THEN a."professionalMillimes" - a."refundedProfessionalMillimes"
          WHEN p.status = 'REFUNDED' THEN 0 ELSE p."amountMillimes" END
      ) AS net
      FROM completed r
      JOIN "Quote" q ON q."requestId" = r.id
      JOIN "ClientInvoice" i ON i."quoteId" = q.id
      JOIN "CheckoutPayment" p ON p."invoiceId" = i.id
      LEFT JOIN "PaymentAllocation" a ON a."paymentId" = p.id
      WHERE p.livemode = false AND p."paymentIntentId" IS NOT NULL
        AND p.status IN ('SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED')
      GROUP BY r."professionalId", r."specialtyId"
    ), deductions AS (
      SELECT r."professionalId", r."specialtyId", SUM(s."amountMillimes") AS total
      FROM completed r
      JOIN "ProfessionalSanction" s ON s."requestId" = r.id AND s."professionalId" = r."professionalId"
      WHERE s.status = 'APPLIED' AND s."appliedAt" IS NOT NULL AND s."amountMillimes" > 0
      GROUP BY r."professionalId", r."specialtyId"
    ), activity AS (
      SELECT "professionalId", "specialtyId", COUNT(*)::int AS completed
      FROM completed
      GROUP BY "professionalId", "specialtyId"
    ), metrics AS (
      SELECT c.id, c.name, c."serviceCity", c."specialtyId", c.specialty, COALESCE(a.completed, 0) AS completed,
        COALESCE(p.net, 0) - COALESCE(d.total, 0) AS net
      FROM candidates c
      LEFT JOIN activity a ON a."professionalId" = c.id AND a."specialtyId" = c."specialtyId"
      LEFT JOIN paymentTotals p ON p."professionalId" = c.id AND p."specialtyId" = c."specialtyId"
      LEFT JOIN deductions d ON d."professionalId" = c.id AND d."specialtyId" = c."specialtyId"
      -- Only use inactive candidates as a fallback, preserving existing ranks even for negative net earnings.
      WHERE a.completed IS NOT NULL OR NOT EXISTS (
        SELECT 1 FROM activity other WHERE other."specialtyId" = c."specialtyId"
      )
    ), ranks AS (
      SELECT *,
        DENSE_RANK() OVER (PARTITION BY "specialtyId" ORDER BY completed DESC) +
        DENSE_RANK() OVER (PARTITION BY "specialtyId" ORDER BY net DESC) AS score
      FROM metrics
    ), winners AS (
      SELECT DISTINCT ON ("specialtyId") id, name, specialty, "serviceCity", completed
      FROM ranks
      ORDER BY "specialtyId", score, completed DESC, net DESC, id
    )
`;

export function featuredProfessionals(db: Pick<Prisma.TransactionClient, "$queryRaw"> = prisma) {
  return db.$queryRaw<FeaturedProfessional[]>(Prisma.sql`
    ${featuredRanking}
    SELECT w.id, w.name, w.specialty, w."serviceCity", w.completed,
      (u."profilePhoto" IS NOT NULL AND u."profilePhotoMime" IN ('image/jpeg', 'image/png', 'image/webp')) IS TRUE AS "hasPhoto"
    FROM winners w JOIN "User" u ON u.id = w.id
    ORDER BY w.specialty, w.id
  `);
}

export async function featuredProfessionalPhoto(id: number, db: Pick<Prisma.TransactionClient, "$queryRaw"> = prisma) {
  const [photo] = await db.$queryRaw<{ bytes: Uint8Array; mime: string }[]>(Prisma.sql`
    ${featuredRanking}
    SELECT u."profilePhoto" AS bytes, u."profilePhotoMime" AS mime
    FROM "User" u
    WHERE u.id = ${id} AND EXISTS (SELECT 1 FROM winners w WHERE w.id = u.id)
      AND u."profilePhoto" IS NOT NULL AND u."profilePhotoMime" IN ('image/jpeg', 'image/png', 'image/webp')
  `);
  return photo;
}
