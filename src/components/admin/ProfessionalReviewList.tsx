import Link from "next/link";
import {
  ArrowUpRight, BadgeCheck, BriefcaseBusiness, ChevronDown, CircleX, Clock3, FileCheck2,
  Mail, MapPin, RotateCcw, Search, SearchX, ShieldBan, UsersRound, Wrench,
} from "lucide-react";
import type { AdminProfessionalFilters, getAdminProfessionalList } from "@/app/lib/admin-professionals";
import AdminAutoFiltersForm from "./AdminAutoFiltersForm";
import AdminReviewAvatar from "./AdminReviewAvatar";
import DirectoryPagination from "./DirectoryPagination";
import UsersFrame from "./UsersFrame";
import s from "./AdminUsersList.module.css";

type Result = Awaited<ReturnType<typeof getAdminProfessionalList>>;
const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Africa/Tunis" });
const timeFormat = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Africa/Tunis",
});
const verification: Record<string, { label: string; icon: typeof Clock3 }> = {
  PENDING_VERIFICATION: { label: "En attente", icon: Clock3 },
  APPROVED: { label: "Approuvé", icon: BadgeCheck },
  REJECTED: { label: "Refusé", icon: CircleX },
};

export function professionalPageHref(filters: AdminProfessionalFilters, page: number) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.specialty) params.set("specialty", filters.specialty);
  if (filters.status !== "ALL") params.set("status", filters.status);
  if (filters.account !== "ALL") params.set("account", filters.account);
  if (filters.sort !== "newest") params.set("sort", filters.sort);
  params.set("page", String(page));
  return `/admin/professionnels?${params.toString()}`;
}

function ProfessionalRow({ person }: { person: Result["professionals"][number] }) {
  const name = person.businessName?.trim() || person.name;
  const href = `/admin/professionnels/${person.id}`;
  const decision = verification[person.status];
  return <tr data-verification={person.status}>
    <td>
      <div className={s.identity}>
        <AdminReviewAvatar className={`${s.avatar} pv-avatar`} userId={person.id} name={name} hasPhoto={Boolean(person.profilePhotoMime)} />
        <div>
          <Link href={href}><strong>{name}</strong></Link>
          {name !== person.name && <small>{person.name}</small>}
          <span className="pv-email"><Mail size={12} />{person.email}</span>
        </div>
      </div>
    </td>
    <td>{person.specialty ? <span className="pv-specialty"><Wrench size={13} />{person.specialty}</span> : "Non renseignée"}</td>
    <td><span className="pv-location"><MapPin size={14} />{person.serviceCity || "Non renseignée"}</span></td>
    <td>
      <time dateTime={person.createdAt.toISOString()}>
        <span className="sr-only">Inscription le </span>{dateFormat.format(person.createdAt)}
        <small>{timeFormat.format(person.createdAt)}</small>
      </time>
    </td>
    <td>
      <span className="pv-decision">
        <span className="sr-only">Vérification du dossier </span>
        {decision && <decision.icon size={14} />}{decision?.label ?? person.status}
      </span>
    </td>
    <td>
      <span className={s.status} data-suspended={person.isSuspended}>
        <span className="sr-only">Compte </span><i />{person.isSuspended ? "Suspendu" : "Actif"}
      </span>
    </td>
    <td>
      <Link href={href} className={s.action} aria-label={`Voir le dossier de ${name}`}>
        Voir le dossier <ArrowUpRight size={15} />
      </Link>
    </td>
  </tr>;
}

