import { formatInterventionStatusMessage } from "@/lib/intervention-status-message";
import Link from "next/link";
import { useState } from "react";
import {
  Banknote, CalendarDays, Check, ChevronDown, CircleCheck, History, MapPin,
  MessageSquare, Navigation, Wrench,
} from "lucide-react";
import { InterventionCard, ProfessionalProgress } from "@/components/client/ConversationInterventions";
import { tunisDay, tunisTime } from "@/lib/availability";
import { money, statusLabels } from "@/lib/client-domain";
import type { ProfessionalRequest } from "./ProfessionalRequests";
import styles from "./ProfessionalRequests.module.css";
import tracker from "./TrackerCard.module.css";

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Tunis", dateStyle: "medium", timeStyle: "short", hourCycle: "h23",
});
const dateLabel = (value: string) => dateFormat.format(new Date(value));

export const stages = [
  { value: "BOOKED", label: "Programmées", title: "Programmée", icon: CalendarDays },
  { value: "EN_ROUTE", label: "En route", title: "En route", icon: Navigation },
  { value: "IN_PROGRESS", label: "En cours", title: "En cours", icon: Wrench },
  { value: "COMPLETED", label: "Terminées", title: "Terminée", icon: CircleCheck },
];

export default function TrackerCard({ request: r, selected }: { request: ProfessionalRequest; selected: boolean }) {
  const [panel, setPanel] = useState<"details" | "history" | null>(selected ? "details" : null);
  const [showDetails, setShowDetails] = useState(selected);
  const current = stages.findIndex(stage => stage.value === r.status);
  const quote = r.quotes.find(q => q.status === "ACCEPTED");
  const initials = r.client.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  const { booking } = r;
  const details = `details-${r.id}`;
  const history = `history-${r.id}`;

  return <article id={`intervention-${r.id}`} className={`${styles.card} ${tracker.card}`} data-stage={r.status}>
    <header className={styles.cardHead}>
      <span className={styles.avatar} aria-hidden="true">{initials}</span>
      <div><div className={styles.client}>{r.client.name}</div><h2>{r.title}</h2></div>
      <span className={styles.badge} data-status={r.status}>{stages[current].title}</span>
    </header>
    <div className={tracker.meta}>
      <span><MapPin size={15}/>{r.address || "Adresse à préciser"}</span>
      <span><CalendarDays size={15}/>{booking ? <time dateTime={booking.startsAt}>
        {dateLabel(booking.startsAt)} – {tunisDay(booking.startsAt) === tunisDay(booking.endsAt)
          ? tunisTime(booking.endsAt) : dateLabel(booking.endsAt)}
      </time> : "Rendez-vous non renseigné"}</span>
      <span><Banknote size={16}/>Montant convenu <strong>{quote ? money(quote.amountMillimes) : "Non renseigné"}</strong></span>
    </div>
    <ol className={tracker.track} aria-label="Progression de l’intervention">
      {stages.map(({ value, title, icon: Icon }, index) => <li key={value}
        aria-current={current === index ? "step" : undefined} data-done={index < current}>
        <span>{index < current ? <Check size={15}/> : <Icon size={15}/>}</span>{title}
      </li>)}
    </ol>
    <div className={tracker.actions}>
      <ProfessionalProgress key={r.status} r={r}/>
      <Link href={`/professionnel/messagerie?demande=${r.conversationId ?? r.id}`}>
        <MessageSquare size={16}/>Ouvrir la conversation
      </Link>
      <div className={styles.controls}>
        <button aria-controls={details} aria-expanded={panel === "details"}
          onClick={() => { setShowDetails(true); setPanel(panel === "details" ? null : "details"); }}>Détails<ChevronDown size={15}/></button>
        <button aria-controls={history} aria-expanded={panel === "history"}
          onClick={() => setPanel(panel === "history" ? null : "history")}><History size={15}/>Historique<ChevronDown size={15}/></button>
      </div>
    </div>
    <div id={details} className={styles.details} inert={panel !== "details"} data-open={panel === "details"}>
      <div>
        {booking && <p className={tracker.booking}>Rendez-vous · {statusLabels[booking.status] || booking.status}</p>}
        {showDetails && <InterventionCard r={r} professional bodyOnly separateProgress/>}
      </div>
    </div>
    <div id={history} className={styles.details} inert={panel !== "history"} data-open={panel === "history"}>
      <div>
        {r.events.length ? <ol className={tracker.history}>
          {r.events.map(event => <li key={event.id}><time dateTime={event.createdAt}>{dateLabel(event.createdAt)}</time>
            {formatInterventionStatusMessage(event.description)}</li>)}
        </ol> : <p className={tracker.booking}>Aucun événement enregistré.</p>}
      </div>
    </div>
  </article>;
}
