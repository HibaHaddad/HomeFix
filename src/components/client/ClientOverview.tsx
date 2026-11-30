import Link from "next/link";
import {
  ArrowRight, ArrowUpRight, Bell, CalendarCheck, CalendarDays, Check, CircleCheck, ClipboardList,
  Clock3, CreditCard, FileText, Heart, House, Search, Wrench,
} from "lucide-react";
import { clientOverview } from "@/app/lib/client-overview";
import { tunisDay, tunisTime } from "@/lib/availability";
import { getInterventionProgress } from "@/lib/intervention-progress";
import { money, statusLabels } from "@/lib/client-domain";
import WorkspaceForm from "./WorkspaceForm";
import ClientOverviewUpdates from "./ClientOverviewUpdates";
import styles from "./ClientOverview.module.css";

const base = "/dashboard";
const zone = { timeZone: "Africa/Tunis" };
const longDate = new Intl.DateTimeFormat("fr-TN", { ...zone, weekday: "long", day: "numeric", month: "long" });
const shortDate = new Intl.DateTimeFormat("fr-TN", { ...zone, day: "numeric", month: "short" });
const dayNumber = new Intl.DateTimeFormat("fr-TN", { ...zone, day: "2-digit" });
const monthShort = new Intl.DateTimeFormat("fr", { ...zone, month: "short" });
const monthLong = new Intl.DateTimeFormat("fr-TN", { ...zone, month: "long", year: "numeric" });
const interventionHref = (id: number) => `${base}/interventions?demande=${id}#intervention-${id}`;
const steps = [
  { label: "Demande", icon: ClipboardList },
  { label: "Devis", icon: FileText },
  { label: "Rendez-vous", icon: CalendarCheck },
  { label: "Intervention", icon: Wrench },
  { label: "Terminée", icon: CircleCheck },
];

function SectionLink({ to, children }: { to: string; children: React.ReactNode }) {
  return <Link className={styles.sectionLink} href={`${base}/${to}`}>{children}<ArrowUpRight size={14} aria-hidden="true"/></Link>;
}

function Avatar({ id, name, photo, animate = false }: { id: number; name: string; photo: boolean; animate?: boolean }) {
  return <span className={`${styles.avatar} ${animate ? styles.animatedAvatar : ""}`} aria-hidden="true">
    {name.trim()[0]?.toLocaleUpperCase("fr")}
    {photo && <span style={{ backgroundImage: `url(/api/client/professionnels/${id}/photo)` }}/>}
  </span>;
}

type OverviewData = Awaited<ReturnType<typeof clientOverview>>;

function ActiveIntervention({ item }: { item: NonNullable<OverviewData["intervention"]> }) {
  const progress = getInterventionProgress({ status: item.status, booking: item.booking, quotes: [], events: [] });
  const step = [0, 1, 1, 2, 3, 3, 4][progress.index];
  const name = item.professional.businessName || item.professional.name;
  const booked = item.booking && !["CANCELLED", "REJECTED"].includes(item.booking.status) ? item.booking : null;
  const running = ["EN_ROUTE", "IN_PROGRESS"].includes(item.status);
  const trackable = ["BOOKED", "EN_ROUTE", "IN_PROGRESS"].includes(item.status);
  const href = trackable ? interventionHref(item.id) : `${base}/messagerie?demande=${item.conversationId ?? item.id}`;

  return <>
    <div className={styles.activeDetails}>
      <Avatar id={item.professional.id} name={name} photo={Boolean(item.professional.profilePhotoMime)} animate={running}/>
      <div>
        <h3>{item.title}</h3>
        <p>{name}</p>
      </div>
    </div>
    <p className={styles.activeDate}><CalendarDays size={15} aria-hidden="true"/>
      {booked ? <time dateTime={booked.startsAt.toISOString()}>{longDate.format(booked.startsAt)} · {tunisTime(booked.startsAt)} – {tunisTime(booked.endsAt)}</time>
        : <span>Demande du <time dateTime={item.createdAt.toISOString()}>{shortDate.format(item.createdAt)}</time> · Rendez-vous à convenir</span>}
    </p>
    <ol className={styles.steps} aria-label="Progression de l’intervention">
      {steps.map(({ label, icon: Icon }, index) => <li key={label} data-state={index < step ? "done" : index === step ? "current" : undefined} aria-current={index === step ? "step" : undefined}>
        <span>{index < step ? <Check size={16} aria-hidden="true"/> : <Icon size={16} aria-hidden="true"/>}</span>{label}
      </li>)}
    </ol>
    <Link href={href} className={styles.primary}>{trackable ? "Suivre mon intervention" : "Voir ma demande"}<ArrowRight size={15} aria-hidden="true"/></Link>
  </>;
}

