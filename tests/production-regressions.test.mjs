import assert from "node:assert/strict";
import { test } from "node:test";
import { once } from "node:events";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { io } from "socket.io-client";
import { remoteTransport, retainChatSocket } from "../src/lib/chat-socket.ts";
import { progressBlock, quoteDecision, quoteLabel } from "../src/lib/intervention-rules.ts";
import { formatInterventionStatusMessage } from "../src/lib/intervention-status-message.ts";

const startsAt = "2026-12-21T10:00:00+01:00";
const start = Date.parse(startsAt);
const booking = { status: "CONFIRMED", startsAt, endsAt: new Date(start + 3600000) };

test("la progression requiert le créneau confirmé et son heure de début, heure de Tunis", () => {
  assert.match(progressBlock(booking, start - 1), /nouveau créneau/);
  assert.equal(progressBlock(booking, start), null);
  assert.equal(progressBlock(booking, start + 1), null);
  assert.ok(progressBlock(null, start));
  assert.ok(progressBlock({ ...booking, startsAt: "invalide" }, start));
  assert.ok(progressBlock({ ...booking, status: "CANCELLED" }, start));
});

test("un devis peut valider le prix seul ou également le créneau", () => {
  const quote = { status: "PENDING", validUntil: new Date(start + 7200000) };
  const decision = (status, now = start) => quoteDecision("QUOTED", { ...booking, status }, quote, now);
  assert.equal(decision("PROPOSED"), "price-only");
  assert.equal(decision("COUNTER_PROPOSED"), "price-only");
  assert.equal(decision("ACCEPTED"), "price-and-slot");
  assert.equal(decision("ACCEPTED", start + 3600000), null);
  assert.equal(quoteDecision("QUOTED", null, quote, start + 7200000), null);
  assert.equal(quoteDecision("CANCELLED", null, quote, start), null);
  for (const status of ["REJECTED", "NEGOTIATING", "SUPERSEDED", "ACCEPTED"]) {
    assert.equal(quoteDecision("QUOTED", booking, { ...quote, status }, start), null);
  }
  assert.equal(quoteLabel("QUOTED", { status: "REJECTED" }), "Devis refusé");
  assert.equal(quoteLabel("QUOTED", { status: "NEGOTIATING" }), "En négociation");
  assert.equal(quoteLabel("CANCELLED", { status: "REJECTED" }), null);
});

test("le libellé historique de refus est réparé sans changer le motif", () => {
  assert.equal(formatInterventionStatusMessage("Demande refus?e : Déjà réservé ?"), "Demande refusée : Déjà réservé ?");
  assert.equal(formatInterventionStatusMessage("Question : refus?e"), "Question : refus?e");
});

for (const transport of ["websocket", "polling"]) {
  test("Socket.IO local, connexion partagée et reconnexion via " + transport, { timeout: 15000 }, async t => {
    const http = createServer();
    const server = new Server(http, { transports: [transport] });
    server.on("connection", socket => socket.on("probe", ack => ack("ok")));
    http.listen(0, "127.0.0.1");
    await once(http, "listening");
    const socket = io("http://127.0.0.1:" + http.address().port, { ...remoteTransport, autoConnect: false });
    t.after(async () => { socket.disconnect(); await server.close(); });
    const ready = once(socket, "connect");
    const first = retainChatSocket(socket);
    const second = retainChatSocket(socket);
    first();
    await ready;
    assert.equal(socket.io.engine.transport.name, transport);
    assert.equal(await socket.timeout(2000).emitWithAck("probe"), "ok");
    const restored = once(socket, "connect");
    socket.io.engine.close();
    await restored;
    assert.equal(await socket.timeout(2000).emitWithAck("probe"), "ok");
    second();
    await Promise.resolve();
    assert.equal(socket.connected, false);
  });
}
