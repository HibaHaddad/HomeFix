import { getClient } from "@/app/lib/client-access";
import { prisma } from "@/app/lib/prisma";

import {
  recommendationRateLimiter,
} from "@/app/lib/recommendation-rate-limit";

import {
  hasAllowedRequestOrigin,
} from "@/lib/request-origin";

import {
  recommendationRequestSchema,
} from "@/lib/recommendation-contract";

import {
  recommendProfessionals,
  RecommendationUnavailable,
} from "@/app/lib/recommendation-service";


export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 85;


function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
    },
  });
}


export async function GET() {
  const client = await getClient();

  if (!client) {
    return json({
      error: "Connexion client requise.",
    }, 401);
  }

  try {
    const categories = await prisma.serviceCategory.findMany({
      where: {
        isActive: true,
      },
      select: {
        id: true,
        name: true,
      },
      orderBy: {
        name: "asc",
      },
    });

    return json({ categories });

  } catch {
    return json({
      error: "Impossible de charger les catégories.",
    }, 500);
  }
}


export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) {
    return json({
      error: "Origine non autorisée.",
    }, 403);
  }

  const client = await getClient();

  if (!client) {
    return json({
      error: "Connexion client requise.",
    }, 401);
  }

  const rateLimit = recommendationRateLimiter.consume(
    client.id
  );

  if (!rateLimit.allowed) {
    return Response.json({
      error:
        "Vous avez effectué trop de recherches. " +
        "Veuillez patienter avant de réessayer.",
      code: "RECOMMENDATION_RATE_LIMITED",
      retryAfter: rateLimit.retryAfter,
    }, {
      status: 429,
      headers: {
        "Cache-Control": "private, no-store",
        "Retry-After": String(rateLimit.retryAfter),
      },
    });
  }

  const contentType = request.headers.get("content-type") || "";

  if (
    contentType.split(";")[0].trim().toLowerCase() !==
    "application/json"
  ) {
    return json({
      error: "Format JSON requis.",
    }, 415);
  }

  const maxBodyBytes = 4096;

  if (
    Number(request.headers.get("content-length") || 0) >
    maxBodyBytes
  ) {
    return json({
      error: "Requête trop volumineuse.",
    }, 413);
  }

  let body: unknown;

  try {
    if (!request.body) {
      return json({
        error: "Requête invalide.",
      }, 400);
    }

    const reader = request.body.getReader();
    const decoder = new TextDecoder("utf-8", {
      fatal: true,
    });

    let text = "";
    let bytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) break;

        bytes += value.byteLength;

        if (bytes > maxBodyBytes) {
          await reader.cancel();

          return json({
            error: "Requête trop volumineuse.",
          }, 413);
        }

        text += decoder.decode(value, {
          stream: true,
        });
      }

      text += decoder.decode();

    } finally {
      reader.releaseLock();
    }

    body = JSON.parse(text);

  } catch {
    return json({
      error: "Requête JSON invalide.",
    }, 400);
  }

  const parsed = recommendationRequestSchema.safeParse(body);

  if (!parsed.success) {
    return json({
      error: "Paramètres de recommandation invalides.",
    }, 400);
  }

  try {
    const category = await prisma.serviceCategory.findFirst({
      where: {
        id: parsed.data.category_id,
        isActive: true,
      },
      select: {
        id: true,
      },
    });

    if (!category) {
      return json({
        error: "Catégorie indisponible.",
      }, 404);
    }

    const result = await recommendProfessionals(
      client.id,
      parsed.data,
    );

    const ids = result.recommendations.map(
      item => item.professional.id
    );

    const favorites = ids.length
      ? await prisma.favorite.findMany({
          where: {
            clientId: client.id,
            professionalId: {
              in: ids,
            },
          },
          select: {
            professionalId: true,
          },
        })
      : [];

    return json({
      ...result,
      favoriteIds: favorites.map(
        item => item.professionalId
      ),
    });

  } catch (error) {
    if (error instanceof RecommendationUnavailable) {
      return json({
        error:
          "Les recommandations intelligentes sont " +
          "temporairement indisponibles. " +
          "Vous pouvez toujours utiliser l’annuaire.",
        code: "RECOMMENDATION_UNAVAILABLE",
      }, 503);
    }

    console.error("[HomeFix] Recommendation request failed");

    return json({
      error: "Impossible de générer les recommandations.",
    }, 500);
  }
}