export default function ProfessionalReviewList({ filters, result }: { filters: AdminProfessionalFilters; result: Result }) {
  const { professionals, specialties, counts, matching, page, pageCount, pageSize } = result;
  const filtered = Boolean(filters.q || filters.specialty || filters.status !== "ALL" || filters.account !== "ALL" || filters.sort !== "newest");
  const stats = [
    { label: "Tous les professionnels", value: counts.total, icon: UsersRound },
    { label: "En attente", value: counts.pending, icon: Clock3 },
    { label: "Approuvés actifs", value: counts.approved, icon: BadgeCheck },
    { label: "Refusés", value: counts.rejected, icon: CircleX },
    { label: "Suspendus", value: counts.suspended, icon: ShieldBan },
  ];

  return <UsersFrame professionals>
    <section className={`${s.metrics} pv-metrics`} aria-label="Résumé des professionnels">
      {stats.map(({ label, value, icon: Icon }) => <div key={label}>
        <i><Icon size={22} strokeWidth={1.7} /></i>
        <span>{label}</span><strong>{value.toLocaleString("fr-FR")}</strong>
      </div>)}
    </section>

    <section className={s.panel} aria-labelledby="pv-list-title">
      <AdminAutoFiltersForm action="/admin/professionnels" className={`${s.filters} pv-filters`}>
        <div className={`${s.heading} pv-heading`}>
          <FileCheck2 size={22} />
          <div>
            <h2 id="pv-list-title">Dossiers des professionnels</h2>
            <p>Consultez chaque dossier avant de prendre une décision.</p>
          </div>
          <span role="status">{matching.toLocaleString("fr-FR")} résultat{matching > 1 ? "s" : ""}</span>
          {filtered && <button type="reset"><RotateCcw size={14} />Réinitialiser</button>}
        </div>
        <label className={s.search}>Recherche
          <Search size={17} />
          <input type="search" name="q" defaultValue={filters.q} maxLength={100} placeholder="Nom, e-mail ou spécialité" />
        </label>
        <label>Spécialité
          <select name="specialty" defaultValue={filters.specialty}>
            <option value="">Toutes les spécialités</option>
            {filters.specialty && !specialties.includes(filters.specialty) && <option>{filters.specialty}</option>}
            {specialties.map(value => <option value={value} key={value}>{value}</option>)}
          </select><ChevronDown size={15} />
        </label>
        <label>Vérification
          <select name="status" defaultValue={filters.status}>
            <option value="ALL">Tous les statuts</option><option value="PENDING_VERIFICATION">En attente</option>
            <option value="APPROVED">Approuvés</option><option value="REJECTED">Refusés</option>
          </select><ChevronDown size={15} />
        </label>
        <label>Compte
          <select name="account" defaultValue={filters.account}>
            <option value="ALL">Tous les comptes</option><option value="ACTIVE">Actifs</option>
            <option value="SUSPENDED">Suspendus</option>
          </select><ChevronDown size={15} />
        </label>
        <label>Inscription
          <select name="sort" defaultValue={filters.sort}>
            <option value="newest">Plus récents</option><option value="oldest">Plus anciens</option>
          </select><ChevronDown size={15} />
        </label>
      </AdminAutoFiltersForm>

      {!professionals.length ? <div className={s.empty}>
        {counts.total ? <SearchX size={32} /> : <BriefcaseBusiness size={32} />}
        <h3>{counts.total ? "Aucun dossier correspondant" : "Aucune inscription professionnelle"}</h3>
        <p>{counts.total ? "Modifiez la recherche ou réinitialisez les filtres." : "Les nouveaux dossiers apparaîtront ici après leur inscription."}</p>
      </div> : <table className={`${s.table} pv-table`} aria-labelledby="pv-list-title">
        <thead><tr>
          {["Professionnel", "Spécialité", "Zone d’intervention", "Inscription", "Vérification", "Compte", "Actions"].map(title =>
            <th scope="col" key={title}>{title}</th>)}
        </tr></thead>
        <tbody key={page}>{professionals.map(person => <ProfessionalRow key={person.id} person={person} />)}</tbody>
      </table>}
      <DirectoryPagination label="Pagination des professionnels" page={page} pageCount={pageCount}
        pageSize={pageSize} matching={matching} href={target => professionalPageHref(filters, target)} />
    </section>
  </UsersFrame>;
}
