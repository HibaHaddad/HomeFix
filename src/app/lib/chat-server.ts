import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { jwtVerify } from "jose";
import { getChatActor } from "./chat-access";
import { verifyChatToken } from "./chat-auth";
import { setChatDispatcher, userRoom, type ChatEvent } from "./chat-events";
import { chatParticipant, receipt, sendChatMessage } from "./chat-service";
import { prisma } from "./prisma";

type ChatServerOptions = { origins: ReadonlySet<string> } | { sessionSecret: string };

export function attachChatServer(http: HttpServer, options: ChatServerOptions) {
  const origins = "origins" in options ? options.origins : undefined;
  const sessionSecret = "sessionSecret" in options ? new TextEncoder().encode(options.sessionSecret) : undefined;
  const io = new Server(http, {
    maxHttpBufferSize: 32 * 1024,
    serveClient: false,
    cors: origins && { origin: [...origins], methods: ["GET", "POST"] },
    allowRequest(req, callback) {
      const origin = req.headers.origin;
      if (origins) return callback(null, Boolean(origin && origins.has(origin)));
      try {
        callback(null, !origin || (process.env.APP_ORIGIN ? origin === process.env.APP_ORIGIN : new URL(origin).host === req.headers.host));
      } catch { callback(null, false); }
    },
  });

  io.engine.on("connection_error", ({ code, req }) => {
    // Never log request headers, the query string or session identifiers.
    console.warn("[chat] Engine.IO connection_error", { code, method: req.method });
  });

  async function dispatch(events: ChatEvent[]) {
    for (const item of events) {
      if (item.event === "disconnect") {
        io.in(item.userIds.map(userRoom)).disconnectSockets(true);
        continue;
      }
      const rooms = await Promise.all([...new Set(item.userIds)].map(async (id) => {
        const room = userRoom(id);
        const sockets = io.sockets.adapter.rooms.get(room);
        if (!sockets?.size) return null;
        const actor = await getChatActor(id);
        for (const socketId of sockets) {
          const socket = io.sockets.sockets.get(socketId);
          if (socket && (socket.data.role !== actor?.role || Date.now() >= socket.data.expires)) socket.disconnect(true);
        }
        return actor ? room : null;
      }));
      const recipients = rooms.filter((room): room is string => room !== null);
      if (recipients.length) io.to(recipients).emit(item.event, item.payload);
    }
  }

  setChatDispatcher(dispatch);
  io.use(async (socket, done) => {
    try {
      let identity;
      if (sessionSecret) {
        const token = socket.request.headers.cookie?.split(";").map((v) => v.trim()).find((v) => v.startsWith("session="))?.slice(8);
        if (!token) throw new Error();
        const { payload } = await jwtVerify(token, sessionSecret, { algorithms: ["HS256"], requiredClaims: ["exp"] });
        if (typeof payload.userId !== "number" || !Number.isInteger(payload.userId) || payload.userId < 1 || payload.userId > 2147483647) throw new Error();
        identity = { userId: payload.userId, expiresAt: Number(payload.exp) * 1000 };
      } else {
        identity = await verifyChatToken(socket.handshake.auth.token, "connect");
      }
      const actor = await getChatActor(identity.userId);
      if (!actor) throw new Error();
      socket.data.userId = actor.id;
      socket.data.role = actor.role;
      socket.data.expires = identity.expiresAt;
      done();
    } catch { done(new Error("Connexion requise.")); }
  });
  io.on("connection", (socket) => {
    const userId: number = socket.data.userId;
    void socket.join(userRoom(userId));
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, socket.data.expires - Date.now()));
    if (socket.data.role === "ADMIN") {
      socket.on("disconnect", () => clearTimeout(expiry));
      return;
    }
    let budget = 0; let resetAt = Date.now();
    socket.use(async (_, nextPacket) => {
      if (Date.now() > resetAt + 10000) { budget = 0; resetAt = Date.now(); }
      if (++budget > 100 || Date.now() >= socket.data.expires) return nextPacket(new Error("Veuillez patienter ou vous reconnecter."));
      try {
        if ((await getChatActor(userId))?.role !== socket.data.role) {
          socket.disconnect(true);
          return nextPacket(new Error("Accès au chat refusé."));
        }
      } catch { return nextPacket(new Error("Vérification de l’accès indisponible.")); }
      nextPacket();
    });
    const online = (id: number) => (io.sockets.adapter.rooms.get(userRoom(id))?.size || 0) > 0;
    const presence = () => { for (const peer of io.sockets.sockets.values()) if (peer.data.peerId === userId) peer.emit("chat:presence", { userId, online: online(userId) }); };
    presence();
    type Input = { requestId: number; ids: number[]; nonce: string; text: string; latitude?: number; longitude?: number; typing?: boolean };
    function handle(event: string, action: (input: Input) => Promise<unknown>) {
      socket.on(event, async (input, ack) => {
        try { const result = await action(input); if (typeof ack === "function") ack({ ok: true, result }); }
        catch (e) { if (typeof ack === "function") ack({ ok: false, error: e instanceof Error ? e.message : "Action impossible." }); }
      });
    }
    handle("chat:open", async ({ requestId }) => {
      const generation = socket.data.generation = (socket.data.generation || 0) + 1;
      const { peerId } = await chatParticipant(userId, requestId);
      if (socket.data.generation !== generation) throw new Error("Conversation changée.");
      socket.data.activeId = requestId; socket.data.peerId = peerId;
      return { online: online(peerId), peerId, actorId: userId };
    });
    handle("chat:close", async () => { socket.data.generation = (socket.data.generation || 0) + 1; socket.data.activeId = null; socket.data.peerId = null; });
    handle("chat:pending", async () => {
      return prisma.chatMessage.findMany({ where: { senderId: { not: userId }, deliveredAt: null, request: { OR: [{ clientId: userId }, { professionalId: userId }] } }, select: { id: true, requestId: true }, orderBy: { id: "asc" }, take: 200 });
    });
    handle("chat:send", (input) => sendChatMessage(userId, input));
    handle("chat:delivered", ({ requestId, ids }) => receipt(userId, requestId, ids, false));
    handle("chat:read", async ({ requestId, ids }) => {
      if (socket.data.activeId !== requestId) throw new Error("Ouvrez la conversation.");
      await receipt(userId, requestId, ids, true);
    });
    handle("chat:typing", async ({ requestId, typing }) => {
      const { peerId } = await chatParticipant(userId, requestId);
      await dispatch([{ userIds: [peerId], event: "chat:typing", payload: { requestId, userId, typing: Boolean(typing) } }]);
    });
    socket.on("disconnect", () => { clearTimeout(expiry); presence(); });
  });
  return { io, dispatch };
}
