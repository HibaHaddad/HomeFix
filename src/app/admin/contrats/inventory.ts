import "server-only";
import { prisma } from "@/app/lib/prisma";
import { adminPage } from "@/lib/admin-validation";
import { contractTerms } from "@/lib/professional-contracts";
import { commissionLabel } from "@/lib/payment-allocation";
import { validateSanctionRules } from "@/lib/sanctions";

const historySize = 3;
const pageSize = 8;
const approved = { role: "PROFESSIONAL", status: "APPROVED" };
const percent = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 1 });

export async function contractInventory(query: Awaited<PageProps<"/admin/contrats">["searchParams"]>) {
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 120) : "";
  const status = query.status === "SIGNED" || query.status === "PENDING" ? query.status : "ALL";
  const now = new Date();

  return prisma.$transaction(async tx => {
    const versions = await tx.contractVersion.findMany({
      orderBy: { id: "desc" }, select: { id: true, effectiveAt: true },
    });
    if (!versions.length) return null;
    const selectedIndex = Math.max(0, versions.findIndex(v => String(v.id) === query.version));
    const selectedId = versions[selectedIndex].id;
    const active = versions.find(v => v.effectiveAt <= now);
    const historyPages = Math.ceil(versions.length / historySize);
    const historyPage = query.history ? Math.min(adminPage(query.history), historyPages) : Math.floor(selectedIndex / historySize) + 1;
    const slice = versions.slice((historyPage - 1) * historySize, historyPage * historySize);
    const ids = [...new Set([versions[0].id, active?.id ?? selectedId, selectedId, ...slice.map(v => v.id)])];

    // Le registre inclut aussi les signataires qui ne sont plus dans les profils approuvés.
    const signed = { contractSignatures: { some: { versionId: selectedId } } };
    const search = { contains: q, mode: "insensitive" as const };
    const where = {
      AND: [
        { OR: [approved, signed] },
        ...(status === "SIGNED" ? [signed] : status === "PENDING" ? [{ NOT: signed }] : []),
        ...(q ? [{ OR: [{ name: search }, { businessName: search }, { email: search }] }] : []),
      ],
    };
    const details = await tx.contractVersion.findMany({
      where: { id: { in: ids } },
      select: { id: true, publishedAt: true, effectiveAt: true, commissionBps: true, clauses: true,
        penaltyRules: true, _count: { select: { signatures: true } } },
    });
    const approvedTotal = await tx.user.count({ where: approved });
    const approvedSigned = await tx.contractSignature.groupBy({
      by: ["versionId"], where: { versionId: { in: ids }, professional: approved }, _count: true,
    });
    const matching = await tx.user.count({ where });
    const pageCount = Math.ceil(matching / pageSize);
    const page = Math.min(adminPage(query.page), Math.max(1, pageCount));
    const professionals = await tx.user.findMany({
      where, orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize, take: pageSize,
      select: { id: true, name: true, businessName: true, email: true, isSuspended: true, profilePhotoMime: true,
        contractSignatures: { where: { versionId: selectedId }, select: { id: true, signedAt: true } } },
    });

    const summaries = details.map(v => {
      const signedCount = v._count.signatures;
      const pending = approvedTotal - (approvedSigned.find(row => row.versionId === v.id)?._count ?? 0);
      const total = signedCount + pending;
      const scheduled = v.effectiveAt > now && !versions.some(newer => newer.id > v.id && newer.effectiveAt <= v.effectiveAt);
      return {
        id: v.id, publishedAt: v.publishedAt, effectiveAt: v.effectiveAt, clauses: v.clauses,
        commission: commissionLabel(v.commissionBps),
        terms: contractTerms(v.commissionBps, validateSanctionRules(v.penaltyRules)),
        state: v.id === active?.id ? "En vigueur" : scheduled ? "Programmée" : "Ancienne",
        signed: signedCount, pending, total, rate: total ? percent.format(signedCount / total) : "—",
      };
    });
    const version = (id: number) => summaries.find(v => v.id === id)!;
    const latest = version(versions[0].id);
    return {
      initial: {
        id: latest.id, clauses: latest.clauses, commission: latest.commission,
        effectiveDate: latest.effectiveAt > now
          ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Tunis" }).format(latest.effectiveAt) : "",
      },
      active: active ? version(active.id) : null, selected: version(selectedId),
      count: versions.length, historyPage, historyPages, history: slice.map(v => version(v.id)),
      professionals, q, status, matching, page, pageCount, pageSize,
    };
  }, { isolationLevel: "RepeatableRead" });
}

export type ContractInventory = NonNullable<Awaited<ReturnType<typeof contractInventory>>>;
export type Version = ContractInventory["selected"];
