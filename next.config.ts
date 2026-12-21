import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function nextConfig(phase: string): NextConfig {
  return {
    reactCompiler: true,
    outputFileTracingIncludes: {
      // Prisma resolves its native engine at runtime from the generated client directory.
      "/*": ["./src/generated/prisma/*query_engine-*.node"],
      "/api/admin/contrats/*/pdf": ["./assets/fonts/*.ttf"],
      "/api/admin/payments/*/recu": ["./assets/fonts/*.ttf"],
      "/api/client/factures/*/pdf": ["./assets/fonts/*.ttf"],
      "/api/professionnel/paiements/*/recu": ["./assets/fonts/*.ttf"],
      "/api/professionnel/contrats/signature": ["./assets/fonts/*.ttf"],
      "/api/professionnel/contrats/*/pdf": ["./assets/fonts/*.ttf"],
    },
    // A production build must never clean files used by the running dev server.
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next",
  };
}
