import "server-only";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { prisma } from "./prisma";
import { approvedProfessional, requiredContract } from "./contract-access";
import { audit } from "./admin-audit";
import { publishChatEvents, type ChatEvent } from "./chat-events";
import { createContractPdf } from "./contract-pdf";
import { contractChangeNotice, contractConsent, contractGatePath, validateContractDrawing } from "@/lib/professional-contracts";
import { AdminActionError, adminObject, adminText } from "@/lib/admin-validation";
import { validateCommissionBps } from "@/lib/payment-allocation";
import { validateSanctionRules, type SanctionRuleInput } from "@/lib/sanctions";

const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
const sortedRules = (rules: SanctionRuleInput[]) => [...rules].sort((a, b) => a.id.localeCompare(b.id));

export async function readContractBody(request: Request, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) throw new AdminActionError("Formulaire manquant.");
  const decoder = new TextDecoder();
  let text = "", bytes = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > limit) { await reader.cancel(); throw new AdminActionError("Formulaire trop volumineux.", 413); }
    text += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(text + decoder.decode()) as unknown; }
  catch { throw new AdminActionError("Formulaire invalide."); }
}

type Publication = { commissionBps?: unknown; rules?: unknown; clauses?: unknown; effectiveDate?: unknown; basedOn?: number };
export async function publishContract(actor: { id: number; name: string }, input: Publication) {
  const { version, notifications } = await prisma.$transaction(async tx => {
    const previous = await tx.contractVersion.findFirstOrThrow({ orderBy: { id: "desc" } });
    if (input.basedOn !== undefined && input.basedOn !== previous.id) throw new AdminActionError("Une nouvelle version a été publiée. Actualisez le formulaire.", 409);
    let commissionBps, rules;
    try {
      commissionBps = validateCommissionBps(input.commissionBps ?? previous.commissionBps);
      rules = sortedRules(validateSanctionRules(input.rules ?? previous.penaltyRules));
    } catch (error) {
      throw new AdminActionError(error instanceof Error ? error.message : "Conditions invalides.");
    }
    const clauses = input.clauses === undefined ? previous.clauses : adminText(input.clauses, "Clauses", 10, 6000);
    const now = new Date();
    let effectiveAt = input.basedOn === undefined && previous.effectiveAt > now ? previous.effectiveAt : now;
    if (input.effectiveDate !== undefined && input.effectiveDate !== "") {
      const date = input.effectiveDate;
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AdminActionError("Date d’effet invalide.");
      const day = new Date(`${date}T00:00:00Z`);
      if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== date) throw new AdminActionError("Date d’effet invalide.");
      effectiveAt = new Date(`${date}T00:00:00+01:00`);
      if (effectiveAt < now) throw new AdminActionError("Choisissez une date future ou une entrée en vigueur immédiate.");
    }
    if (previous.commissionBps === commissionBps && previous.clauses === clauses &&
        JSON.stringify(sortedRules(validateSanctionRules(previous.penaltyRules))) === JSON.stringify(rules) &&
        (Number(previous.effectiveAt) === Number(effectiveAt) || previous.effectiveAt <= now && effectiveAt <= now)) {
      return { version: previous, notifications: [] };
    }
    const version = await tx.contractVersion.create({ data: { commissionBps, penaltyRules: rules, clauses, effectiveAt, publishedAt: now, publishedById: actor.id } });
    // The legacy settings retain their existing meaning for records without an intervention snapshot.
    if (effectiveAt <= now) {
      const value = { commissionBps };
      await tx.adminSetting.upsert({ where: { key: "PAYMENT_COMMISSION" }, create: { key: "PAYMENT_COMMISSION", value }, update: { value } });
      for (const { id, ...rule } of rules) await tx.sanctionRule.update({ where: { id }, data: rule });
    }
    await audit(tx, actor, "CONTRACT_PUBLISHED", `contract:${version.id}`, undefined, { effectiveAt: effectiveAt.toISOString(), commissionBps });
    const users = await tx.user.findMany({ where: approvedProfessional, select: { id: true } });
    const notifications = users.length ? await tx.clientNotification.createManyAndReturn({
      data: users.map(user => ({ userId: user.id, type: "INFO", title: `Contrat HomeFix TN · Version ${version.id} à signer`, href: contractGatePath })),
    }) : [];
    return { version, notifications };
  }, { isolationLevel: "Serializable", timeout: 15000 });
  const effective = version.effectiveAt <= new Date();
  const events: ChatEvent[] = [];
  for (const { userId, createdAt, ...notification } of notifications) {
    events.push({ userIds: [userId], event: "notification:new", payload: { ...notification, userId, createdAt: createdAt.toISOString() } });
    if (effective) events.push({ userIds: [userId], event: "disconnect" });
  }
  await publishChatEvents(events);
  return version;
}

export async function signContract(professionalId: number, input: unknown) {
  const body = adminObject(input, ["versionId", "accepted", "drawing"]);
  const versionId = body.versionId;
  if (typeof versionId !== "number" || !Number.isInteger(versionId) || versionId < 1 || versionId > 2147483647 || body.accepted !== true) {
    throw new AdminActionError("Acceptez les conditions de la version à signer.");
  }
  let drawing;
  try { drawing = validateContractDrawing(body.drawing); }
  catch (error) { throw new AdminActionError(error instanceof Error ? error.message : "Signature invalide."); }
  const persist = () => prisma.$transaction(async tx => {
    const professional = await tx.user.findFirst({ where: { id: professionalId, ...approvedProfessional }, select: { name: true, email: true } });
    if (!professional) throw new AdminActionError("Réservé aux professionnels approuvés.", 403);
    const existing = await tx.contractSignature.findUnique({ where: { professionalId_versionId: { professionalId, versionId } }, select: { id: true } });
    if (existing) return existing;
    const now = new Date();
    const active = await requiredContract(professionalId, tx, now);
    const latest = await tx.contractVersion.findFirst({ orderBy: { id: "desc" } });
    const allowed = active?.id === versionId || (active?.signed && latest?.id === versionId && latest.effectiveAt > now);
    if (!allowed) throw new AdminActionError("Ouvrez la version actuellement proposée à la signature.", 409);
    const version = latest?.id === versionId ? latest : await tx.contractVersion.findUniqueOrThrow({ where: { id: versionId } });
    const rules = sortedRules(validateSanctionRules(version.penaltyRules));
    const termsHash = digest(JSON.stringify([version.id, version.effectiveAt.toISOString(), version.commissionBps, rules, version.clauses, contractChangeNotice, contractConsent]));
    const pdf = await createContractPdf({
      version: version.id, ...professional, signedAt: now, effectiveAt: version.effectiveAt,
      commissionBps: version.commissionBps, rules, clauses: version.clauses, consent: contractConsent, drawing,
    });
    return tx.contractSignature.create({ data: {
      professionalId, versionId, signedAt: now, signerName: professional.name, signerEmail: professional.email,
      consent: contractConsent, drawing, termsHash, pdfHash: digest(pdf), pdf: new Uint8Array(pdf),
    }, select: { id: true } });
  }, { isolationLevel: "Serializable", timeout: 15000 });
  for (let attempt = 0; ; attempt++) {
    try { return await persist(); }
    catch (error) {
      const code = error && typeof error === "object" && "code" in error ? error.code : null;
      if (attempt >= 4 || (code !== "P2034" && code !== "P2002")) throw error;
      await delay((attempt + 1) * 20 + Math.random() * 30);
    }
  }
}
