import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";

import { prisma } from "../src/app/lib/prisma.ts";

const ROOT = process.cwd();

const DATA = path.join(ROOT, "ai-service", "data", "v4");
const EVAL = path.join(ROOT, "ai-service", "evaluation", "v4");

const SEED_PATH = path.join(DATA, "seed_payload_v4.json");
const MAPPING_PATH = path.join(DATA, "database_mapping_v4.json");
const REPORT_PATH = path.join(EVAL, "database_seed_report.json");

const SEED_VERSION = "homefix-v4-seed-001";
const EMAIL_DOMAIN = "@v4.homefix.test";
const MARKER = "[HOMEFIX-V4]";

const APPLY = process.argv.includes("--apply");

const CATEGORY_MAPPING = {
  CAT001: "plomberie",
  CAT002: "electricite",
  CAT003: "climatisation",
  CAT004: "peinture",
  CAT005: "menuiserie",
  CAT006: "nettoyage",
  CAT007: "jardinage",
  CAT008: "maconnerie",
};

function sha256(file) {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(file))
    .digest("hex");
}

function date(value, offsetMinutes = 0) {
  const result = new Date(`${value}T00:00:00.000Z`);

  assert.ok(Number.isFinite(result.getTime()));

  result.setUTCMinutes(
    result.getUTCMinutes() + offsetMinutes
  );

  return result;
}

function email(sourceId) {
  return `${sourceId.toLowerCase()}${EMAIL_DOMAIN}`;
}

function writeJson(file, value) {
  fs.writeFileSync(
    file,
    JSON.stringify(value, null, 2) + "\n",
    { encoding: "utf8", flag: "wx" }
  );
}

function chunks(values, size = 500) {
  const result = [];

  for (let i = 0; i < values.length; i += size) {
    result.push(values.slice(i, i + size));
  }

  return result;
}

async function insertMany(delegate, values) {
  let count = 0;

  for (const batch of chunks(values)) {
    const result = await delegate.createMany({
      data: batch,
    });

    count += result.count;
  }

  return count;
}

async function insertAndReturn(delegate, values, select) {
  const result = [];

  for (const batch of chunks(values)) {
    const rows = await delegate.createManyAndReturn({
      data: batch,
      select,
    });

    result.push(...rows);
  }

  return result;
}

async function counts(tx) {
  return {
    users: await tx.user.count(),
    categories: await tx.serviceCategory.count(),
    favorites: await tx.favorite.count(),
    requests: await tx.serviceRequest.count(),
    events: await tx.requestEvent.count(),
    reviews: await tx.professionalReview.count(),
    availability_slots: await tx.availabilitySlot.count(),
    bookings: await tx.booking.count(),
  };
}

