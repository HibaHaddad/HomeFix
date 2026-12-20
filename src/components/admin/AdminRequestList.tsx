import { quoteLabel } from "@/lib/intervention-rules";
import Link from "next/link";
import {
  ArrowUpRight, Ban, CalendarClock, ChevronDown, CircleCheck, CircleX, ClipboardList,
  ListFilter, MessageSquareText, RotateCcw, Search, SearchX, Siren, Wrench,
} from "lucide-react";
import type { AdminRequestFilters, getAdminRequestList } from "@/app/lib/admin-requests";
import AdminReviewAvatar from "./AdminReviewAvatar";
import DirectoryPagination from "./DirectoryPagination";
import RequestsFrame from "./RequestsFrame";
import s from "./AdminUsersList.module.css";
import r from "./AdminRequestList.module.css";

type Result = Awaited<ReturnType<typeof getAdminRequestList>>;
const statusLabels: Record<string, string> = {
  SENT: "Envoyée", QUOTED: "Devis reçu", PRICE_ACCEPTED: "Prix accepté", BOOKED: "Confirmée",
  EN_ROUTE: "En route", IN_PROGRESS: "En cours", COMPLETED: "Terminée", CANCELLED: "Annulée",
  REJECTED: "Refusée", CONVERSATION: "Conversation libre",
};
const urgencyLabels: Record<string, string> = { NORMAL: "Normale", SOON: "Sous 48 h", URGENT: "Urgente" };
const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Africa/Tunis" });

export function requestPageHref(filters: AdminRequestFilters, page: number) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.status !== "ALL") params.set("status", filters.status);
  if (filters.category) params.set("category", filters.category);
  if (filters.urgency !== "ALL") params.set("urgency", filters.urgency);
  if (filters.type !== "ALL") params.set("type", filters.type);
  if (filters.sort !== "newest") params.set("sort", filters.sort);
  params.set("page", String(page));
  return `/admin/demandes?${params.toString()}`;
}

function RequestRow({ request }: { request: Result["requests"][number] }) {
  const { client, professional, status, urgency, kind, title } = request;
  const message = kind === "MESSAGE";
  const urgent = !message && urgency === "URGENT";
  const business = professional.businessName?.trim();
  return <tr data-urgent={urgent}>
    <td>
      <strong>{title}</strong>
      <small>{request.category || "Sans catégorie"}</small>
    </td>
    <td>
      <div className={s.identity}>
        <AdminReviewAvatar className={`${s.avatar} ${r.avatar}`} userId={client.id} name={client.name}
          hasPhoto={Boolean(client.profilePhotoMime)} />
        <div><strong>{client.name}</strong><small>{client.email}</small></div>
      </div>
    </td>
    <td>
      <div className={s.identity}>
        <AdminReviewAvatar className={`${s.avatar} ${r.avatar}`} userId={professional.id} name={professional.name}
          hasPhoto={Boolean(professional.profilePhotoMime)} />
        <div>
          <strong>{business || professional.name}</strong>
          {business && business !== professional.name && <small>{professional.name}</small>}
        </div>
      </div>
    </td>
    <td>
      <span className={r.kind} data-message={message}>
        {message ? <MessageSquareText size={13} /> : <Wrench size={13} />}
        {message ? "Message" : kind === "INTERVENTION" ? "Intervention" : kind}
      </span>
    </td>
    <td><span className={`${s.status} ${r.state}`} data-status={status}><i />{quoteLabel(status, request.quotes[0]) ?? statusLabels[status] ?? status}</span></td>
    <td><span className={r.priority} data-urgency={urgency}>
      {urgent && <Siren size={14} />}{urgencyLabels[urgency] ?? urgency}
    </span></td>
    <td><time dateTime={request.createdAt.toISOString()}>{dateFormat.format(request.createdAt)}</time></td>
    <td>
      <Link href={`/admin/demandes/${request.id}`} className={s.action} aria-label={`Consulter « ${title} »`}>
        Consulter <ArrowUpRight size={15} />
      </Link>
    </td>
  </tr>;
}