function SpendingChart({ months }: { months: OverviewData["months"] }) {
  const max = Math.max(...months.map(month => month.amount), 0);
  return <figure className={styles.chart}>
    <figcaption>Montants réglés, après remboursements · Stripe en mode test</figcaption>
    <ol className={styles.chartMonths}>
      {months.map(({ from, amount }, index) => <li key={from.toISOString()}>
        <div className={styles.plot} aria-hidden="true"><i className={index === months.length - 1 ? styles.currentBar : undefined} style={{ height: `${max ? amount / max * 100 : 0}%` }}/></div>
        <span aria-hidden="true">{monthShort.format(from).replace(".", "")}</span>
        <strong><span className="sr-only">{monthLong.format(from)} · </span>{money(amount)}</strong>
      </li>)}
    </ol>
    {!max && <p className={styles.emptyNote}>Aucun montant réglé sur cette période.</p>}
  </figure>;
}

export default async function ClientOverview({ clientId, name }: { clientId: number; name: string }) {
  const now = new Date();
  const data = await clientOverview(clientId, now);
  const { intervention, quote, payment, confirmation } = data;
  const stats = [
    { title: "Interventions en cours", value: data.activeCount, href: "demandes", icon: Wrench, tone: styles.mint },
    { title: "Prochains rendez-vous", value: data.appointmentCount, href: "reservations", icon: CalendarDays, tone: styles.sand },
    { title: "Devis en attente", value: data.quoteCount, href: "devis", icon: FileText, tone: styles.peach },
    { title: "Dépenses du mois", value: money(data.months[5].amount), href: "paiements", icon: CreditCard, tone: styles.mint, note: "Stripe en mode test" },
  ];
  const actions = [
    quote && { label: "Devis à examiner", icon: FileText, count: data.quoteCount, detail: `${quote.request.title} · ${money(quote.amountMillimes)}`, href: `${base}/devis?demande=${quote.request.id}#devis-${quote.id}` },
    confirmation && { label: "Fin d’intervention à confirmer", icon: CircleCheck, count: data.confirmCount, detail: confirmation.title, href: interventionHref(confirmation.id), confirmId: confirmation.id },
    payment && { label: "Paiement à effectuer", icon: CreditCard, count: data.paymentCount, detail: `${payment.quote.request.title} · ${money(payment.totalMillimes - payment.paidMillimes)}`, href: `${base}/paiements/${payment.quote.request.id}` },
  ].filter(action => action !== null);
  const favorites = data.favorites.flatMap(favorite => favorite.professional ? [favorite.professional] : []).slice(0, 3);
  const today = tunisDay(now);

  return <div className={styles.overview}>
    <ClientOverviewUpdates/>
    <header className={styles.heading}>
      <div><h1>Bonjour, {name.trim().split(/\s+/)[0]}</h1><p>Retrouvez le suivi de vos projets et vos prochains rendez-vous.</p></div>
      <Link href={`${base}/professionnels`} className={styles.search}><Search size={17} aria-hidden="true"/>Trouver un professionnel<ArrowRight size={15} aria-hidden="true"/></Link>
    </header>

    <section className={styles.kpis} aria-label="Votre activité en chiffres">
      {stats.map(({ title, value, href, icon: Icon, tone, note }) => <Link className={`${styles.kpi} ${tone}`} href={`${base}/${href}`} key={href}>
        <span className={styles.kpiTop}><span className={styles.kpiIcon}><Icon size={19} aria-hidden="true"/></span><ArrowUpRight size={15} aria-hidden="true"/></span>
        <span className={styles.kpiLabel}>{title}</span><strong>{value}</strong>{note && <small>{note}</small>}
      </Link>)}
    </section>

    <div className={styles.grid}>
      <section className={`${styles.panel} ${styles.active}`} aria-labelledby="client-active-title">
        <div className={styles.panelHeading}><h2 id="client-active-title">Mon intervention en cours</h2>{intervention
          ? <span className={styles.status}><i aria-hidden="true"/>{statusLabels[intervention.status]}</span>
          : <Wrench size={19} aria-hidden="true"/>}</div>
        {intervention ? <ActiveIntervention item={intervention}/> : <div className={styles.activeEmpty}>
          <span className={styles.emptyIcon}><Wrench size={21} aria-hidden="true"/></span>
          <div><h3>Aucune intervention en cours</h3><p>Le suivi de votre prochain projet apparaîtra ici.</p><SectionLink to="professionnels">Trouver un professionnel</SectionLink></div>
        </div>}
      </section>

      <section className={`${styles.panel} ${styles.priorities}`} aria-labelledby="client-actions-title">
        <div className={styles.panelHeading}><h2 id="client-actions-title">Mes actions prioritaires</h2><Bell size={19} aria-hidden="true"/></div>
        {actions.length ? <ul className={styles.rows}>{actions.map(({ label, icon: Icon, href, detail, count, confirmId }) => <li key={label}>
          <div className={styles.actionRow}>
            <Link href={href} className={styles.rowLink}>
              <span className={styles.rowIcon}><Icon size={17} aria-hidden="true"/></span>
              <span className={styles.rowText}><strong>{label}</strong><small>{detail}</small></span>
              <span className={styles.count}>{count}</span><ArrowRight size={14} aria-hidden="true"/>
            </Link>
            {confirmId && <WorkspaceForm action="intervention.confirm" values={{ requestId: confirmId }} label="Confirmer la fin" success="Fin d’intervention confirmée." confirm="Confirmer que cette intervention est terminée ?" className={styles.confirmForm}/>}
          </div>
        </li>)}</ul> : <div className={styles.empty}><CircleCheck size={20} aria-hidden="true"/><p>Aucune action à effectuer pour le moment.</p></div>}
      </section>

      <section className={styles.panel} aria-labelledby="client-agenda-title">
        <div className={styles.panelHeading}><h2 id="client-agenda-title">Mes prochains rendez-vous</h2><SectionLink to="reservations">Mon agenda</SectionLink></div>
        {data.appointments.length ? <ul className={styles.rows}>{data.appointments.map(({ request, startsAt, endsAt }) => <li key={request.id}>
          <Link className={styles.rowLink} href={interventionHref(request.id)}>
            <time dateTime={startsAt.toISOString()} className={styles.dateTile}><strong>{dayNumber.format(startsAt)}</strong><small>{monthShort.format(startsAt)}</small></time>
            <span className={styles.rowText}><strong>{request.title}</strong><small>{request.professional.businessName || request.professional.name} · {tunisTime(startsAt)} – {tunisTime(endsAt)}</small></span>
            <ArrowRight size={15} aria-hidden="true"/>
          </Link>
        </li>)}</ul> : <div className={styles.empty}><CalendarDays size={20} aria-hidden="true"/><p>Aucun rendez-vous confirmé à venir.</p></div>}
      </section>

      <section className={styles.panel} aria-labelledby="client-home-title">
        <div className={styles.panelHeading}><h2 id="client-home-title">Mon logement</h2><SectionLink to="logement">Gérer</SectionLink></div>
        {data.equipmentCount ? <>
          <p className={styles.homeCount}><House size={16} aria-hidden="true"/>{data.equipmentCount} équipement{data.equipmentCount > 1 ? "s enregistrés" : " enregistré"}</p>
          <ul className={styles.equipment}>{data.equipment.map(item => <li key={item.id}><Link href={`${base}/logement#equipement-${item.id}`}>{item.name}</Link></li>)}</ul>
          <h3 className={styles.reminderHeading}>Rappels d’entretien</h3>
          {data.reminders.length ? <ul className={styles.rows}>{data.reminders.map(item => <li key={item.id}>
            <Link className={styles.rowLink} href={`${base}/logement#equipement-${item.equipment.id}`}>
              <span className={styles.rowIcon}><Clock3 size={16} aria-hidden="true"/></span>
              <span className={styles.rowText}><strong>{item.title}</strong><small>{item.equipment.name}{item.intervalMonths ? ` · Tous les ${item.intervalMonths} mois` : ""}</small></span>
              <time dateTime={item.dueAt.toISOString()} className={tunisDay(item.dueAt) < today ? styles.dueLate : styles.due}>
                {tunisDay(item.dueAt) < today && <span className="sr-only">En retard · </span>}{shortDate.format(item.dueAt)}
              </time>
            </Link>
          </li>)}</ul> : <p className={styles.emptyNote}>Aucun rappel d’entretien programmé.</p>}
        </> : <div className={styles.empty}><House size={20} aria-hidden="true"/><p>Aucun équipement enregistré.</p><SectionLink to="logement">Ajouter un équipement</SectionLink></div>}
      </section>

      <section className={styles.panel} aria-labelledby="client-spending-title">
        <div className={styles.panelHeading}><div><h2 id="client-spending-title">Mes dépenses</h2><p>Les 6 derniers mois</p></div><SectionLink to="paiements">Mes factures</SectionLink></div>
        <SpendingChart months={data.months}/>
      </section>

      <section className={styles.panel} aria-labelledby="client-favorites-title">
        <div className={styles.panelHeading}><h2 id="client-favorites-title">Professionnels favoris</h2><SectionLink to="favoris">Tout voir</SectionLink></div>
        {favorites.length ? <ul className={styles.rows}>{favorites.map(professional => {
          const name = professional.businessName || professional.name;
          return <li key={professional.id}><Link className={styles.rowLink} href={`${base}/professionnels/${professional.id}`}>
            <Avatar id={professional.id} name={name} photo={professional.hasPhoto}/>
            <span className={styles.rowText}><strong>{name}</strong>{professional.specialty && <small>{professional.specialty}</small>}</span>
            <ArrowRight size={15} aria-hidden="true"/>
          </Link></li>;
        })}</ul> : <div className={styles.empty}><Heart size={20} aria-hidden="true"/><p>{data.favorites.length ? "Aucun profil favori actuellement disponible." : "Vous n’avez pas encore de favori."}</p><SectionLink to={data.favorites.length ? "favoris" : "professionnels"}>{data.favorites.length ? "Gérer mes favoris" : "Explorer les professionnels"}</SectionLink></div>}
      </section>
    </div>
  </div>;
}
