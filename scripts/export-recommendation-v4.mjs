import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import assert from "node:assert/strict";

import { prisma } from "../src/app/lib/prisma.ts";

const DATA = path.resolve("ai-service/data/v4");
const EVAL = path.resolve("ai-service/evaluation/v4");

const mappingPath = path.join(
  DATA, "database_mapping_v4.json"
);

const seedReportPath = path.join(
  EVAL, "database_seed_report.json"
);

const outputPath = path.join(
  DATA, "postgresql_export_v4.json"
);

const reportPath = path.join(
  EVAL, "extraction_report.json"
);

function sha256(file) {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(file))
    .digest("hex");
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, value) {
  fs.writeFileSync(
    file,
    JSON.stringify(value, null, 2) + "\n",
    { encoding: "utf8", flag: "wx" }
  );
}

function reviewWeight(rating) {
  assert.ok(Number.isInteger(rating));
  assert.ok(rating >= 1 && rating <= 5);

  if (rating <= 2) return 0;
  if (rating === 3) return 1.5;

  return 3;
}

async function main() {
  const uri = new URL(process.env.DATABASE_URL);

  assert.ok(
    ["localhost", "127.0.0.1"].includes(uri.hostname)
  );

  assert.equal(uri.port, "5432");
  assert.equal(uri.pathname, "/homefix");

  assert.ok(!fs.existsSync(outputPath));
  assert.ok(!fs.existsSync(reportPath));

  const mapping = readJson(mappingPath);
  const seedReport = readJson(seedReportPath);

  assert.equal(mapping.version, "V4");
  assert.equal(mapping.synthetic, true);

  assert.equal(
    seedReport.status,
    "database_seed_validated"
  );

  assert.equal(
    sha256(mappingPath),
    seedReport.mapping_sha256
  );

  const started = Date.now();

  const result = await prisma.$transaction(async tx => {
    await tx.$executeRawUnsafe(
      "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"
    );

    const db = await tx.$queryRaw`
      SELECT current_database() AS name
    `;

    assert.equal(db[0].name, "homefix");

    const clientIds = Object.values(mapping.clients);
    const professionalIds = Object.values(
      mapping.professionals
    );

    const categoryIds = Object.values(
      mapping.categories
    ).map(row => row.id);

    // ========================================
    // 1. EXTRACT CATALOG
    // ========================================

    const clients = await tx.user.findMany({
      where: {
        id: { in: clientIds },
        role: "CLIENT",
      },
      select: {
        id: true,
        city: true,
        status: true,
        isSuspended: true,
        createdAt: true,
      },
      orderBy: { id: "asc" },
    });

    const professionals = await tx.user.findMany({
      where: {
        id: { in: professionalIds },
        role: "PROFESSIONAL",
      },
      select: {
        id: true,
        categoryId: true,
        city: true,
        serviceCity: true,
        experienceYears: true,
        priceMin: true,
        priceMax: true,
        status: true,
        isPublic: true,
        isSuspended: true,
        termsAccepted: true,
        serviceLatitude: true,
        serviceLongitude: true,
        serviceRadiusKm: true,
        createdAt: true,
        verifiedAt: true,
      },
      orderBy: { id: "asc" },
    });

    const categories = await tx.serviceCategory.findMany({
      where: {
        id: { in: categoryIds },
      },
      select: {
        id: true,
        name: true,
        normalizedName: true,
        isActive: true,
      },
      orderBy: { id: "asc" },
    });

    assert.equal(clients.length, 500);
    assert.equal(professionals.length, 150);
    assert.equal(categories.length, 8);

    const clientMap = new Map(
      clients.map(row => [row.id, row])
    );

    const professionalMap = new Map(
      professionals.map(row => [row.id, row])
    );

    // ========================================
    // 2. EXTRACT DATABASE INTERACTIONS
    // ========================================

    const favorites = await tx.favorite.findMany({
      where: {
        clientId: { in: clientIds },
        professionalId: { in: professionalIds },
      },
      select: {
        clientId: true,
        professionalId: true,
        createdAt: true,
      },
    });

    const requests = await tx.serviceRequest.findMany({
      where: {
        clientId: { in: clientIds },
        professionalId: { in: professionalIds },
        kind: "INTERVENTION",
      },
      select: {
        id: true,
        clientId: true,
        professionalId: true,
        categoryId: true,
        status: true,
        latitude: true,
        longitude: true,
        createdAt: true,
        clientConfirmedAt: true,
      },
    });

    const reviews = await tx.professionalReview.findMany({
      where: {
        clientId: { in: clientIds },
        professionalId: { in: professionalIds },
        published: true,
      },
      select: {
        id: true,
        clientId: true,
        professionalId: true,
        requestId: true,
        rating: true,
        published: true,
        createdAt: true,
      },
    });

    assert.equal(favorites.length, 2023);
    assert.equal(requests.length, 7458);
    assert.equal(reviews.length, 2529);

    const favoriteMap = new Map(
      favorites.map(row => [
        `${row.clientId}:${row.professionalId}`,
        row,
      ])
    );

    const requestMap = new Map(
      requests.map(row => [row.id, row])
    );

    const reviewMap = new Map(
      reviews.map(row => [row.id, row])
    );

    // ========================================
    // 3. RECONSTRUCT INDEPENDENT ML EVENTS
    // ========================================

    const interactions = [];
    const usedKeys = new Set();

    for (const source of mapping.events) {
      if (!source.included) continue;

      const client = clientMap.get(source.client_id);

      const professional = professionalMap.get(
        source.professional_id
      );

      assert.ok(client);
      assert.ok(professional);

      let row;
      let request = null;
      let interactionDate;
      let rating = null;
      let weight;
      let type;

      if (source.table === "Favorite") {
        const key =
          `${source.database_key.clientId}:` +
          `${source.database_key.professionalId}`;

        row = favoriteMap.get(key);

        assert.ok(row);

        type = "FAVORITE";
        weight = 1;
        interactionDate = row.createdAt;

      } else if (source.table === "ServiceRequest") {
        row = requestMap.get(source.database_key.id);

        assert.ok(row);

        request = row;

        if (row.status === "COMPLETED") {
          type = "COMPLETED";
          weight = 3;
          interactionDate = row.clientConfirmedAt;
        } else {
          assert.equal(row.status, "SENT");

          type = "REQUEST";
          weight = 2;
          interactionDate = row.createdAt;
        }

      } else if (
        source.table === "ProfessionalReview"
      ) {
        row = reviewMap.get(source.database_key.id);

        assert.ok(row);
        assert.equal(row.published, true);

        request = requestMap.get(row.requestId);

        assert.ok(request);
        assert.equal(request.status, "COMPLETED");

        type = "REVIEW";
        rating = row.rating;
        weight = reviewWeight(rating);
        interactionDate = row.createdAt;

      } else {
        throw new Error("Unexpected source table");
      }

      assert.equal(row.clientId, client.id);
      assert.equal(row.professionalId, professional.id);

      assert.equal(type, source.source_type);

      if (request) {
        assert.equal(request.clientId, client.id);
        assert.equal(
          request.professionalId,
          professional.id
        );

        assert.equal(
          request.categoryId,
          professional.categoryId
        );
      }

      assert.equal(
        professional.categoryId,
        source.category_id
      );

      assert.ok(interactionDate instanceof Date);

      assert.ok(interactionDate >= client.createdAt);
      assert.ok(
        interactionDate >= professional.createdAt
      );

      assert.equal(
        interactionDate.toISOString().slice(0, 10),
        source.source_date
      );

      const databaseKey =
        source.table + ":" +
        JSON.stringify(source.database_key);

      assert.ok(!usedKeys.has(databaseKey));

      usedKeys.add(databaseKey);

      interactions.push({
        interaction_id: source.source_event_id,
        client_id: client.id,
        professional_id: professional.id,
        category_id: professional.categoryId,
        interaction_type: type,
        weight,
        rating,
        interaction_date: interactionDate.toISOString(),

        // Favorites do not store intervention coordinates.
        service_latitude: request?.latitude ?? null,
        service_longitude: request?.longitude ?? null,

        source_table: source.table,
      });
    }

    assert.equal(interactions.length, 9481);

    interactions.sort(
      (a, b) =>
        a.interaction_date.localeCompare(
          b.interaction_date
        ) ||
        a.interaction_id.localeCompare(
          b.interaction_id
        )
    );

    const positive = interactions.filter(
      row => row.weight > 0
    ).length;

    assert.equal(positive, 9271);

    return {
      version: "V4",
      synthetic: true,
      source: "PostgreSQL",
      database: "homefix",
      seed_version: mapping.seed_version,
      clients,
      professionals,
      categories,
      interactions,
    };

  }, {
    maxWait: 10000,
    timeout: 120000,
  });

  writeJson(outputPath, result);

  const typeCounts = {};

  for (const row of result.interactions) {
    typeCounts[row.interaction_type] =
      (typeCounts[row.interaction_type] ?? 0) + 1;
  }

  const report = {
    stage: "17.3",
    version: "V4",
    status: "extraction_validated",
    synthetic: true,
    source: "PostgreSQL",
    database: "homefix",
    read_only: true,
    clients: result.clients.length,
    professionals: result.professionals.length,
    categories: result.categories.length,
    interactions: result.interactions.length,
    positive_interactions: result.interactions.filter(
      row => row.weight > 0
    ).length,
    zero_weight_interactions: result.interactions.filter(
      row => row.weight === 0
    ).length,
    geolocated_interactions: result.interactions.filter(
      row =>
        row.service_latitude !== null &&
        row.service_longitude !== null
    ).length,
    interaction_types: typeCounts,
    database_ids_used: true,
    weights_reconstructed_from_database: true,
    lifecycle_events_excluded: true,
    passwords_exported: false,
    emails_exported: false,
    export_sha256: sha256(outputPath),
    mapping_sha256: sha256(mappingPath),
    duration_seconds: (Date.now() - started) / 1000,
  };

  writeJson(reportPath, report);

  console.log(JSON.stringify(report, null, 2));

  console.log("\nV4 POSTGRESQL EXTRACTION COMPLETED");
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
