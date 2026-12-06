import { loadEnvConfig } from "@next/env";
import { defineConfig } from "prisma/config";

loadEnvConfig(process.cwd(), process.env.NODE_ENV === "development");

const directUrl = process.env.DATABASE_URL_UNPOOLED;
const config = {
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
};

export default defineConfig(directUrl
  ? { ...config, engine: "classic", datasource: { url: directUrl } }
  : config);
