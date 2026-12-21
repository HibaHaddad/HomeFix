import Link from "next/link";
import { ArrowRight, BadgeCheck, ChevronDown, CirclePercent, Clock3, FileSignature, FileStack, FileText, History, PenLine, Search, UsersRound } from "lucide-react";
import { requireAdminPage } from "@/app/lib/admin-access";
import HomeFixBrand from "@/components/HomeFixBrand";
import AdminContractForm, { ContractConditions } from "@/components/admin/AdminContractForm";
import AdminReviewAvatar from "@/components/admin/AdminReviewAvatar";
import AdminAutoFiltersForm from "@/components/admin/AdminAutoFiltersForm";
import DirectoryPagination from "@/components/admin/DirectoryPagination";
import { contractChangeNotice, contractDate } from "@/lib/professional-contracts";
import { contractInventory, type ContractInventory, type Version } from "./inventory";
import s from "@/components/admin/AdminUsersList.module.css";
import "./contracts.css";

export const metadata = { title: "Gestion des contrats | HomeFix TN" };

function Conditions({ version, compact }: { version: Version; compact?: boolean }) {
  return <ContractConditions title={`Conditions · Version ${version.id}`} compact={compact}>
    <p>Publiée le {contractDate(version.publishedAt)} · Date d’effet le {contractDate(version.effectiveAt)} (Tunis)</p>
    <h3>Obligations et clauses</h3>
    <p className="ct-clauses">{version.clauses}</p>
    <h3>Commission et pénalités</h3>
    <p>{version.terms.commission}</p>
    <ul>{version.terms.penalties.map(rule => <li key={rule}>{rule}</li>)}</ul>
    <p>{version.terms.review}</p>
    <p>{contractChangeNotice}</p>
  </ContractConditions>;
}

function Facts({ version }: { version: Version }) {
  return <dl className="ct-facts">
    <div><dt>Publication</dt><dd>{contractDate(version.publishedAt)}</dd></div>
    <div><dt>Prise d’effet</dt><dd>{contractDate(version.effectiveAt)}</dd></div>
    <div><dt>Commission</dt><dd>{version.commission}</dd></div>
  </dl>;
}

function Progress({ version }: { version: Version }) {
  const { signed, total, rate } = version;
  return <div className="ct-progress">
    <div><span>{total ? `${signed} / ${total} signatures` : "Aucun professionnel concerné"}</span><b>{rate}</b></div>
    <progress value={signed} max={total || 1} aria-label={`Signatures de la version ${version.id}`} />
  </div>;
}

function Overview({ active, selected }: ContractInventory) {
  return <div className="ct-overview">
    <section className="ct-current">
      <div className="ct-line"><HomeFixBrand inverse />{active && <span className="ct-live"><i />En vigueur</span>}</div>
      <h2>Contrat de collaboration</h2>
      {active ? <>
        <strong>Version {active.id}</strong>
        <Facts version={active} />
        <Conditions version={active} />
      </> : <p>Aucune version n’est encore en vigueur.</p>}
    </section>
    <section className="ct-panel ct-tracking" key={selected.id}>
      <div className="ct-line"><h2>Suivi des signatures</h2><b>Version {selected.id}</b></div>
      <div className="ct-chart">
        <div className="ct-donut">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="43" />
            <circle cx="50" cy="50" r="43" pathLength={100} strokeDasharray={`${selected.total ? 100 * selected.signed / selected.total : 0} 100`} />
          </svg>
          <strong>{selected.rate}</strong>
        </div>
        <dl>
          <div><dt>Signés</dt><dd>{selected.signed}</dd></div>
          <div><dt>En attente</dt><dd>{selected.pending}</dd></div>
        </dl>
      </div>
      <Progress version={selected} />
    </section>
  </div>;
}

function registryHref(data: ContractInventory, page: number, history = data.historyPage) {
  const params = new URLSearchParams({ version: String(data.selected.id), page: String(page), history: String(history) });
  if (data.q) params.set("q", data.q);
  if (data.status !== "ALL") params.set("status", data.status);
  return `/admin/contrats?${params}`;
}

function VersionHistory({ data }: { data: ContractInventory }) {
  const { history, historyPage, historyPages, selected } = data;
  return <section className="ct-panel ct-history">
    <div className="ct-line">
      <h2><History size={19} />Historique des versions</h2>
      {historyPages > 1 && <nav aria-label="Pages de l’historique">
        {historyPage > 1 && <Link scroll={false} href={registryHref(data, data.page, historyPage - 1)}>Précédent</Link>}
        <span>{historyPage} / {historyPages}</span>
        {historyPage < historyPages && <Link scroll={false} href={registryHref(data, data.page, historyPage + 1)}>Suivant</Link>}
      </nav>}
    </div>
    <p className="ct-scope">Version suivie · {selected.id} — {selected.state}. Dates et heures de Tunis.</p>
    <div className="ct-versions" key={historyPage}>
      {history.map(version => <article key={version.id} data-selected={version.id === selected.id}>
        <div className="ct-line"><h3>Version {version.id}</h3><span className="ct-state" data-state={version.state}>{version.state}</span></div>
        <Facts version={version} />
        <Progress version={version} />
        <div className="ct-links">
          <Conditions version={version} compact />
          {version.id === selected.id
            ? <a href="#registre" aria-current="true">Signatures <ArrowRight size={14} /></a>
            : <Link scroll={false} href={`/admin/contrats?version=${version.id}`} aria-label={`Suivre les signatures de la version ${version.id}`}>Signatures <ArrowRight size={14} /></Link>}
        </div>
      </article>)}
    </div>
  </section>;
}

