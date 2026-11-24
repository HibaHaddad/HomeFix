import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as pause } from "node:timers/promises";
import { SignJWT } from "jose";
import { io } from "socket.io-client";
import { prisma } from "../src/app/lib/prisma.ts";
import { acceptCurrentContract, assignFixtureServiceCategory } from "./helpers/accept-current-contract.mjs";

test("Review V4 through Next.js, FastAPI HTTP contract and PostgreSQL", { timeout: 150000 }, async (t) => {
  const id = crypto.randomUUID();
  const key = crypto.randomUUID();
  const realUrl = process.env.TOXIC_REVIEWS_API_URL;
  const realKey = process.env.TOXIC_REVIEWS_API_KEY;
  const scores = { low: 0.12, medium: 0.45, high: 0.83 };
  const actions = { low: "publish", medium: "publish_and_flag", high: "pending_moderation" };
  const liveComment = "Le plombier est arrivé en retard, je suis déçu.";
  const calls = [];
  let recover = false, livePrediction, releaseStale;
  const ml = createServer(async (request, response) => {
    try {
      assert.equal(request.method, "POST");
      assert.equal(request.url, "/predict");
      assert.equal(request.headers["x-api-key"], key);
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      assert.deepEqual(Object.keys(body), ["text"]);
      calls.push(body.text);
      let level = body.text.slice(body.text.lastIndexOf(" ") + 1);
      if (level === "offline" && !recover) return response.writeHead(503).end();
      if (level === "offline") level = "medium";
      if (level === "timeout") return;
      if (body.text === liveComment) {
        const result = await fetch(new URL("/predict", realUrl), {
          method: "POST", headers: { "Content-Type": "application/json", "X-API-Key": realKey },
          body: JSON.stringify(body),
        });
        livePrediction = await result.json();
        return response.writeHead(result.status).end(JSON.stringify(livePrediction));
      }
      if (level === "stale") {
        await new Promise(resolve => { releaseStale = resolve; });
        level = "high";
      }
      const wrongVersion = level === "badversion";
      if (wrongVersion) level = "low";
      assert.ok(level in scores);
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
        level, toxicity_score: scores[level], model_version: wrongVersion ? "v3" : "v4",
        is_flagged: level !== "low", recommended_action: actions[level],
      }));
    } catch {
      response.writeHead(500).end();
    }
  });
  ml.listen(0, "127.0.0.1");
  await once(ml, "listening");

  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = String(probe.address().port);
  await new Promise(resolve => probe.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const next = spawn(process.execPath, ["--import", "tsx", "server.ts", "--production"], {
    env: { ...process.env, HOSTNAME: "127.0.0.1", PORT: port, APP_ORIGIN: base,
      TOXIC_REVIEWS_API_URL: `http://127.0.0.1:${ml.address().port}`, TOXIC_REVIEWS_API_KEY: key },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  for (const stream of [next.stdout, next.stderr]) stream.on("data", chunk => { output = (output + chunk).slice(-5000); });
  const users = [], requests = [];
  t.after(async () => {
    releaseStale?.();
    next.kill();
    ml.closeAllConnections();
    await new Promise(resolve => ml.close(resolve));
    try {
      await prisma.clientNotification.deleteMany({ where: { href: "/admin/activites", title: { startsWith: `Review QA ${id} ·` } } });
      const reviews = await prisma.professionalReview.findMany({ where: { clientId: { in: users } }, select: { id: true } });
      await prisma.clientNotification.deleteMany({ where: { href: { in: reviews.map(review => `/admin/avis?reviewId=${review.id}`) } } });
      await prisma.adminAuditLog.deleteMany({ where: { actorId: { in: users } } });
      await prisma.professionalReview.deleteMany({ where: { clientId: { in: users } } });
      await prisma.serviceRequest.deleteMany({ where: { id: { in: requests } } });
      await prisma.contractSignature.deleteMany({ where: { professionalId: { in: users } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    } finally { await prisma.$disconnect(); }
  });
  let ready = false;
  for (let attempt = 0; attempt < 100 && !ready && next.exitCode === null; attempt++) {
    ready = await fetch(base + "/login", { signal: AbortSignal.timeout(1000) }).then(r => r.ok).catch(() => false);
    if (!ready) await pause(150);
  }
  assert.ok(ready, `Le serveur Next de test n’a pas démarré. ${output}`);

  async function account(role) {
    const user = await prisma.user.create({ data: {
      role, status: role === "PROFESSIONAL" ? "APPROVED" : "ACTIVE",
      name: `Review QA ${id}`, email: `${role}-${users.length}-${id}@example.invalid`, password: "fixture",
      termsAccepted: true, isPublic: role === "PROFESSIONAL", notificationEnabled: false,
    } });
    users.push(user.id);
    const token = await new SignJWT({ userId: user.id }).setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("10m").sign(new TextEncoder().encode(process.env.JWT_SECRET));
    return { id: user.id, headers: { Cookie: `session=${token}`, Origin: base, "Content-Type": "application/json" } };
  }
  const client = await account("CLIENT"), visitor = await account("CLIENT"), pro = await account("PROFESSIONAL"), admin = await account("ADMIN");
  const suspendedAdmin = await account("ADMIN");
  await prisma.user.update({ where: { id: suspendedAdmin.id }, data: { isSuspended: true } });
  const socket = io(base, { autoConnect: false, extraHeaders: { Cookie: admin.headers.Cookie, Origin: base } });
  t.after(() => socket.disconnect());
  const events = [];
  socket.on("notification:new", event => events.push(event));
  const connected = once(socket, "connect", { signal: AbortSignal.timeout(5000) });
  socket.connect();
  await connected;
  await assignFixtureServiceCategory(prisma, pro.id);
  await acceptCurrentContract(prisma, base, pro.headers);
  async function post(actor, path, body, origin = base, headers = {}) {
    return fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...actor?.headers, Origin: origin, ...headers }, body: JSON.stringify(body) });
  }
  const submit = (actor, rating, comment, professionalId = pro.id) => post(actor, `/api/client/professionnels/${professionalId}/avis`, { rating, comment });
  const update = (actor, reviewId, rating, comment) => post(actor, "/api/client/espace", { reviewId, rating, comment, action: "review.update" });
  const moderate = (actor, reviewId, action, origin) => post(actor, `/api/admin/avis/${reviewId}/moderation`, { action, reason: "Décision humaine QA" }, origin);
  const stored = id => prisma.professionalReview.findUniqueOrThrow({ where: { id }, include: { reports: true } });
  async function submitReview(rating, comment) {
    const response = await submit(client, rating, comment);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result, { ok: true, id: result.id });
    assert.ok(Number.isInteger(result.id));
    return result.id;
  }
  async function page(path, actor) {
    const response = await fetch(base + path, { headers: actor.headers, redirect: "manual" });
    assert.equal(response.status, 200, path);
    return response.text();
  }
  const notificationTitle = "Un avis a été signalé et doit être vérifié";
  async function checkNotification(reviewId, expected) {
    const href = `/admin/avis?reviewId=${reviewId}`;
    const notifications = await prisma.clientNotification.findMany({ where: { href, userId: { in: users } } });
    assert.deepEqual(notifications.map(notification => notification.userId), expected ? [admin.id] : []);
    if (!expected) return;
    const notification = notifications[0];
    assert.equal(notification.readAt, null);
    assert.equal(notification.title, notificationTitle);
    for (let attempt = 0; !events.some(event => event.id === notification.id) && attempt < 50; attempt++) await pause(20);
    const event = events.find(event => event.id === notification.id);
    assert.equal(event?.href, href);
    assert.equal(event?.title, notificationTitle);
  }

  assert.equal((await submit(null, 5, `${id} low`)).status, 401);
  assert.equal((await submit(pro, 5, `${id} low`)).status, 401);
  assert.equal((await submit(client, 5, `${id} low`, visitor.id)).status, 404);
  assert.equal((await submit(client, 6, `${id} low`)).status, 400);
  const missingTarget = await post(client, "/api/client/espace", { action: "review.create", rating: 5 });
  assert.equal(missingTarget.status, 400);
  assert.match((await missingTarget.json()).error, /professionnel associé/);
  for (const referer of [`https://foreign.example/dashboard/professionnels/${pro.id}`, `${base}/dashboard/avis`]) {
    const invalidReferrer = await post(client, "/api/client/espace", { action: "review.create", rating: 5 }, base, { Referer: referer });
    assert.equal(invalidReferrer.status, 400);
  }
  assert.equal(calls.length, 0);
  const created = new Map();
  for (const [level, rating] of [["low", 5], ["medium", 4], ["high", 1]]) {
    const reviewId = await submitReview(rating, `${id} ${level}`);
    created.set(level, reviewId);
    const row = await stored(reviewId);
    assert.equal(row.requestId, null);
    assert.equal(row.professionalId, pro.id);
    assert.equal(row.clientId, client.id);
    assert.equal(row.rating, rating);
    assert.equal(row.toxicityLevel, level);
    assert.equal(row.toxicityModelVersion, "v4");
    assert.equal(row.toxicityScore, scores[level]);
    assert.equal(row.published, level !== "high");
    assert.equal(row.moderationStatus, level === "high" ? "pending_moderation" : "NONE");
    assert.equal(row.reports.length, level === "low" ? 0 : 1);
    if (row.reports.length) assert.equal(row.reports[0].reporterId, null);
    await checkNotification(reviewId, level !== "low");
  }
  const high = created.get("high");
  const low = created.get("low");
  const reportHref = `/api/reviews/${low}/report`;
  const reason = "Motif du signalement manuel QA";
  assert.equal((await post(pro, reportHref, { reason })).status, 201);
  assert.equal((await post(pro, reportHref, { reason })).status, 409);
  await checkNotification(low, true);
  const highHref = `/admin/avis?reviewId=${high}`;
  const legacyTitle = `L’avis #${high} a été signalé et doit être vérifié`;
  await prisma.clientNotification.updateMany({ where: { href: highHref, userId: admin.id }, data: { title: legacyTitle } });
  const notificationPage = await page("/admin/notifications", admin);
  assert.ok(notificationPage.includes(`href="${highHref}">${notificationTitle}</a>`));
  assert.ok(!notificationPage.includes(legacyTitle));
  const highReport = (await stored(high)).reports[0];
  const highReason = "Forte suspicion. Commentaire en attente d’une décision de l'admin";
  const legacyReason = "V4 · Forte suspicion. Commentaire en attente d’une décision humaine.";
  assert.equal(highReport.reason, highReason);
  await prisma.reviewReport.update({ where: { id: highReport.id }, data: { reason: legacyReason } });
  const reportedReview = await page(`/admin/avis?reviewId=${high}`, admin);
  assert.ok(reportedReview.includes(`${id} high`));
  assert.ok(reportedReview.replaceAll("&#x27;", "'").includes(`<li>${highReason}</li>`));
  assert.ok(!reportedReview.includes(legacyReason));
  assert.ok(!reportedReview.includes(`${id} medium`));
  assert.equal(new Set(created.values()).size, 3);
  const profile = `/dashboard/professionnels/${pro.id}`;
  const html = await page(profile, visitor);
  assert.ok(html.includes("Laisser un avis"));
  assert.ok(html.includes(`${id} low`));
  assert.ok(html.includes(`${id} medium`));
  assert.ok(!html.includes(`${id} high`));
  assert.ok(html.includes("3.3 / 5"));
  assert.ok(!(await page("/professionnel/avis", pro)).includes(`${id} high`));
  assert.ok(!(await page("/api/interactions", pro)).includes(`${id} high`));
  const ownHistory = await page("/dashboard/avis", client);
  for (const level of ["low", "medium", "high"]) assert.ok(ownHistory.includes(`${id} ${level}`));
  assert.equal((ownHistory.match(/<span class="cx-badge">Avis publié<\/span>/g) ?? []).length, 3);
  assert.doesNotMatch(ownHistory, /En attente de modération|pending_moderation|moderationStatus/);
  const visitorHistory = await page("/dashboard/avis", visitor);
  assert.ok(visitorHistory.includes("Vous n’avez pas encore laissé d’avis"));
  assert.ok(!visitorHistory.includes(`${id} high`));
  assert.ok((await page("/admin/avis?status=REPORTED&q=" + id, admin)).includes(`${id} high`));

  const highReview = await stored(high);
  assert.equal((await moderate(visitor, highReview.id, "PUBLISH")).status, 403);
  assert.equal((await moderate(admin, highReview.id, "HIDE")).status, 200);
  assert.equal((await stored(high)).moderationStatus, "comment_rejected");
  const historyAfterHide = await page("/dashboard/avis", client);
  assert.equal((historyAfterHide.match(/<span class="cx-badge">Avis publié<\/span>/g) ?? []).length, 3);
  assert.doesNotMatch(historyAfterHide, /Commentaire masqué|comment_rejected/);
  assert.ok((await page(profile, visitor)).includes("3.3 / 5"));
  assert.equal((await moderate(admin, highReview.id, "PUBLISH")).status, 200);
  assert.ok((await page(profile, visitor)).includes(`${id} high`));
  assert.equal((await update(visitor, high, 2, `${id} high`)).status, 404);
  assert.equal((await update(client, high, 2, `${id} high`)).status, 200);
  assert.equal((await stored(high)).moderationStatus, "APPROVED");
  assert.equal(calls.length, 3);
  assert.equal((await update(client, high, 2, `${id}-edited high`)).status, 200);
  assert.equal((await stored(high)).reports.length, 1);
  assert.ok(!(await page(profile, visitor)).includes(`${id}-edited high`));

  const offline = await submitReview(3, `${id} offline`);
  const pending = await stored(offline);
  assert.equal(pending.moderationStatus, "analysis_pending");
  assert.equal(pending.published, false);
  assert.equal(pending.rating, 3);
  assert.equal(pending.toxicityScore, null);
  assert.ok(pending.analysisToken);
  const historyWithPendingAnalysis = await page("/dashboard/avis", client);
  assert.equal((historyWithPendingAnalysis.match(/<span class="cx-badge">Avis publié<\/span>/g) ?? []).length, 4);
  assert.doesNotMatch(historyWithPendingAnalysis, /En attente d’analyse|analysis_pending/);
  assert.ok(!(await page(profile, visitor)).includes(`${id} offline`));
  assert.equal((await moderate(null, pending.id, "RETRY_ANALYSIS")).status, 401);
  assert.equal((await moderate(client, pending.id, "RETRY_ANALYSIS")).status, 403);
  assert.equal((await moderate(admin, pending.id, "RETRY_ANALYSIS", "https://foreign.example")).status, 403);
  assert.equal((await moderate(admin, pending.id, "RETRY_ANALYSIS")).status, 503);
  recover = true;
  const retries = await Promise.all([moderate(admin, pending.id, "RETRY_ANALYSIS"), moderate(admin, pending.id, "RETRY_ANALYSIS")]);
  assert.deepEqual(retries.map(r => r.status).sort(), [200, 409]);
  assert.equal((await stored(offline)).reports.length, 1);
  assert.equal((await stored(offline)).published, true);
  await checkNotification(offline, true);

  const first = submitReview(3, `${id} stale`);
  for (let attempt = 0; !releaseStale && attempt < 100; attempt++) await pause(10);
  assert.ok(releaseStale);
  const { id: edited } = await prisma.professionalReview.findFirstOrThrow({ where: { clientId: client.id, comment: `${id} stale` }, select: { id: true } });
  assert.equal((await update(client, edited, 5, `${id}-fresh low`)).status, 200);
  releaseStale();
  assert.equal(await first, edited);
  assert.equal((await stored(edited)).toxicityLevel, "low");
  assert.equal((await stored(edited)).reports.length, 0);

  for (const failure of ["timeout", "badversion"]) {
    const reviewId = await submitReview(4, `${id} ${failure}`);
    assert.equal((await stored(reviewId)).moderationStatus, "analysis_pending");
  }
  const beforeStars = calls.length;
  const starsOnly = await submitReview(5, "");
  assert.equal((await stored(starsOnly)).published, true);
  assert.equal(calls.length, beforeStars);

  if (process.env.TOXIC_REVIEWS_TEST_LIVE === "1") {
    const review = await stored(await submitReview(2, liveComment));
    assert.equal(review.toxicityScore, livePrediction.toxicity_score);
    assert.equal(review.toxicityModelVersion, "v4");
    assert.equal(review.toxicityLevel, livePrediction.level);
    t.diagnostic(`Réponse FastAPI V4 réelle transmise au backend: ${livePrediction.level} (${livePrediction.toxicity_score}).`);
  }

  const legacyRequest = await prisma.serviceRequest.create({ data: {
    clientId: client.id, professionalId: pro.id, kind: "INTERVENTION", status: "COMPLETED", title: "Ancienne intervention", message: "",
  } });
  requests.push(legacyRequest.id);
  const legacy = await prisma.professionalReview.create({ data: {
    requestId: legacyRequest.id, clientId: client.id, professionalId: pro.id, comment: `${id} legacy`, rating: 2, published: true,
  } });
  assert.ok((await page("/dashboard/avis", client)).includes(`${id} legacy`));
  const legacyConversation = await page(`/api/client/conversations/${legacyRequest.id}`, client);
  assert.ok(!legacyConversation.includes(`${id} legacy`));
  assert.equal((await update(client, legacy.id, 3, legacy.comment)).status, 200);
  assert.equal((await stored(legacy.id)).requestId, legacyRequest.id);
  const sendLegacy = (actor, action, extra) => post(actor, "/api/client/espace", {
    action, requestId: legacyRequest.id, rating: 4, ...extra,
  });
  assert.equal((await sendLegacy(visitor, "review.create")).status, 404);
  assert.equal((await sendLegacy(client, "review.update", { comment: legacy.comment })).status, 200);
  assert.equal((await stored(legacy.id)).rating, 4);
  const legacySubmissions = [];
  for (const suffix of ["first", "second"]) {
    const result = await sendLegacy(client, "review.create", { comment: `${id} compatibility ${suffix} low` });
    assert.equal(result.status, 200);
    const saved = await stored((await result.json()).id);
    assert.equal(saved.requestId, null);
    assert.equal(saved.professionalId, pro.id);
    assert.equal(saved.toxicityLevel, "low");
    legacySubmissions.push(saved.id);
  }
  assert.notEqual(...legacySubmissions);
  assert.ok((await page(profile, visitor)).includes(`${id} compatibility second low`));
  const oldProfile = await post(client, "/api/client/espace", { action: "review.create", comment: `${id} profile fallback low` }, base, { Referer: base + profile });
  assert.equal(oldProfile.status, 200);
  const fromProfile = await stored((await oldProfile.json()).id);
  assert.equal(fromProfile.professionalId, pro.id);
  assert.equal(fromProfile.requestId, null);
  await prisma.professionalReview.update({ where: { id: legacy.id }, data: { createdAt: new Date(Date.now() - 8 * 86400000) } });
  assert.equal((await update(client, legacy.id, 4, legacy.comment)).status, 409);
  await prisma.professionalReview.createMany({ data: Array.from({ length: 20 }, () => ({
    clientId: client.id, professionalId: pro.id, comment: `${id} history`, published: true,
  })) });
  const recent = await page(profile, visitor);
  const olderLink = recent.match(/href="([^"]+\?avisAvant=\d+#avis)"/)?.[1];
  assert.ok(olderLink);
  assert.ok(!recent.includes(`${id} legacy`));
  assert.ok((await page(olderLink, visitor)).includes(`${id} legacy`));
  const ownRecent = await page("/dashboard/avis", client);
  const ownOlderLink = ownRecent.match(/href="(\/dashboard\/avis\?before=\d+)"/)?.[1];
  assert.ok(ownOlderLink);
  assert.ok((await page(ownOlderLink, client)).includes(`${id} legacy`));
});
