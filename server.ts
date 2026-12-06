import { loadEnvConfig, updateInitialEnv } from "@next/env";
import { createServer } from "node:http";
import next from "next";

async function main() {
  const dev = !process.argv.includes("--production");
  Object.assign(process.env, { NODE_ENV: dev ? "development" : "production" });
  loadEnvConfig(process.cwd(), dev);
  const sessionSecret = process.env.JWT_SECRET;
  if (!sessionSecret) throw new Error("JWT_SECRET is not set");
  const [{ prisma }, { attachChatServer }] = await Promise.all([
    import("./src/app/lib/prisma"),
    import("./src/app/lib/chat-server"),
  ]);
  const hostname = process.env.HOSTNAME || "0.0.0.0";
  const port = Number(process.env.PORT || 3000);
  const http = createServer();
  const app = next({ dev, hostname, port, httpServer: http });
  await app.prepare();
  // Keep Next's dev marker when its file watcher reloads the environment.
  if (dev) updateInitialEnv({ __NEXT_DEV_SERVER: process.env.__NEXT_DEV_SERVER });
  http.on("request", app.getRequestHandler());
  const { io } = attachChatServer(http, { sessionSecret });
  http.listen(port, hostname, () => console.log(`HomeFix: http://localhost:${port}`));
  const stop = () => { io.close(); http.close(); void prisma.$disconnect().finally(() => process.exit(0)); };
  process.on("SIGTERM", stop); process.on("SIGINT", stop);
}
main().catch((error) => { console.error(error); process.exit(1); });
