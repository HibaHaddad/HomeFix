import fs from "node:fs";
import assert from "node:assert/strict";

import { prisma } from "../src/app/lib/prisma.ts";

function print(value) {
  console.log(JSON.stringify(
    value,
    (_, item) =>
      typeof item === "bigint"
        ? item.toString()
        : item,
    2
  ));
}

async function main() {
  const uri = new URL(process.env.DATABASE_URL);

  assert.ok(
    ["localhost", "127.0.0.1"].includes(uri.hostname)
  );

  assert.equal(uri.port, "5432");
  assert.equal(uri.pathname, "/homefix");

  assert.ok(!fs.existsSync(
    "ai-service/data/v4/database_mapping_v4.json"
  ));

  assert.ok(!fs.existsSync(
    "ai-service/evaluation/v4/database_seed_report.json"
  ));

  const result = await prisma.$transaction(async tx => {
    const db = await tx.$queryRaw`
      SELECT current_database() AS name
    `;

    assert.equal(db[0].name, "homefix");

    // Prevent concurrent user insertions during repair.

    await tx.$executeRawUnsafe(
      'LOCK TABLE public."User" IN ACCESS EXCLUSIVE MODE'
    );

    // ========================================
    // 1. VERIFY FAILED SEED ROLLBACK
    // ========================================

    const counts = {
      users: await tx.user.count(),
      categories: await tx.serviceCategory.count(),
      favorites: await tx.favorite.count(),
      requests: await tx.serviceRequest.count(),
      events: await tx.requestEvent.count(),
      reviews: await tx.professionalReview.count(),
      availability_slots: await tx.availabilitySlot.count(),
      bookings: await tx.booking.count(),
    };

    const seedUsers = await tx.user.count({
      where: {
        email: {
          endsWith: "@v4.homefix.test",
        },
      },
    });

    const jardinage = await tx.serviceCategory.count({
      where: {
        normalizedName: "jardinage",
      },
    });

    console.log("\n=== ROLLBACK VERIFICATION ===");

    print({
      counts,
      seed_users: seedUsers,
      jardinage_categories: jardinage,
    });

    assert.deepEqual(counts, {
      users: 3,
      categories: 13,
      favorites: 0,
      requests: 0,
      events: 0,
      reviews: 0,
      availability_slots: 0,
      bookings: 0,
    });

    assert.equal(seedUsers, 0);
    assert.equal(jardinage, 0);

    console.log("Seed rollback verified");

    // ========================================
    // 2. INSPECT USER SEQUENCE
    // ========================================

    const sequence = await tx.$queryRaw`
      SELECT pg_get_serial_sequence(
        'public."User"',
        'id'
      ) AS name
    `;

    const sequenceName = sequence[0].name;

    assert.equal(
      sequenceName,
      'public."User_id_seq"'
    );

    const users = await tx.user.findMany({
      select: {
        id: true,
        role: true,
        status: true,
      },
      orderBy: {
        id: "asc",
      },
    });

    const maximum = await tx.$queryRaw`
      SELECT COALESCE(MAX(id), 0)::bigint AS max_id
      FROM public."User"
    `;

    const maxId = maximum[0].max_id;

    const parameters = await tx.$queryRaw`
      SELECT
        increment_by,
        cache_size,
        cycle
      FROM pg_sequences
      WHERE schemaname = 'public'
        AND sequencename = 'User_id_seq'
    `;

    assert.equal(parameters.length, 1);
    assert.equal(parameters[0].increment_by, 1n);
    assert.equal(parameters[0].cache_size, 1n);
    assert.equal(parameters[0].cycle, false);

    const before = await tx.$queryRaw`
      SELECT last_value, is_called
      FROM public."User_id_seq"
    `;

    const nextBefore =
      before[0].last_value +
      (before[0].is_called ? 1n : 0n);

    console.log("\n=== SEQUENCE BEFORE ===");

    print({
      users,
      sequence: sequenceName,
      max_id: maxId,
      last_value: before[0].last_value,
      is_called: before[0].is_called,
      next_expected_id: nextBefore,
      collision_risk: nextBefore <= maxId,
    });

    // ========================================
    // 3. REPAIR ONLY IF REQUIRED
    // ========================================

    let repaired = false;

    if (nextBefore <= maxId) {
      await tx.$queryRaw`
        SELECT setval(
          ${sequenceName}::regclass,
          ${maxId}::bigint,
          true
        ) AS value
      `;

      repaired = true;

      console.log("User sequence synchronized");

    } else {
      console.log(
        "Sequence already safe. No repair required."
      );
    }

    // ========================================
    // 4. FINAL VALIDATION
    // ========================================

    const after = await tx.$queryRaw`
      SELECT last_value, is_called
      FROM public."User_id_seq"
    `;

    const nextAfter =
      after[0].last_value +
      (after[0].is_called ? 1n : 0n);

    assert.ok(nextAfter > maxId);
    assert.ok(
      after[0].last_value >= before[0].last_value
    );

    const preservedUsers = await tx.user.findMany({
      select: {
        id: true,
        role: true,
        status: true,
      },
      orderBy: {
        id: "asc",
      },
    });

    assert.deepEqual(preservedUsers, users);

    return {
      stage: "17.2",
      status: "seed_retry_ready",
      database: "homefix",
      rollback_verified: true,
      original_users_preserved: true,
      sequence_repaired: repaired,
      sequence_name: sequenceName,
      max_existing_user_id: maxId,
      next_id_before: nextBefore,
      next_id_after: nextAfter,
      sequence_collision_risk: false,
      user_rows_modified: false,
      ready_to_retry_seed: true,
    };

  }, {
    maxWait: 10000,
    timeout: 30000,
  });

  console.log("\n=== FINAL SEQUENCE REPORT ===");

  print(result);

  console.log("\nV4 SEED RETRY READY");
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
