import assert from "node:assert/strict";
import { test } from "node:test";
import { once } from "node:events";
import { SignJWT } from "jose";
import { io } from "socket.io-client";
import { prisma } from "../src/app/lib/prisma.ts";
import { acceptCurrentContract } from "./helpers/accept-current-contract.mjs";

const base = process.env.DIRECTORY_TEST_URL || "http://localhost:3000";
const socketUrl = process.env.SOCKET_TEST_URL || base;
const split = socketUrl !== base;
test("real Socket.IO: authentication, privacy, two-way messages, receipts, photos, GPS, reconnect and deduplication", { timeout: 120000 }, async () => {
  assert.ok(process.env.DATABASE_URL, "Set DATABASE_URL to the isolated test database before running this suite");
  const ids = [], sockets = [];
  async function user(role) {
    const user = await prisma.user.create({ data: { name: "Realtime fixture", email: `chat-${crypto.randomUUID()}@example.invalid`, password: "not-a-login", role, status: role === "CLIENT" ? "ACTIVE" : "APPROVED", termsAccepted: true } });
    ids.push(user.id);
    const token = await new SignJWT({ userId: user.id }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("5m").sign(new TextEncoder().encode(process.env.JWT_SECRET));
    return { ...user, cookie: `session=${token}` };
  }
  async function token(user, purpose = "connect") {
    const response = await fetch(`${base}/api/chat/socket-token?purpose=${purpose}`, {
      method: "POST", headers: { Cookie: user.cookie, Origin: base },
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    return (await response.json()).token;
  }
  async function connect(user) {
    const socket = io(socketUrl, { autoConnect: false, transports: ["websocket"], reconnection: false,
      extraHeaders: split ? { Origin: base } : { Cookie: user.cookie, Origin: base },
      auth: split ? (done) => void token(user).then((token) => done({ token }), () => done({})) : undefined });
    sockets.push(socket);
    await new Promise((resolve, reject) => {
      socket.once("connect", resolve); socket.once("connect_error", reject); socket.connect();
    });
    return socket;
  }
  const command = (socket, event, data) => socket.timeout(10000).emitWithAck(event, data);
  async function open(client, professionalId) {
    const response = await fetch(`${base}/api/client/espace`, { method: "POST", headers: { Cookie: client.cookie, Origin: base, "Content-Type": "application/json" }, body: JSON.stringify({ action: "conversation.open", professionalId }) });
    assert.equal(response.status, 200); return (await response.json()).id;
  }
  try {
    const client = await user("CLIENT"), pro = await user("PROFESSIONAL"), stranger = await user("CLIENT");
    if (split) {
      const beforeSignature = await fetch(`${base}/api/chat/socket-token`, { method: "POST", headers: { Cookie: pro.cookie, Origin: base } });
      assert.equal(beforeSignature.status, 403);
    }
    await acceptCurrentContract(prisma, base, { Cookie: pro.cookie });
    const thread = await open(client, pro.id);
    assert.deepEqual(await Promise.all([open(client, pro.id), open(client, pro.id)]), [thread, thread]);
    const a = await connect(client), b = await connect(pro), c = await connect(stranger);
    const unauth = io(socketUrl, { autoConnect: false, reconnection: false, extraHeaders: { Origin: base } }); sockets.push(unauth);
    const denied = once(unauth, "connect_error"); unauth.connect(); await denied;
    if (split) {
      assert.equal((await fetch(`${socketUrl}/health`)).status, 200);
      assert.equal((await fetch(`${base}/api/chat/socket-token`, { method: "POST" })).status, 401);
      assert.equal((await fetch(`${base}/api/chat/socket-token`, { method: "POST", headers: { Origin: "https://untrusted.example", Cookie: client.cookie } })).status, 403);
      assert.equal((await fetch(`${socketUrl}/internal/chat-events`, { method: "POST" })).status, 401);
      assert.equal((await fetch(`${socketUrl}/chat/attachments`, { method: "POST", headers: { Origin: base, Authorization: `Bearer ${await token(client)}` } })).status, 401);
    }
    assert.equal((await command(c, "chat:open", { requestId: thread })).ok, false);
    assert.equal((await command(a, "chat:open", { requestId: thread })).result.online, true);
    const invalidRead = await command(b, "chat:read", { requestId: thread, ids: [1] }); assert.equal(invalidRead.ok, false);
    assert.equal((await command(b, "chat:open", { requestId: thread })).ok, true);
    const incoming = once(b, "chat:message");
    const input = { requestId: thread, nonce: crypto.randomUUID(), text: "Bonjour, une fuite sous mon évier." };
    const sent = await command(a, "chat:send", input); assert.equal(sent.ok, true);
    const [message] = await incoming; assert.equal(message.id, sent.result.id); assert.equal(message.readAt, null); assert.equal(message.deliveredAt, null);
    assert.equal((await command(a, "chat:send", input)).result.id, message.id);
    assert.equal(await prisma.chatMessage.count({ where: { requestId: thread, text: input.text } }), 1);
    assert.equal((await command(c, "chat:send", { ...input, nonce: crypto.randomUUID() })).ok, false);
    const deliveredEvent = once(a, "chat:receipts");
    await command(b, "chat:delivered", { requestId: thread, ids: [message.id] });
    assert.ok((await deliveredEvent)[0].messages[0].deliveredAt);
    let stored = await prisma.chatMessage.findUniqueOrThrow({ where: { id: message.id } }); assert.ok(stored.deliveredAt); assert.equal(stored.readAt, null);
    const readEvent = once(a, "chat:receipts");
    await command(b, "chat:read", { requestId: thread, ids: [message.id] });
    assert.ok((await readEvent)[0].messages[0].readAt);
    stored = await prisma.chatMessage.findUniqueOrThrow({ where: { id: message.id } }); assert.ok(stored.readAt);
    const reply = once(a, "chat:message");
    assert.equal((await command(b, "chat:send", { requestId: thread, nonce: crypto.randomUUID(), text: "Bonjour, pouvez-vous envoyer une photo ?" })).ok, true); await reply;
    const typing = once(b, "chat:typing"); await command(a, "chat:typing", { requestId: thread, typing: true }); assert.equal((await typing)[0].typing, true);
    const gps = await command(a, "chat:send", { requestId: thread, nonce: crypto.randomUUID(), text: "Ma position", latitude: 36.8065, longitude: 10.1815 }); assert.equal(gps.result.latitude, 36.8065);
    assert.equal((await command(a, "chat:send", { requestId: thread, nonce: crypto.randomUUID(), text: "GPS invalide", latitude: 200, longitude: 0 })).ok, false);
    const nonce = crypto.randomUUID(); const form = new FormData(); form.set("requestId", String(thread)); form.set("chat", "true"); form.set("nonce", nonce);
    form.set("file", new Blob([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aH1kAAAAASUVORK5CYII=", "base64")], { type: "image/png" }), "probleme.png");
    const photoEvent = once(b, "chat:message");
    const upload = await fetch(`${base}/api/client/fichiers`, { method: "POST", headers: { Cookie: client.cookie, Origin: base }, body: form }); assert.equal(upload.status, 201);
    const photo = await upload.json(); assert.equal((await photoEvent)[0].attachments[0].id, photo.id);
    if (split) {
      const photoSize = 8 * 1024 * 1024;
      const originalFile = form.get("file");
      const png = new Uint8Array(photoSize);
      png.set([137, 80, 78, 71, 13, 10, 26, 10]);
      form.set("nonce", crypto.randomUUID());
      form.set("file", new Blob([png], { type: "image/png" }), "grand.png");
      const largeEvent = once(b, "chat:message");
      const large = await fetch(`${socketUrl}/chat/attachments`, { method: "POST",
        headers: { Origin: base, Authorization: `Bearer ${await token(client, "upload")}` }, body: form });
      assert.equal(large.status, 201);
      const largeId = (await large.json()).id;
      assert.equal((await largeEvent)[0].attachments[0].id, largeId);
      const download = await fetch(`${base}/api/client/fichiers/${largeId}`, { headers: { Cookie: pro.cookie } });
      assert.equal((await download.arrayBuffer()).byteLength, photoSize);
      form.set("nonce", nonce);
      form.set("file", originalFile);
    }
    const retry = await fetch(`${base}/api/client/fichiers`, { method: "POST", headers: { Cookie: client.cookie }, body: form }); assert.equal((await retry.json()).id, photo.id);
    for (const [actor, status] of [[client, 200], [pro, 200], [stranger, 404]]) {
      assert.equal((await fetch(`${base}/api/client/fichiers/${photo.id}`, { headers: { Cookie: actor.cookie } })).status, status);
      assert.equal((await fetch(`${base}/api/client/conversations/${thread}`, { headers: { Cookie: actor.cookie } })).status, status);
    }
    b.disconnect();
    const offline = await command(a, "chat:send", { requestId: thread, nonce: crypto.randomUUID(), text: "Message pendant la déconnexion" });
    const reconnect = once(b, "connect"); b.connect(); await reconnect;
    const pending = await command(b, "chat:pending", {});
    assert.ok(pending.result.some((m) => m.id === offline.result.id));
    await command(b, "chat:delivered", { requestId: thread, ids: [offline.result.id] });
    assert.ok((await prisma.chatMessage.findUniqueOrThrow({ where: { id: offline.result.id } })).deliveredAt);
    const history = await (await fetch(`${base}/api/client/conversations/${thread}`, { headers: { Cookie: pro.cookie } })).json(); assert.ok(history.messages.some((m) => m.id === offline.result.id));
    assert.ok(await prisma.clientNotification.count({ where: { userId: pro.id } }));
    if (split) {
      const event = once(b, "notifications:read");
      const read = await fetch(`${base}/api/notifications`, { method: "POST", headers: {
        Origin: base, Cookie: pro.cookie, "Content-Type": "application/json",
      }, body: JSON.stringify({ all: true }) });
      assert.equal(read.status, 200);
      assert.equal((await event)[0].unreadCount, 0);
      const administrator = await user("ADMIN");
      const disconnected = once(c, "disconnect");
      const revoked = await fetch(`${base}/api/admin/users/${stranger.id}/suspension`, { method: "POST", headers: {
        Origin: base, Cookie: administrator.cookie, "Content-Type": "application/json",
      }, body: JSON.stringify({ action: "SUSPEND", reason: "Test de révocation Socket.IO" }) });
      assert.equal(revoked.status, 200);
      assert.equal((await disconnected)[0], "io server disconnect");
      assert.equal((await fetch(`${base}/api/chat/socket-token`, { method: "POST", headers: { Cookie: stranger.cookie, Origin: base } })).status, 403);
    }
  } finally {
    sockets.forEach((s) => s.disconnect());
    await prisma.serviceRequest.deleteMany({ where: { clientId: { in: ids } } });
    await prisma.contractSignature.deleteMany({ where: { professionalId: { in: ids } } });
    if (split) await prisma.adminAuditLog.deleteMany({ where: { actorId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  }
});
