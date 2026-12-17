import Link from "next/link";
import {
  ArrowUpRight, BriefcaseBusiness, CalendarDays, ChevronDown,
  ContactRound, RotateCcw, Search, SearchX, ShieldBan, ShieldCheck, UserRound, UsersRound,
} from "lucide-react";
import type { AdminUserFilters } from "@/app/lib/admin-users";
import AdminAutoFiltersForm from "./AdminAutoFiltersForm";
import AdminReviewAvatar from "./AdminReviewAvatar";
import DirectoryPagination from "./DirectoryPagination";
import UsersFrame from "./UsersFrame";
import s from "./AdminUsersList.module.css";

type Result = Awaited<ReturnType<typeof import("@/app/lib/admin-users").getAdminUserList>>;
const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Africa/Tunis" });
const numberFormat = new Intl.NumberFormat("fr-FR");
const roles: Record<string, { label: string; icon: typeof UserRound }> = {
  CLIENT: { label: "Client", icon: UserRound },
  PROFESSIONAL: { label: "Prestataire", icon: BriefcaseBusiness },
  ADMIN: { label: "Administrateur", icon: ShieldCheck },
};
const verificationLabel: Record<string, string> = {
  PENDING_VERIFICATION: "Vérification en attente", APPROVED: "Vérifié", REJECTED: "Dossier refusé",
};

export function pageHref(filters: AdminUserFilters, page: number) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.role !== "ALL") params.set("role", filters.role.toLowerCase());
  if (filters.account !== "ALL") params.set("account", filters.account.toLowerCase());
  if (filters.sort !== "newest") params.set("sort", filters.sort);
  params.set("page", String(page));
  return `/admin/utilisateurs?${params.toString()}`;
}

function UserRow({ user }: { user: Result["users"][number] }) {
  const { label, icon: Icon } = roles[user.role] ?? { label: user.role, icon: UserRound };
  return <tr data-role={user.role}>
    <td>
      <div className={s.identity}>
        <AdminReviewAvatar className={s.avatar} userId={user.id} name={user.name} hasPhoto={Boolean(user.profilePhotoMime)} />
        <div>
          <strong>{user.name}</strong>
          {user.role === "PROFESSIONAL" && user.specialty && <small>{user.specialty}</small>}
        </div>
      </div>
    </td>
    <td className={s.contact}>{user.email}<small>{user.phone || "Téléphone non renseigné"}</small></td>
    <td>
      <span className={s.role}><Icon size={13} />{label}</span>
      {user.role === "PROFESSIONAL" && <small className={s.verification}>{verificationLabel[user.status] ?? user.status}</small>}
    </td>
    <td><span className={s.status} data-suspended={user.isSuspended}><i />{user.isSuspended ? "Suspendu" : "Actif"}</span></td>
    <td><CalendarDays size={14} /><time dateTime={user.createdAt.toISOString()}>{dateFormat.format(user.createdAt)}</time></td>
    <td>
      <Link className={s.action} href={`/admin/utilisateurs/${user.id}`} aria-label={`Voir le profil de ${user.name}`}>
        Voir le profil <ArrowUpRight size={15} />
      </Link>
    </td>
  </tr>;
}

export default function AdminUsersList({ filters, result }: { filters: AdminUserFilters; result: Result }) {
  const { counts, users, matching, page, pageCount, pageSize } = result;
  const filtered = Boolean(filters.q || filters.role !== "ALL" || filters.account !== "ALL" || filters.sort !== "newest");
  const stats = [
    { label: "Utilisateurs", value: counts.total, icon: UsersRound },
    { label: "Clients", value: counts.clients, icon: UserRound },
    { label: "Prestataires", value: counts.professionals, icon: BriefcaseBusiness },
    { label: "Comptes suspendus", value: counts.suspended, icon: ShieldBan },
  ];

  return <UsersFrame>
    <section className={s.metrics} aria-label="Comptes par catégorie">
      {stats.map(({ label, value, icon: Icon }) => <div key={label}>
        <i><Icon size={22} strokeWidth={1.7} /></i>
        <span>{label}</span><strong>{numberFormat.format(value)}</strong>
      </div>)}
    </section>

    <section className={s.panel} aria-labelledby="directory-title">
      <AdminAutoFiltersForm action="/admin/utilisateurs" className={s.filters}>
        <div className={s.heading}>
          <ContactRound size={20} /><h2 id="directory-title">Liste des utilisateurs</h2>
          <span role="status">{numberFormat.format(matching)} résultat{matching > 1 ? "s" : ""}</span>
          {filtered && <button type="reset"><RotateCcw size={14} />Réinitialiser</button>}
        </div>
        <label className={s.search}>Recherche
          <Search size={17} />
          <input type="search" name="q" defaultValue={filters.q} placeholder="Nom, e-mail ou téléphone" maxLength={100} />
        </label>
        <label>Rôle
          <select name="role" defaultValue={filters.role}>
            <option value="ALL">Tous les rôles</option><option value="CLIENT">Clients</option>
            <option value="PROFESSIONAL">Prestataires</option><option value="ADMIN">Administrateurs</option>
          </select><ChevronDown size={15} />
        </label>
        <label>Statut du compte
          <select name="account" defaultValue={filters.account}>
            <option value="ALL">Tous les statuts</option><option value="ACTIVE">Actifs</option>
            <option value="SUSPENDED">Suspendus</option>
          </select><ChevronDown size={15} />
        </label>
        <label>Inscription
          <select name="sort" defaultValue={filters.sort}>
            <option value="newest">Plus récents</option><option value="oldest">Plus anciens</option>
          </select><ChevronDown size={15} />
        </label>
      </AdminAutoFiltersForm>

      {!users.length ? <div className={s.empty}>
        {counts.total ? <SearchX size={32} /> : <UsersRound size={32} />}
        <h3>{counts.total ? "Aucun résultat pour ces critères" : "Aucun utilisateur"}</h3>
        <p>{counts.total ? "Modifiez la recherche ou réinitialisez les filtres." : "Les comptes apparaîtront ici après leur inscription."}</p>
      </div> : <table className={`${s.table} ${s.userTable}`} aria-labelledby="directory-title">
        <thead><tr>
          {["Utilisateur", "Coordonnées", "Rôle", "Statut du compte", "Inscription", "Action"].map(title =>
            <th key={title} scope="col">{title}</th>)}
        </tr></thead>
        <tbody key={page}>{users.map(user => <UserRow key={user.id} user={user} />)}</tbody>
      </table>}

      <DirectoryPagination label="Pagination des utilisateurs" page={page} pageCount={pageCount}
        pageSize={pageSize} matching={matching} href={target => pageHref(filters, target)} />
    </section>
  </UsersFrame>;
}