async function main() {
  const uri = new URL(process.env.DATABASE_URL);

  assert.ok(
    ["localhost", "127.0.0.1"].includes(uri.hostname),
    "Only local PostgreSQL is supported"
  );

  assert.equal(uri.port, "5432");
  assert.equal(uri.pathname, "/homefix");

  const payload = JSON.parse(
    fs.readFileSync(SEED_PATH, "utf8")
  );

  const preparation = JSON.parse(
    fs.readFileSync(
      path.join(EVAL, "seed_preparation_report.json"),
      "utf8"
    )
  );

  assert.equal(payload.version, "V4");
  assert.equal(payload.synthetic, true);
  assert.equal(payload.seed_version, SEED_VERSION);

  assert.equal(
    sha256(SEED_PATH),
    preparation.payload_sha256
  );

  assert.equal(payload.clients.length, 500);
  assert.equal(payload.professionals.length, 150);
  assert.equal(payload.interactions.length, 10000);

  for (const [filename, expected] of Object.entries(
    payload.source_sha256
  )) {
    const source = path.join(
      ROOT, "ai-service", "data", "v3", filename
    );

    assert.equal(
      sha256(source),
      expected,
      `Modified V3 source: ${filename}`
    );
  }

  const db = await prisma.$queryRaw`
    SELECT current_database() AS name
  `;

  assert.equal(db[0].name, "homefix");

  const existingSeedUsers = await prisma.user.count({
    where: {
      email: { endsWith: EMAIL_DOMAIN },
    },
  });

  assert.equal(
    existingSeedUsers,
    0,
    "V4 accounts already exist. Refusing duplicate seed."
  );

  assert.ok(!fs.existsSync(MAPPING_PATH));
  assert.ok(!fs.existsSync(REPORT_PATH));

  const existingCategories =
    await prisma.serviceCategory.findMany();

  const categoryPlan = Object.entries(
    CATEGORY_MAPPING
  ).map(([sourceId, normalizedName]) => {
    const found = existingCategories.find(
      row => row.normalizedName === normalizedName
    );

    if (found) {
      assert.equal(found.isActive, true);
    } else {
      assert.equal(
        normalizedName,
        "jardinage",
        "Unexpected missing category"
      );
    }

    return {
      source_id: sourceId,
      normalized_name: normalizedName,
      database_id: found?.id ?? null,
      action: found ? "reuse" : "create",
    };
  });

  const before = await counts(prisma);

  console.log("\n=== SEED PLAN ===");

  console.log(JSON.stringify({
    database: db[0].name,
    synthetic: true,
    apply: APPLY,
    before,
    category_plan: categoryPlan,
    clients_to_create: payload.clients.length,
    professionals_to_create: payload.professionals.length,
    source_events: payload.interactions.length,
  }, null, 2));

  if (!APPLY) {
    console.log("\nDRY RUN PASSED — NO DATABASE WRITES");
    return;
  }

  const demoPassword = process.env.HOMEFIX_V4_DEMO_PASSWORD;

  assert.ok(
    typeof demoPassword === "string" &&
    demoPassword.length >= 12 &&
    Buffer.byteLength(demoPassword, "utf8") <= 72,
    "Provide a demo password of at least 12 characters"
  );

  const passwordHash = await bcrypt.hash(demoPassword, 12);

  const startedAt = Date.now();

  const result = await prisma.$transaction(async tx => {
    const actualDb = await tx.$queryRaw`
      SELECT current_database() AS name
    `;

    assert.equal(actualDb[0].name, "homefix");

    const duplicateCount = await tx.user.count({
      where: {
        email: { endsWith: EMAIL_DOMAIN },
      },
    });

    assert.equal(duplicateCount, 0);

    const originalUsers = await tx.user.findMany({
      select: { id: true, email: true },
    });

    // ========================================
    // 1. CATEGORY MAPPING
    // ========================================

    const categories = {};

    for (const [sourceId, normalizedName] of Object.entries(
      CATEGORY_MAPPING
    )) {
      let category = await tx.serviceCategory.findUnique({
        where: { normalizedName },
      });

      if (!category) {
        assert.equal(normalizedName, "jardinage");

        category = await tx.serviceCategory.create({
          data: {
            name: "Jardinage",
            normalizedName: "jardinage",
            description: "Entretien des jardins et espaces verts",
            icon: "leaf",
            aliases: ["Jardinage"],
            isActive: true,
          },
        });
      }

      assert.equal(category.isActive, true);

      categories[sourceId] = {
        id: category.id,
        name: category.name,
      };
    }

    console.log("Categories mapped:", Object.keys(categories).length);

    // ========================================
    // 2. CLIENTS
    // ========================================

    const clientRows = payload.clients.map(row => ({
      email: email(row.client_id),
      name: row.first_name,
      password: passwordHash,
      role: "CLIENT",
      status: "ACTIVE",
      isSuspended: false,
      termsAccepted: true,
      city: row.city,
      createdAt: date(row.registered_date),
    }));

    const insertedClients = await insertAndReturn(
      tx.user,
      clientRows,
      { id: true, email: true }
    );

    assert.equal(insertedClients.length, 500);

    const clientsByEmail = new Map(
      insertedClients.map(row => [row.email, row.id])
    );

    const clients = Object.fromEntries(
      payload.clients.map(row => [
        row.client_id,
        clientsByEmail.get(email(row.client_id)),
      ])
    );

    console.log("Clients inserted:", insertedClients.length);

    // ========================================
    // 3. PROFESSIONALS
    // ========================================

    const professionalRows = payload.professionals.map(row => {
      const category = categories[row.category_id];

      assert.ok(category);
      assert.equal(typeof row.approved, "boolean");

      return {
        email: email(row.professional_id),
        name: row.name,
        password: passwordHash,
        role: "PROFESSIONAL",
        status: row.approved ? "APPROVED" : "PENDING",
        isPublic: row.approved,
        isSuspended: false,
        termsAccepted: true,
        verifiedAt: row.approved
          ? date(row.registered_date)
          : null,
        categoryId: category.id,
        specialty: category.name,
        businessName: `${row.name} - ${category.name}`,
        description: "Profil de demonstration synthetique HomeFix V4.",
        city: row.city,
        serviceCity: row.city,
        coveredAreas: row.city,
        serviceLatitude: row.latitude,
        serviceLongitude: row.longitude,
        serviceRadiusKm: row.service_radius_km,
        experienceYears: row.experience_years,
        priceMin: row.hourly_rate,
        priceMax: row.hourly_rate,
        priceRange: `${row.hourly_rate} TND/h`,
        createdAt: date(row.registered_date),
      };
    });

    const insertedProfessionals = await insertAndReturn(
      tx.user,
      professionalRows,
      { id: true, email: true }
    );

    assert.equal(insertedProfessionals.length, 150);

    const professionalsByEmail = new Map(
      insertedProfessionals.map(row => [row.email, row.id])
    );

    const professionals = Object.fromEntries(
      payload.professionals.map(row => [
        row.professional_id,
        professionalsByEmail.get(email(row.professional_id)),
      ])
    );

    console.log(
      "Professionals inserted:",
      insertedProfessionals.length
    );

    // ========================================
    // 4. PREPARE SOURCE EVENTS
    // ========================================

    const favorites = [];
    const requestRows = [];
    const eventMapping = [];
    const requestSources = new Map();
    const seenFavorites = new Set();

    const sourceEvents = [...payload.interactions].sort(
      (a, b) =>
        a.interaction_date.localeCompare(b.interaction_date) ||
        a.interaction_id.localeCompare(b.interaction_id)
    );

    let duplicateFavorites = 0;

    for (const event of sourceEvents) {
      const clientId = clients[event.client_id];
      const professionalId = professionals[event.professional_id];
      const category = categories[event.category_id];

      assert.ok(Number.isInteger(clientId));
      assert.ok(Number.isInteger(professionalId));
      assert.ok(category);

      const type = event.interaction_type;

      assert.ok([
        "FAVORITE",
        "REQUEST",
        "COMPLETED",
        "REVIEW",
      ].includes(type));

      const mapping = {
        source_event_id: event.interaction_id,
        source_type: type,
        client_id: clientId,
        professional_id: professionalId,
        category_id: category.id,
        source_date: event.interaction_date,
      };

      if (type === "FAVORITE") {
        const key = `${clientId}:${professionalId}`;

        if (seenFavorites.has(key)) {
          duplicateFavorites++;

          eventMapping.push({
            ...mapping,
            included: false,
            reason: "duplicate_favorite",
          });

          continue;
        }

        seenFavorites.add(key);

        favorites.push({
          clientId,
          professionalId,
          createdAt: date(event.interaction_date, 720),
        });

        eventMapping.push({
          ...mapping,
          included: true,
          table: "Favorite",
          database_key: {
            clientId,
            professionalId,
          },
        });

        continue;
      }

      const completed = type !== "REQUEST";

      const message = `${MARKER} ${event.interaction_id}`;

      const createdAt = date(event.interaction_date, 480);
      const completedAt = date(event.interaction_date, 960);

      requestRows.push({
        clientId,
        professionalId,
        categoryId: category.id,
        category: category.name,
        kind: "INTERVENTION",
        message,
        title: `Intervention ${category.name}`,
        urgency: "NORMAL",
        address: "Adresse synthetique de demonstration",
        latitude: event.service_latitude,
        longitude: event.service_longitude,
        status: completed ? "COMPLETED" : "SENT",
        createdAt,
        updatedAt: completed ? completedAt : createdAt,
        clientConfirmedAt: completed ? completedAt : null,
      });

      requestSources.set(message, {
        event,
        mapping,
        clientId,
        professionalId,
        createdAt,
        completedAt,
        completed,
      });
    }

    // ========================================
    // 5. FAVORITES
    // ========================================

    const favoriteCount = await insertMany(
      tx.favorite,
      favorites
    );

    assert.equal(favoriteCount, favorites.length);

    console.log("Favorites inserted:", favoriteCount);
    console.log("Duplicate favorites excluded:", duplicateFavorites);

    // ========================================
    // 6. SERVICE REQUESTS
    // ========================================

    const insertedRequests = await insertAndReturn(
      tx.serviceRequest,
      requestRows,
      { id: true, message: true }
    );

    assert.equal(insertedRequests.length, 7458);

    console.log(
      "Interventions inserted:",
      insertedRequests.length
    );

    // ========================================
    // 7. REQUEST EVENTS AND REVIEWS
    // ========================================

    const requestEvents = [];
    const reviews = [];
    const reviewSources = new Map();

    for (const request of insertedRequests) {
      const source = requestSources.get(request.message);

      assert.ok(source);

      const {
        event,
        mapping,
        clientId,
        professionalId,
        createdAt,
        completedAt,
        completed,
      } = source;

      requestEvents.push({
        requestId: request.id,
        actorId: clientId,
        status: "SENT",
        description: `${MARKER} Demande creee`,
        createdAt,
      });

      if (completed) {
        requestEvents.push({
          requestId: request.id,
          actorId: professionalId,
          status: "COMPLETED",
          description: `${MARKER} Intervention terminee`,
          createdAt: completedAt,
        });
      }

      if (event.interaction_type === "REVIEW") {
        assert.ok(Number.isInteger(event.rating));
        assert.ok(event.rating >= 1 && event.rating <= 5);

        const reviewDate = date(event.interaction_date, 1080);

        reviews.push({
          professionalId,
          clientId,
          requestId: request.id,
          rating: event.rating,
          comment: "Avis synthetique de demonstration V4.",
          published: true,
          moderationStatus: "NONE",
          createdAt: reviewDate,
          updatedAt: reviewDate,
        });

        reviewSources.set(request.id, mapping);

      } else {
        eventMapping.push({
          ...mapping,
          included: true,
          table: "ServiceRequest",
          database_key: { id: request.id },
        });
      }
    }

    const eventCount = await insertMany(
      tx.requestEvent,
      requestEvents
    );

    const insertedReviews = await insertAndReturn(
      tx.professionalReview,
      reviews,
      { id: true, requestId: true }
    );

    assert.equal(insertedReviews.length, 2529);

    for (const review of insertedReviews) {
      const mapping = reviewSources.get(review.requestId);

      assert.ok(mapping);

      eventMapping.push({
        ...mapping,
        included: true,
        table: "ProfessionalReview",
        database_key: { id: review.id },
        supporting_request_id: review.requestId,
      });
    }

    console.log("Request events inserted:", eventCount);
    console.log("Reviews inserted:", insertedReviews.length);

    // ========================================
    // 8. FUTURE AVAILABILITY SLOTS
    // ========================================

    const slots = [];

    const now = new Date();

    const tomorrow = new Date(Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1
    ));

    for (const row of payload.professionals) {
      if (!row.approved) continue;

      const professionalId = professionals[row.professional_id];

      for (let day = 0; day < 14; day++) {
        for (const hour of [8, 10, 13]) {
          const startsAt = new Date(tomorrow);

          startsAt.setUTCDate(
            startsAt.getUTCDate() + day
          );

          startsAt.setUTCHours(hour, 0, 0, 0);

          const endsAt = new Date(
            startsAt.getTime() + 60 * 60 * 1000
          );

          slots.push({
            professionalId,
            startsAt,
            endsAt,
            active: true,
          });
        }
      }
    }

    const slotCount = await insertMany(
      tx.availabilitySlot,
      slots
    );

    console.log("Availability slots inserted:", slotCount);

    // ========================================
    // 9. VALIDATION BEFORE COMMIT
    // ========================================

    const after = await counts(tx);

    assert.equal(after.users - before.users, 650);
    assert.equal(after.requests - before.requests, 7458);
    assert.equal(after.reviews - before.reviews, 2529);
    assert.equal(after.favorites - before.favorites, favoriteCount);
    assert.equal(after.events - before.events, eventCount);
    assert.equal(after.availability_slots - before.availability_slots, slotCount);
    assert.equal(after.bookings, before.bookings);

    assert.equal(eventMapping.length, 10000);

    assert.equal(
      new Set(
        eventMapping.map(row => row.source_event_id)
      ).size,
      10000
    );

    const seedIds = [
      ...Object.values(clients),
      ...Object.values(professionals),
    ];

    assert.equal(new Set(seedIds).size, 650);

    const geoProfessionals = await tx.user.count({
      where: {
        id: { in: Object.values(professionals) },
        serviceLatitude: { not: null },
        serviceLongitude: { not: null },
        serviceRadiusKm: { not: null },
      },
    });

    assert.equal(geoProfessionals, 150);

    const preservedUsers = await tx.user.findMany({
      where: {
        id: {
          in: originalUsers.map(row => row.id),
        },
      },
      select: { id: true, email: true },
    });

    assert.equal(
      preservedUsers.length,
      originalUsers.length
    );

    const originalById = new Map(
      originalUsers.map(row => [row.id, row.email])
    );

    for (const user of preservedUsers) {
      assert.equal(
        user.email,
        originalById.get(user.id)
      );
    }

    eventMapping.sort(
      (a, b) =>
        a.source_event_id.localeCompare(b.source_event_id)
    );

    const mapping = {
      version: "V4",
      seed_version: SEED_VERSION,
      synthetic: true,
      database: "homefix",
      categories,
      clients,
      professionals,
      events: eventMapping,
    };

    const report = {
      stage: "17.2",
      version: "V4",
      status: "database_seed_validated",
      seed_version: SEED_VERSION,
      synthetic: true,
      database: "homefix",
      before,
      after,
      inserted: {
        clients: insertedClients.length,
        professionals: insertedProfessionals.length,
        favorites: favoriteCount,
        requests: insertedRequests.length,
        request_events: eventCount,
        reviews: insertedReviews.length,
        availability_slots: slotCount,
        bookings: 0,
      },
      source_events: 10000,
      retained_source_events: 10000 - duplicateFavorites,
      excluded_duplicate_favorites: duplicateFavorites,
      source_event_mapping_complete: true,
      original_user_ids_and_emails_preserved: true,
      geolocated_seed_professionals: geoProfessionals,
      synthetic_average_rating_copied: false,
      payment_calls_performed: false,
      training_performed: false,
      payload_sha256: sha256(SEED_PATH),
      limitations: [
        "Historical interventions are simplified simulation records.",
        "Historical bookings, quotes and invoices are not generated.",
        "Lifecycle support events are not independent ML observations.",
        "Availability slots are generated relative to the seed execution date.",
      ],
    };

    console.log("Transaction validation passed");

    return { mapping, report };

  }, {
    maxWait: 30000,
    timeout: 600000,
    isolationLevel: "Serializable",
  });

  // The database transaction has committed.

  writeJson(MAPPING_PATH, result.mapping);

  result.report.mapping_sha256 = sha256(MAPPING_PATH);

  result.report.duration_seconds =
    (Date.now() - startedAt) / 1000;

  result.report.committed_at_utc =
    new Date().toISOString();

  writeJson(REPORT_PATH, result.report);

  console.log("\n=== FINAL SEED REPORT ===");

  console.log(
    JSON.stringify(result.report, null, 2)
  );

  console.log("\nV4 POSTGRESQL SEED COMPLETED");
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
