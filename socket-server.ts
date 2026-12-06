import { loadEnvConfig } from "@next/env";
import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { chatSecret, verifyChatToken } from "./src/app/lib/chat-auth";
import { isChatEventBatch, relayBodyLimit, relayPath } from "./src/app/lib/chat-events";

class PayloadTooLarge extends Error {}

async function readBody(request: IncomingMessage, limit: number) {
  if (Number(request.headers["content-length"] || 0) > limit) throw new PayloadTooLarge();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new PayloadTooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

function json(response: ServerResponse, status: number, body: object) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
}

async function main() {
  loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
  const tokenSecret = chatSecret("CHAT_TOKEN_SECRET");
  const relaySecret = chatSecret("CHAT_RELAY_SECRET");
  if (tokenSecret === relaySecret || [tokenSecret, relaySecret].includes(process.env.JWT_SECRET || "")) {
    throw new Error("Chat secrets must be distinct from each other and from JWT_SECRET");
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const origins = new Set((process.env.CHAT_ALLOWED_ORIGINS || "").split(",").map((origin) => origin.trim()).filter(Boolean));
  if (!origins.size || [...origins].some((origin) => {
    const url = new URL(origin);
    return url.origin !== origin || (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)));
  })) throw new Error("CHAT_ALLOWED_ORIGINS must contain exact HTTPS origins or HTTP loopback origins");

  const [{ prisma }, { attachChatServer }, { getChatActor }, { uploadAttachment, attachmentBodyLimit }] = await Promise.all([
    import("./src/app/lib/prisma"), import("./src/app/lib/chat-server"),
    import("./src/app/lib/chat-access"), import("./src/app/lib/chat-attachments"),
  ]);
  const expected = Buffer.from(`Bearer ${relaySecret}`);
  let activeUploads = 0;

  async function handle(request: IncomingMessage, response: ServerResponse) {
    if (request.url === "/health" && request.method === "GET") return json(response, 200, { status: "ok" });
    if (request.url === relayPath && request.method === "POST") {
      const actual = Buffer.from(request.headers.authorization || "");
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return json(response, 401, { error: "Unauthorized" });
      if (request.headers["content-type"] !== "application/json") return json(response, 415, { error: "JSON required" });
      const body = await readBody(request, relayBodyLimit);
      let events: unknown;
      try { events = JSON.parse(body.toString("utf8")); } catch { return json(response, 400, { error: "Invalid JSON" }); }
      if (!isChatEventBatch(events)) return json(response, 400, { error: "Invalid chat events" });
      await dispatch(events);
      response.writeHead(204).end();
      return;
    }
    if (request.url === "/chat/attachments") {
      const origin = request.headers.origin;
      if (!origin || !origins.has(origin)) return json(response, 403, { error: "Origine non autorisée." });
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Vary", "Origin");
      if (request.method === "OPTIONS") {
        response.writeHead(204, { "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Authorization, Content-Type" }).end();
        return;
      }
      if (request.method !== "POST") return json(response, 405, { error: "Méthode non autorisée." });
      const authorization = request.headers.authorization;
      const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
      const identity = await verifyChatToken(token, "upload").catch(() => null);
      if (!identity) return json(response, 401, { error: "Connexion requise." });
      const actor = await getChatActor(identity.userId);
      if (!actor || actor.role === "ADMIN") return json(response, 403, { error: "Accès au chat refusé." });
      const contentType = request.headers["content-type"];
      if (!contentType?.startsWith("multipart/form-data;")) return json(response, 415, { error: "Formulaire requis." });
      if (activeUploads >= 3) return json(response, 503, { error: "Réessayez dans un instant." });
      activeUploads++;
      try {
        const buffer = await readBody(request, attachmentBodyLimit);
        if (identity.expiresAt <= Date.now()) return json(response, 401, { error: "Session expirée." });
        const message = new Request("http://localhost/chat/attachments", { method: "POST",
          headers: { "Content-Type": contentType }, body: new Uint8Array(buffer) });
        const result = await uploadAttachment(message, actor.id, true);
        response.writeHead(result.status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        response.end(await result.text());
      } finally { activeUploads--; }
      return;
    }
    json(response, 404, { error: "Not found" });
  }

  const http = createServer({ requestTimeout: 60_000 }, (request, response) => {
    void handle(request, response).catch((error: unknown) => {
      if (error instanceof PayloadTooLarge) {
        response.setHeader("Connection", "close");
        return json(response, 413, { error: "Requête trop volumineuse." });
      }
      console.warn("HomeFix chat HTTP request failed");
      if (!response.headersSent) json(response, 503, { error: "Service indisponible." });
      else response.end();
    });
  });
  const { io, dispatch } = attachChatServer(http, { origins });

  const port = Number(process.env.PORT || 4000);
  http.listen(port, "0.0.0.0", () => console.log(`HomeFix Socket.IO listening on port ${port}`));
  const stop = () => { void io.close().finally(() => prisma.$disconnect()).finally(() => process.exit(0)); };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Socket server startup failed"); process.exit(1); });
