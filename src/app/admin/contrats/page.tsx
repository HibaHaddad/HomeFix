import Link from "next/link";
import { FileSignature, FileText } from "lucide-react";
import { requireAdminPage } from "@/app/lib/admin-access";
import { prisma } from "@/app/lib/prisma";
import { AdminPagination, AdminTable } from "@/components/admin/AdminWorkspace";
import AdminContractForm from "@/components/admin/AdminContractForm";
import { adminPage } from "@/lib/admin-validation";
import { contractDate, contractTerms } from "@/lib/professional-contracts";
import { commissionLabel } from "@/lib/payment-allocation";
import { validateSanctionRules } from "@/lib/sanctions";
import "./contracts.css";

export const metadata = { title: "Gestion des contrats | HomeFix TN" };

export default async function AdminContractsPage({ searchParams }: PageProps<"/admin/contrats">) {
  await requireAdminPage();
  const query = await searchParams;
  const now = new Date();
  const [latest, active, versions] = await Promise.all([
    prisma.contractVersion.findFirstOrThrow({ orderBy: { id: "desc" } }),
    prisma.contractVersion.findFirst({ where: { effectiveAt: { lte: now } }, orderBy: { id: "desc" }, select: { id: true } }),
    prisma.contractVersion.findMany({ orderBy: { id: "desc" }, select: { id: true, effectiveAt: true, publishedAt: true, commissionBps: true } }),
  ]);
  const selectedId = versions.find(version => String(version.id) === query.version)?.id ?? latest.id;
  const where = { OR: [{ role: "PROFESSIONAL", status: "APPROVED" }, { contractSignatures: { some: { versionId: selectedId } } }] };
  const total = await prisma.user.count({ where });
  const page = Math.min(adminPage(query.page), Math.max(1, Math.ceil(total / 20)));
  const [selected, professionals] = await Promise.all([
    selectedId === latest.id ? latest : prisma.contractVersion.findUniqueOrThrow({ where: { id: selectedId } }),
    prisma.user.findMany({
      where, orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (page - 1) * 20, take: 20,
      select: { id: true, name: true, businessName: true, email: true, isSuspended: true,
        contractSignatures: { where: { versionId: selectedId }, select: { id: true, signedAt: true } } },
    }),
  ]);
  const terms = contractTerms(selected.commissionBps, validateSanctionRules(selected.penaltyRules));
  const effectiveDate = latest.effectiveAt > now ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Tunis" }).format(latest.effectiveAt) : "";

  return <div className="admin-content aw-workspace admin-contracts">
    <header className="aw-heading"><div><div className="aw-eyebrow"><FileSignature size={15}/>ESPACE PROFESSIONNEL</div><h1>Gestion des contrats</h1>
      <p>Gérez les versions du contrat, suivez les signatures et consultez les PDF signés.</p></div></header>
    <section className="aw-card"><h2>Nouvelle version</h2>
      <AdminContractForm key={latest.id} initial={{
        id: latest.id, clauses: latest.clauses, effectiveDate,
      }}/>
    </section>
    <section className="aw-card"><h2>Versions publiées</h2>
      <nav className="contract-versions" aria-label="Versions du contrat">
        {versions.map(version => {
          const scheduled = version.effectiveAt > now && !versions.some(newer => newer.id > version.id && newer.effectiveAt <= version.effectiveAt);
          return <Link key={version.id} href={`?version=${version.id}`} aria-current={version.id === selectedId ? "page" : undefined}>
            <strong>Version {version.id}</strong><small>{commissionLabel(version.commissionBps)} · {version.id === active?.id ? "En vigueur" : scheduled ? "À venir" : "Archivée"}</small>
          </Link>;
        })}
      </nav>
      <details className="contract-version-details"><summary>Conditions de la version {selected.id}</summary>
        <p>Publiée le {contractDate(selected.publishedAt)} · Date d’effet le {contractDate(selected.effectiveAt)} (Tunis)</p>
        <p>{terms.commission}</p><ul>{terms.penalties.map(rule => <li key={rule}>{rule}</li>)}</ul>
        <p className="aw-prose">{selected.clauses}</p>
      </details>
    </section>
    <section className="aw-card">
      <h2>Signatures · Version {selected.id}</h2>
      <AdminTable headings={["Professionnel", "Statut", "Date de signature", "Contrat signé"]} empty={!professionals.length}>
        {professionals.map(person => {
          const signature = person.contractSignatures[0];
          return <tr key={person.id}><td><Link href={`/admin/professionnels/${person.id}`}>{person.businessName || person.name}</Link><small>{person.email}{person.isSuspended && " · Suspendu"}</small></td>
            <td><span className={`aw-badge ${signature ? "tone-approved" : "tone-pending"}`}>{signature ? "Signé" : "En attente"}</span></td>
            <td>{signature ? contractDate(signature.signedAt) : "—"}</td>
            <td>{signature ? <a className="contract-pdf-link" href={`/api/admin/contrats/${signature.id}/pdf`} target="_blank" rel="noopener" aria-label={`Consulter le contrat signé de ${person.businessName || person.name} (PDF)`}><FileText size={15} aria-hidden="true"/>Consulter le PDF</a> : "—"}</td></tr>;
        })}
      </AdminTable>
      <AdminPagination page={page} total={total} query={{ version: String(selected.id) }}/>
    </section>
  </div>;
}
