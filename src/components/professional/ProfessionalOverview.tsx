import Link from "next/link";
import {
  ArrowRight, ArrowUpRight, CalendarCheck, CalendarClock, CalendarDays, CheckCircle2,
  ClipboardList, Clock3, FileText, Handshake, Star, Wallet, Wrench,
} from "lucide-react";
import { professionalOverview } from "@/app/lib/professional-overview";
import { tunisTime } from "@/lib/availability";
import { financeMoney } from "@/lib/professional-finance";
import styles from "./ProfessionalOverview.module.css";

const base = "/professionnel";
const tunis = { timeZone: "Africa/Tunis" };
const dateLabel = new Intl.DateTimeFormat("fr-TN", { ...tunis, weekday: "long", day: "numeric", month: "long" });
const shortDate = new Intl.DateTimeFormat("fr-TN", { ...tunis, day: "numeric", month: "short" });
const monthLabel = new Intl.DateTimeFormat("fr-TN", { ...tunis, month: "long", year: "numeric" });
const chartLabel = new Intl.DateTimeFormat("fr", { ...tunis, month: "short" });
const decimal = new Intl.NumberFormat("fr-TN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signedDecimal = new Intl.NumberFormat("fr-TN", { maximumFractionDigits: 1, signDisplay: "exceptZero" });
const percent = new Intl.NumberFormat("fr-TN", { style: "percent", maximumFractionDigits: 0 });
const interventionHref = (id: number) => `${base}/interventions?demande=${id}#intervention-${id}`;

function SectionLink({ to, children }: { to: string; children: React.ReactNode }) {
  return <Link className={styles.sectionLink} href={`${base}/${to}`}>{children}<ArrowUpRight size={14} aria-hidden="true"/></Link>;
}

function RevenueChart({ months }: { months: Awaited<ReturnType<typeof professionalOverview>>["months"] }) {
  const high = Math.max(...months.map(month => month.amount), 0);
  const low = Math.min(...months.map(month => month.amount), 0);
  const range = high - low || 1;
  const zero = high || low ? high / range * 100 : 100;

  return <figure className={styles.chart}>
    <figcaption>Gains nets · 6 derniers mois</figcaption>
    <ol className={styles.chartMonths}>
      {months.map(({ key, from, amount }, index) => {
        const height = Math.abs(amount) / range * 100;
        const label = monthLabel.format(from);
        return <li key={key}>
          <div className={styles.plot}>
            <span aria-hidden="true" className={styles.zeroLine} style={{ top: `${zero}%` }}/>
            <span
              aria-hidden="true"
              className={`${styles.column} ${amount < 0 ? styles.negative : index === months.length - 1 ? styles.currentColumn : ""}`}
              style={{ top: `${zero - (amount > 0 ? height : 0)}%`, height: `${height}%` }}
            />
          </div>
          <span className={styles.monthName} aria-hidden="true">{chartLabel.format(from).replace(".", "")}</span>
          <span className={styles.chartValue}><span className="sr-only">{label} · </span>{financeMoney(amount)}</span>
        </li>;
      })}
    </ol>
    {months.every(month => month.amount === 0) && <p className={styles.chartEmpty}>Aucun gain net sur cette période.</p>}
  </figure>;
}

export default async function ProfessionalOverview({ professionalId, name }: { professionalId: number; name: string }) {
  const now = new Date();
  const data = await professionalOverview(professionalId, now);
  const next = data.appointments[0];
  const priorities = [
    { label: "Demandes à traiter", detail: "Réponse, créneau ou devis à envoyer", count: data.pendingCount, to: "demandes", icon: ClipboardList },
    { label: "Devis à confirmer", detail: "Confirmation du client attendue", count: data.waitingForClient, to: "demandes", icon: FileText },
    { label: "Interventions à terminer", detail: "En route ou en cours", count: data.activeCount, to: "interventions", icon: Wrench },
  ];
  const metrics = [
    { label: "Taux de réalisation", note: "RDV échus terminés", value: data.realization, icon: CheckCircle2 },
    { label: "Ponctualité", note: "Débuts enregistrés à l’heure", value: data.punctuality, icon: Clock3 },
    { label: "Satisfaction client", note: "Notes des avis publiés", value: data.satisfaction === null ? null : data.satisfaction / 5, icon: Star },
  ];
  const stats = [
    { label: "Prochains rendez-vous", value: data.appointmentCount, to: "reservations", icon: CalendarCheck },
    { label: "Demandes à traiter", value: data.pendingCount, to: "demandes", icon: ClipboardList },
    { label: "Interventions terminées", value: data.completedCount, to: "interventions", icon: CheckCircle2 },
  ];

  return <div className={styles.overview}>
    <header className={styles.heading}>
      <div>
        <p className={styles.date}><CalendarDays size={15} aria-hidden="true"/><time dateTime={now.toISOString()}>{dateLabel.format(now)}</time></p>
        <h1>Bonjour, {name}</h1>
        <p className={styles.subtitle}>Pilotez vos revenus, vos rendez-vous et vos interventions.</p>
      </div>
      <Link className={styles.agendaButton} href={`${base}/reservations`}><CalendarDays size={17} aria-hidden="true"/>Ouvrir mon agenda<ArrowRight size={15} aria-hidden="true"/></Link>
    </header>

    <section className={styles.kpis} aria-label="Indicateurs essentiels">
      <Link className={styles.revenue} href={`${base}/revenus?periode=month`}>
        <span className={styles.revenueTop}><span className={styles.revenueIcon}><Wallet size={20} aria-hidden="true"/></span><span className={styles.monthBadge}>{monthLabel.format(now)}</span></span>
        <span className={styles.revenueLabel}>Revenus du mois</span>
        <strong>{financeMoney(data.monthNet)}</strong>
        <span className={styles.revenueNote}>Net après commission, remboursements et pénalités</span>
        <span className={styles.revenueLink}>Détail des revenus <ArrowRight size={15} aria-hidden="true"/></span>
      </Link>
      <Link className={`${styles.kpi} ${styles.balance}`} href={`${base}/revenus`}>
        <span className={styles.kpiTitle}><Wallet size={17} aria-hidden="true"/>Solde disponible</span>
        <strong>{financeMoney(data.balance)}</strong>
        <small>Gains nets confirmés · Stripe en mode test</small>
      </Link>
      <Link className={`${styles.kpi} ${styles.rating}`} href={`${base}/avis`}>
        <span className={styles.kpiTitle}><Star size={17} aria-hidden="true"/>Note moyenne</span>
        <strong>{data.rating === null ? "—" : <>{decimal.format(data.rating)} <small>/ 5</small></>}</strong>
        <small>{data.reviewCount} avis publié{data.reviewCount > 1 ? "s" : ""}</small>
        {data.ratingChange !== null && <small>{signedDecimal.format(data.ratingChange)} pt · avis vs mois précédent</small>}
      </Link>
      {stats.map(({ label, value, to, icon: Icon }) => <Link key={label} className={styles.kpi} href={`${base}/${to}`}>
        <span className={styles.kpiTitle}><Icon size={17} aria-hidden="true"/>{label}</span>
        <strong>{value}</strong>
        {to === "interventions" && <small>Ce mois-ci</small>}
      </Link>)}
    </section>

    <div className={styles.panels}>
      <section className={`${styles.panel} ${styles.appointment}`} aria-labelledby="pro-next-appointment">
        <div className={styles.panelHeading}><h2 id="pro-next-appointment">Mon prochain rendez-vous</h2><CalendarClock size={21} aria-hidden="true"/></div>
        {next ? <>
          <div className={styles.appointmentDetails}>
            <time dateTime={next.startsAt.toISOString()} className={styles.dateTile}>
              <strong>{new Intl.DateTimeFormat("fr-TN", { ...tunis, day: "2-digit" }).format(next.startsAt)}</strong>
              <span>{chartLabel.format(next.startsAt)}</span>
            </time>
            <div><span className={styles.confirmed}>Confirmé</span><h3>{next.request.title}</h3><p>{next.request.client.name}</p><p>{dateLabel.format(next.startsAt)} · {tunisTime(next.startsAt)} – {tunisTime(next.endsAt)}</p></div>
          </div>
          <Link className={styles.detailButton} href={interventionHref(next.requestId)}>Voir les détails <ArrowRight size={16} aria-hidden="true"/></Link>
        </> : <div className={styles.empty}><p>Aucun rendez-vous confirmé à venir.</p><SectionLink to="reservations">Gérer mes disponibilités</SectionLink></div>}
      </section>

      <section className={styles.panel} aria-labelledby="pro-priorities">
        <div className={styles.panelHeading}><h2 id="pro-priorities">Actions prioritaires</h2><ClipboardList size={21} aria-hidden="true"/></div>
        <ul className={styles.actions}>{priorities.map(({ label, detail, count, to, icon: Icon }) => <li key={label}>
          <Link href={`${base}/${to}`}>
            <span className={styles.actionIcon}><Icon size={17} aria-hidden="true"/></span>
            <span><strong>{label}</strong><small>{detail}</small></span>
            <span className={count ? styles.count : styles.zeroCount}>{count}</span>
            <ArrowRight size={15} aria-hidden="true"/>
          </Link>
        </li>)}</ul>
      </section>

      <section className={styles.panel} aria-labelledby="pro-income">
        <div className={styles.panelHeading}><h2 id="pro-income">Mes revenus</h2><SectionLink to="revenus">Historique</SectionLink></div>
        <RevenueChart months={data.months}/>
      </section>

      <section className={styles.panel} aria-labelledby="pro-performance">
        <div className={styles.panelHeading}><h2 id="pro-performance">Mes performances</h2><span className={styles.lightBadge}>Ce mois-ci</span></div>
        <ul className={styles.performance}>{metrics.map(({ label, note, value, icon: Icon }) => <li key={label}>
          <div><Icon size={16} aria-hidden="true"/><strong>{label}</strong><b>{value === null ? "—" : percent.format(value)}</b></div>
          <span className={styles.progress} aria-hidden="true"><i style={{ width: `${(value ?? 0) * 100}%` }}/></span>
          <small>{value === null ? "Données insuffisantes" : note}</small>
        </li>)}</ul>
      </section>

      <section className={`${styles.panel} ${styles.agenda}`} aria-labelledby="pro-agenda">
        <div className={styles.panelHeading}><div><h2 id="pro-agenda">Mon agenda</h2><p>Les 14 prochains jours · Heure de Tunis</p></div><SectionLink to="reservations">Voir l’agenda</SectionLink></div>
        <div className={styles.agendaColumns}>
          <div>
            <h3><Handshake size={17} aria-hidden="true"/>Réservations confirmées</h3>
            {data.agendaAppointments.length ? <ul className={styles.agendaList}>{data.agendaAppointments.map(booking => <li key={booking.requestId}>
              <Link href={interventionHref(booking.requestId)}><time dateTime={booking.startsAt.toISOString()}>{shortDate.format(booking.startsAt)} · {tunisTime(booking.startsAt)}</time><span>{booking.request.title}<small>{booking.request.client.name}</small></span><ArrowRight size={14} aria-hidden="true"/></Link>
            </li>)}</ul> : <p className={styles.agendaEmpty}>Aucune réservation confirmée sur cette période.</p>}
          </div>
          <div>
            <h3><Clock3 size={17} aria-hidden="true"/>Créneaux disponibles</h3>
            {data.freeSlots.length ? <ul className={styles.agendaList}>{data.freeSlots.map(slot => <li key={slot.id}>
              <div><time dateTime={slot.startsAt.toISOString()}>{shortDate.format(slot.startsAt)}</time><span>{tunisTime(slot.startsAt)} – {tunisTime(slot.endsAt)}</span><small>Libre</small></div>
            </li>)}</ul> : <p className={styles.agendaEmpty}>Aucun créneau libre sur cette période.</p>}
          </div>
        </div>
      </section>
    </div>
  </div>;
}
