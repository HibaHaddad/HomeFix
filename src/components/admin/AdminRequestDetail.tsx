import { quoteLabel } from "@/lib/intervention-rules";
import { formatInterventionStatusMessage } from "@/lib/intervention-status-message";
import Link from "next/link";
import {
  ArrowLeft, BriefcaseBusiness, CalendarClock, CalendarDays, CheckCircle2, Clock3,
  Gauge, History, Layers3, Mail, MapPin, MessageSquareText, Package, Phone,
  ReceiptText, ShieldCheck, UserRound, Wrench, type LucideIcon,
} from "lucide-react";
import AdminReviewAvatar from "./AdminReviewAvatar";
import directory from "./AdminUsersList.module.css";
import list from "./AdminRequestList.module.css";
import s from "./AdminRequestDetail.module.css";
import type { getAdminRequestDetail } from "@/app/lib/admin-requests";

type RequestDetail = NonNullable<Awaited<ReturnType<typeof getAdminRequestDetail>>>;
const statusLabels: Record<string, string> = {
  SENT: "Envoyée", QUOTED: "Devis reçu", PRICE_ACCEPTED: "Prix accepté", BOOKED: "Confirmée",
  EN_ROUTE: "En route", IN_PROGRESS: "En cours", COMPLETED: "Terminée", CANCELLED: "Annulée",
  REJECTED: "Refusée", CONVERSATION: "Conversation libre", PROPOSED: "À confirmer",
  COUNTER_PROPOSED: "Contre-proposition", ACCEPTED: "Accepté", CONFIRMED: "Confirmé",
  PAID: "Paiement confirmé", PENDING: "En attente", NEGOTIATING: "En négociation", SUPERSEDED: "Remplacé",
};
const urgencyLabels: Record<string, string> = { NORMAL: "Normale", SOON: "Sous 48 h", URGENT: "Urgente" };
const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Tunis" });
const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Tunis" });
const currencyFormat = new Intl.NumberFormat("fr-TN", { style: "currency", currency: "TND", minimumFractionDigits: 3, maximumFractionDigits: 3 });

function label(value: string) {
  return statusLabels[value] ?? value.replaceAll("_", " ");
}

const dayFormat = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", timeZone: "Africa/Tunis" });
const monthFormat = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "Africa/Tunis" });
const timeFormat = new Intl.DateTimeFormat("fr-FR", { timeStyle: "short", timeZone: "Africa/Tunis" });
const amount = (millimes: number) => currencyFormat.format(millimes / 1000);

