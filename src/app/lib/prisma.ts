import path from "node:path";
import { PrismaClient } from "@/generated/prisma/client";

if (process.platform === "linux" && process.env.VERCEL === "1") {
  // Turbopack can resolve the generated client's directory to its parent on Vercel.
  process.env.PRISMA_QUERY_ENGINE_LIBRARY ??= path.join(
    process.cwd(),
    "src/generated/prisma/libquery_engine-rhel-openssl-3.0.x.so.node",
  );
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaSchemaVersion: string | undefined;
};

// Bump this when the generated Prisma model changes. During next dev, the
// global singleton can otherwise keep a client created from the old schema.
const prismaSchemaVersion = "20261130-integrated-homefix-v4";
const shouldReuseClient =
  process.env.NODE_ENV !== "development" ||
  globalForPrisma.prismaSchemaVersion === prismaSchemaVersion;

export const prisma = shouldReuseClient && globalForPrisma.prisma
  ? globalForPrisma.prisma
  : new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaSchemaVersion = prismaSchemaVersion;
}