export default function AdminRequestList({ filters, result }: { filters: AdminRequestFilters; result: Result }) {
  const { requests, counts, categories, matching, page, pageCount, pageSize } = result;
  const stats = [
    { label: "Demandes de service", value: counts.total, icon: ClipboardList },
    { label: "En attente", value: counts.pending, icon: CalendarClock },
    { label: "En cours", value: counts.inProgress, icon: Wrench },
    { label: "Terminées", value: counts.completed, icon: CircleCheck },
    { label: "Annulées", value: counts.cancelled, icon: Ban },
    { label: "Refusées", value: counts.rejected, icon: CircleX },
    { label: "Urgentes", value: counts.urgent, icon: Siren },
  ];
  const filtered = Boolean(filters.q || filters.category || filters.status !== "ALL" || filters.urgency !== "ALL" || filters.type !== "ALL");

  return <RequestsFrame total={counts.total}>
    <section className={`${s.metrics} ${r.stats}`} aria-label="Demandes de service hors conversations libres">
      {stats.map(({ label, value, icon: Icon }) => <div key={label}>
        <i><Icon size={20} strokeWidth={1.8} /></i>
        <span>{label}</span><strong>{value.toLocaleString("fr-FR")}</strong>
      </div>)}
    </section>

    <section className={s.panel} aria-labelledby="requests-title">
      <form key={requestPageHref(filters, page)} className={`${s.filters} ${r.controls}`} action="/admin/demandes" method="get">
        <div className={s.heading}>
          <ClipboardList size={20} /><h2 id="requests-title">Demandes et messages</h2>
          <span role="status">{matching.toLocaleString("fr-FR")} résultat{matching > 1 ? "s" : ""}</span>
          {(filtered || filters.sort !== "newest") && <Link className={r.reset} href="/admin/demandes" scroll={false}>
            <RotateCcw size={14} />Réinitialiser
          </Link>}
        </div>
        <label className={s.search}>Recherche
          <Search size={17} />
          <input type="search" name="q" defaultValue={filters.q} maxLength={100} placeholder="Titre, client, e-mail ou professionnel…" />
        </label>
        <label>Type
          <select name="type" defaultValue={filters.type}>
            <option value="ALL">Tous les types</option><option value="SERVICE">Demandes de service</option>
            <option value="MESSAGE">Messages</option>
          </select><ChevronDown size={15} />
        </label>
        <label>Statut
          <select name="status" defaultValue={filters.status}>
            <option value="ALL">Tous les statuts</option>
            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select><ChevronDown size={15} />
        </label>
        <label>Catégorie
          <select name="category" defaultValue={filters.category}>
            <option value="">Toutes les catégories</option>
            {filters.category && !categories.includes(filters.category) && <option>{filters.category}</option>}
            {categories.map(category => <option key={category} value={category}>{category}</option>)}
          </select><ChevronDown size={15} />
        </label>
        <label>Urgence
          <select name="urgency" defaultValue={filters.urgency}>
            <option value="ALL">Toutes</option>
            {Object.entries(urgencyLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select><ChevronDown size={15} />
        </label>
        <label>Création
          <select name="sort" defaultValue={filters.sort}>
            <option value="newest">Plus récentes</option><option value="oldest">Plus anciennes</option>
          </select><ChevronDown size={15} />
        </label>
        <button type="submit" className={r.submit}><ListFilter size={17} />Filtrer</button>
      </form>

      {!requests.length ? <div className={s.empty}>
        {filtered ? <SearchX size={32} /> : <ClipboardList size={32} />}
        <h3>{filtered ? "Aucun résultat correspondant" : "Aucune demande enregistrée"}</h3>
        <p>{filtered ? "Modifiez la recherche ou réinitialisez les filtres." : "Les demandes et messages apparaîtront ici dès leur création."}</p>
      </div> : <table className={`${s.table} ${r.list}`} aria-labelledby="requests-title">
        <thead><tr>
          {["Demande", "Client", "Professionnel", "Type", "Statut", "Urgence", "Création", "Action"].map(label =>
            <th scope="col" key={label}>{label}</th>)}
        </tr></thead>
        <tbody key={page}>{requests.map(request => <RequestRow key={request.id} request={request} />)}</tbody>
      </table>}
      <DirectoryPagination label="Pagination des demandes" page={page} pageCount={pageCount}
        pageSize={pageSize} matching={matching} href={target => requestPageHref(filters, target)} />
    </section>
  </RequestsFrame>;
}