function Heading({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return <h2 className={s.heading}><Icon size={19} aria-hidden/>{children}</h2>;
}

function Detail({ title, value, icon: Icon }: { title: string; value: string | null; icon?: LucideIcon }) {
  return <div><dt>{Icon && <Icon size={15} aria-hidden/>}{title}</dt>
    <dd>{value?.trim() ? value : <em>Non renseigné</em>}</dd>
  </div>;
}

function Contact({ person }: { person: RequestDetail["client"] | RequestDetail["professional"] }) {
  const pro = "businessName" in person;
  const business = pro && person.businessName?.trim();
  return <section className={`${s.card} ${s.contact}`} data-role={pro ? "PROFESSIONAL" : "CLIENT"}>
    <div className={s.identity}>
      <AdminReviewAvatar userId={person.id} name={person.name} hasPhoto={Boolean(person.profilePhotoMime)} className={directory.avatar}/>
      <div><h2>{pro ? "Professionnel" : "Client"}</h2><strong>{business || person.name}</strong></div>
    </div>
    {business && business !== person.name && <p><UserRound size={15} aria-label="Contact"/>{person.name}</p>}
    <p><Mail size={15} aria-label="E-mail"/>{person.email || <em>Non renseigné</em>}</p>
    <p><Phone size={15} aria-label="Téléphone"/>{person.phone || <em>Non renseigné</em>}</p>
  </section>;
}

function Reservation({ booking }: { booking: RequestDetail["booking"] }) {
  return <section className={s.card}>
    <Heading icon={CalendarClock}>Réservation</Heading>
    {booking ? <>
      <div className={s.slot}>
        <div className={s.calendar} aria-hidden>
          <b>{monthFormat.format(booking.startsAt)}</b>{dayFormat.format(booking.startsAt)}
        </div>
        <div>
          <strong>{dateFormat.format(booking.startsAt)}</strong>
          <p>{timeFormat.format(booking.startsAt)} – {dateFormat.format(booking.startsAt) === dateFormat.format(booking.endsAt)
            ? timeFormat.format(booking.endsAt) : dateTimeFormat.format(booking.endsAt)}</p>
        </div>
      </div>
      <div className={s.row}>
        <span className={s.badge} data-status={booking.status}>
          {booking.status === "ACCEPTED" ? "Créneau accepté" : booking.status === "CONFIRMED" ? "Confirmée" : label(booking.status)}
        </span>
        <small>Créneau retenu · {booking.holdsSlot ? "Oui" : "Non"}</small>
      </div>
      {booking.reason && <p className={s.note}><b>Motif</b> · {booking.reason}</p>}
    </> : <p className={s.empty}>Aucune réservation associée.</p>}
  </section>;
}

function Quotes({ quotes }: { quotes: RequestDetail["quotes"] }) {
  return <section className={s.card}>
    <div className={s.row}><Heading icon={ReceiptText}>Devis</Heading><b className={s.count}>{quotes.length}</b></div>
    {!quotes.length && <p className={s.empty}>Aucun devis enregistré.</p>}
    {quotes.map((quote) => <article key={quote.id} className={s.quote} data-status={quote.status}>
      <div className={s.row}>
        <h3>{amount(quote.amountMillimes)}</h3>
        <span className={s.badge} data-status={quote.status}>{quote.status === "REJECTED" ? "Refusé" : label(quote.status)}</span>
      </div>
      <p>{quote.details || <em>Aucun détail renseigné</em>}</p>
      {quote.counterAmountMillimes !== null && <div className={s.counter}>Contre-proposition <strong>{amount(quote.counterAmountMillimes)}</strong></div>}
      <dl>
        <Detail title="Création" value={dateTimeFormat.format(quote.createdAt)}/>
        <Detail title="Valide jusqu’au" value={dateTimeFormat.format(quote.validUntil)}/>
      </dl>
    </article>)}
  </section>;
}

const actors: Record<string, { name: string; icon: LucideIcon }> = {
  CLIENT: { name: "Client", icon: UserRound },
  PROFESSIONAL: { name: "Professionnel", icon: BriefcaseBusiness },
  ADMIN: { name: "Administrateur", icon: ShieldCheck },
};

function Timeline({ events }: { events: RequestDetail["events"] }) {
  return <section className={s.card}>
    <Heading icon={History}>Historique de la demande</Heading>
    {!events.length ? <p className={s.empty}>Aucun événement enregistré.</p> :
      <ol className={s.timeline}>{[...events].reverse().map(event => {
        const role = event.actor?.role;
        const actor = role && actors[role];
        const Icon = actor ? actor.icon : Clock3;
        return <li key={event.id} data-role={role}>
          <Icon aria-hidden/>
          <div className={s.row}>
            <strong>{label(event.status)}</strong>
            <time dateTime={event.createdAt.toISOString()}>{dateTimeFormat.format(event.createdAt)}</time>
          </div>
          <p>{event.status === "PAID" ? "Paiement confirmé avec succès" : formatInterventionStatusMessage(event.description)}</p>
          <small>{event.actor ? <><b>{actor ? actor.name : role}</b> {event.actor.name}</> : "Auteur indisponible"}</small>
        </li>;
      })}</ol>}
  </section>;
}

export default function AdminRequestDetail({ request }: { request: RequestDetail }) {
  const { booking, equipment, quotes, status } = request;
  const latest = quotes[0];
  const currentStatus = quoteLabel(status, latest) ?? label(status);
  const isMessage = request.kind === "MESSAGE";
  const kind = isMessage ? "Message / conversation" : request.kind === "INTERVENTION" ? "Intervention" : request.kind;
  const KindIcon = isMessage ? MessageSquareText : Wrench;
  return <div className={`admin-content ${directory.directory} ${s.page}`}>
    <Link href="/admin/demandes" className={s.back}><ArrowLeft size={16} aria-hidden/>Retour aux demandes</Link>
    <header className={`${directory.hero} ${s.hero}`}>
      <div className={s.row}>
        <span>{kind} · {request.kind === "INTERVENTION" ? `INT-${request.id}` : `N° ${request.id}`}</span>
        <div className={`${directory.status} ${list.state} ${s.current}`} data-status={status} data-quote={status === "QUOTED" ? latest?.status : undefined}>
          <i/> {currentStatus}
        </div>
      </div>
      <h1>{request.title}</h1>
      <dl className={s.summary} data-urgency={request.urgency}>
        <Detail icon={Layers3} title="Catégorie" value={request.category}/>
        <Detail icon={Gauge} title="Urgence" value={urgencyLabels[request.urgency] ?? request.urgency}/>
        <Detail icon={ReceiptText} title="Dernier devis" value={latest ? amount(latest.amountMillimes) : "Aucun devis"}/>
        <Detail icon={CalendarDays} title="Rendez-vous" value={!booking ? "Aucun créneau" : booking.status === "CANCELLED" ? "Annulé" : booking.status === "REJECTED" ? "Refusé" : dateTimeFormat.format(booking.startsAt)}/>
      </dl>
    </header>

    <div className={s.layout}>
      <div className={s.main}>
        <section className={s.card}>
          <Heading icon={KindIcon}>{isMessage ? "Message initial" : "Détails de l’intervention"}</Heading>
          <p className={s.description}>{request.message || <em>Aucun texte renseigné.</em>}</p>
          <dl className={s.location}>
            <Detail icon={MapPin} title="Adresse d’intervention" value={request.address}/>
            <Detail icon={CalendarDays} title="Dates souhaitées" value={request.preferredDates}/>
          </dl>
          <div className={s.dates}>
            <small>Créée le {dateTimeFormat.format(request.createdAt)}</small>
            <small>Modifiée le {dateTimeFormat.format(request.updatedAt)}</small>
          </div>
          {request.clientConfirmedAt && <p className={s.confirmation}><CheckCircle2 size={16} aria-hidden/>Fin confirmée par le client le {dateTimeFormat.format(request.clientConfirmedAt)}</p>}
        </section>
        <div className={s.people}><Contact person={request.client}/><Contact person={request.professional}/></div>
        {equipment && <section className={s.card}>
          <Heading icon={Package}>Équipement du client</Heading>
          <dl className={s.equipment}>
            <Detail title="Nom" value={equipment.name}/><Detail title="Catégorie" value={equipment.category}/>
            <Detail title="Marque" value={equipment.brand}/><Detail title="Notes" value={equipment.notes}/>
          </dl>
        </section>}
        <Timeline events={request.events}/>
      </div>
      <aside className={s.side} aria-label="Réservation et devis">
        <Reservation booking={booking}/>
        <Quotes quotes={quotes}/>
      </aside>
    </div>
  </div>;
}