function Registry({ data }: { data: ContractInventory }) {
  const { selected, professionals, q, status, page, pageCount, pageSize, matching } = data;
  return <section className={`${s.panel} ct-register`} id="registre" aria-labelledby="ct-register-title">
    <AdminAutoFiltersForm key={selected.id} action="/admin/contrats" className={`${s.filters} ct-filters`}>
      <div className={s.heading}>
        <FileSignature size={19} /><h2 id="ct-register-title">Registre des signatures · Version {selected.id}</h2>
        <span role="status">{matching} résultat{matching > 1 ? "s" : ""}</span>
      </div>
      <input type="hidden" name="version" value={selected.id} readOnly />
      <label className={s.search}>Professionnel
        <Search size={17} /><input type="search" name="q" defaultValue={q} maxLength={120} placeholder="Nom, entreprise ou e-mail…" />
      </label>
      <label>Signature
        <select name="status" defaultValue={status}>
          <option value="ALL">Tous</option><option value="SIGNED">Signés</option><option value="PENDING">En attente</option>
        </select><ChevronDown size={15} />
      </label>
    </AdminAutoFiltersForm>
    {professionals.length ? <table className={`${s.table} ct-table`} aria-labelledby="ct-register-title">
      <thead><tr>{["Professionnel", "Statut", "Date de signature (Tunis)", "Contrat signé"].map(title => <th scope="col" key={title}>{title}</th>)}</tr></thead>
      <tbody key={`${selected.id}-${page}`}>{professionals.map(person => {
        const signature = person.contractSignatures[0];
        const name = person.businessName || person.name;
        return <tr key={person.id}>
          <td><div className={s.identity}>
            <AdminReviewAvatar className={s.avatar} userId={person.id} name={name} hasPhoto={Boolean(person.profilePhotoMime)} />
            <div><Link href={`/admin/professionnels/${person.id}`}><strong>{name}</strong></Link>
              <small>{person.email}{person.isSuspended && " · Suspendu"}</small>
            </div>
          </div></td>
          <td><span className={s.status} data-pending={!signature}><i />{signature ? "Signé" : "En attente"}</span></td>
          <td>{signature ? <time dateTime={signature.signedAt.toISOString()}>{contractDate(signature.signedAt)}</time> : "—"}</td>
          <td>{signature ? <><a className={s.action} href={`/api/admin/contrats/${signature.id}/pdf`} target="_blank" rel="noopener"
            aria-label={`Consulter le contrat signé de ${name} (PDF, nouvel onglet)`}><FileText size={15} />Consulter le PDF</a>{" "}
            <a className={s.action} href={`/api/admin/contrats/${signature.id}/pdf?original=1`} target="_blank" rel="noopener"
              aria-label={`Consulter l’original signé de ${name}`}>Original signé</a></> : "—"}</td>
        </tr>;
      })}</tbody>
    </table> : <div className={s.empty}>
      <UsersRound size={30} /><h3>{selected.total ? "Aucun résultat" : "Aucun professionnel concerné"}</h3>
      <p>{selected.total ? "Modifiez le nom ou le statut de signature." : "Le registre de cette version est vide."}</p>
    </div>}
    <DirectoryPagination label="Pagination des signatures" page={page} pageSize={pageSize} pageCount={pageCount}
      matching={matching} href={target => registryHref(data, target) + "#registre"} />
  </section>;
}

export default async function AdminContractsPage({ searchParams }: PageProps<"/admin/contrats">) {
  await requireAdminPage();
  const data = await contractInventory(await searchParams);
  const selected = data?.selected;
  const stats = [
    { label: "Versions publiées", value: data?.count ?? 0, icon: FileStack },
    { label: "Professionnels signataires", value: selected?.signed ?? 0, icon: BadgeCheck },
    { label: "Signatures en attente", value: selected?.pending ?? 0, icon: Clock3 },
    { label: "Taux de signature", value: selected?.rate ?? "—", icon: CirclePercent },
  ];

  return <div className={`admin-content ${s.directory} contracts`}>
    <div className="ct-banner">
      <header className={s.hero}>
        <div><span>Gestion contractuelle</span><h1>Gestion des contrats</h1>
          <p>Publiez vos conditions de collaboration et suivez les signatures des professionnels.</p></div>
        <div className={`${s.art} ct-art`} aria-hidden="true">
          <FileSignature size={49} strokeWidth={1.35} /><i><BadgeCheck size={19} /></i><i><PenLine size={21} /></i>
        </div>
      </header>
      <AdminContractForm initial={data?.initial ?? null} />
    </div>
    <section className={`${s.metrics} ct-stats`} aria-label="Vue d’ensemble contractuelle" aria-live="polite">
      {stats.map(({ label, icon: Icon, value }, index) => <div key={label}>
        <i><Icon size={21} strokeWidth={1.7} /></i><span>{label}</span><strong>{value}</strong>
        {index > 0 && selected && <small>Version {selected.id}</small>}
      </div>)}
    </section>
    {data ? <>
      <Overview {...data} />
      <VersionHistory data={data} />
      <Registry data={data} />
      <p className="ct-scope">Le registre inclut les professionnels approuvés, même suspendus, et tous les signataires de cette version. Les filtres ne modifient pas le taux de signature.</p>
    </> : <section className={`${s.panel} ${s.empty}`}>
      <FileStack size={32} /><h2>Aucune version publiée</h2>
      <p>La publication nécessite une version de référence pour reprendre la commission et les règles de pénalité.</p>
    </section>}
  </div>;
}
