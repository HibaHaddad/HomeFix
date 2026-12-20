import Link from "next/link";
import {
  ArrowRight, ArrowUpRight, Bell, CalendarCheck, CalendarDays, Check, CircleCheck, ClipboardList,
  Clock3, CreditCard, FileText, Heart, House, MessageCircle, Navigation, Sparkles, Search, Wrench,
} from "lucide-react";
import { clientOverview } from "@/app/lib/client-overview";
import { tunisDay, tunisTime } from "@/lib/availability";
import { quoteLabel } from "@/lib/intervention-rules";
import { getInterventionProgress, interventionSteps } from "@/lib/intervention-progress";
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
const stepIcons = [ClipboardList, FileText, CircleCheck, CalendarCheck, Navigation, Wrench, CircleCheck];
const shortcuts = [
  { to: "professionnels", label: "Recherche", icon: Search },
  { to: "messagerie", label: "Messagerie", icon: MessageCircle },
  { to: "reservations", label: "Agenda", icon: CalendarDays },
  { to: "assistant", label: "Assistant IA", icon: Sparkles },
];

function Skyline() {
  return <svg className={styles.skyline} viewBox="0 0 540 180" fill="none" aria-hidden="true">
    <circle cx="325" cy="91" r="72" stroke="currentColor" opacity=".26"/>
    <circle cx="325" cy="91" r="95" stroke="currentColor" opacity=".15"/>
    <circle cx="325" cy="91" r="51" fill="currentColor"/>
    <path d="M0 160Q130 64 260 131T540 69V180H0Z" fill="#304965"/>
    <path d="M60 180V142H165V105H232V144H340V116H420V92H540V180" fill="#203b59"/>
    <g stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" fill="#101f36">
      <path d="M100 181V157H193V92H295V128H365V83H457V144H548V181"/>
      <path d="M203 92a41 41 0 0 1 82 0ZM244 51V38M189 92H299V98H189ZM361 83H461V89H361Z"/>
      <path d="M382 83V51H440V83M378 51H444V46H378ZM399 83V70a12 12 0 0 1 24 0V83"/>
      {[206, 235, 264, 373, 402, 431].map(x => <path key={x} d={`M${x} 181v-54a9 9 0 0 1 18 0v54`} fill="#203b59"/>)}
      <path d="M142 181V144H196V181M138 144H200V139H138ZM312 181V158a15 15 0 0 1 30 0V181"/>
      <path d="M478 181Q490 108 484 65M484 65Q461 42 440 73Q463 60 484 65Q462 61 454 95Q467 74 484 65Q507 69 519 93Q511 60 484 65Q509 45 535 64Q512 31 484 65Q481 37 452 32Q474 47 484 65Q486 36 511 25Q484 29 484 65Z"/>
    </g>
    <path stroke="currentColor" d="M133 53q8-3 13 4q3-9 12-10M168 33q6-2 10 3q2-6 9-7"/>
  </svg>;
}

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
  const progress = getInterventionProgress({ status: item.status, booking: item.booking, quotes: item.quotes, events: [] });
  const step = progress.index;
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
      {interventionSteps.map((label, index) => {
        const Icon = stepIcons[index];
        return <li key={label} data-state={index < step ? "done" : index === step ? "current" : undefined} aria-current={index === step ? "step" : undefined}>
        <span>{index < step ? <Check size={16} aria-hidden="true"/> : <Icon size={16} aria-hidden="true"/>}</span>{index === step ? quoteLabel(item.status, item.quotes[0]) ?? label : label}
        </li>;
      })}
    </ol>
    <Link href={href} className={styles.primary}>{trackable ? "Suivre mon intervention" : "Voir ma demande"}<ArrowRight size={15} aria-hidden="true"/></Link>
  </>;
}

function SpendingChart({ months }: { months: OverviewData["months"] }) {
  const total = months.reduce((sum, month) => sum + month.amount, 0);
  const max = Math.max(...months.map(month => month.amount), 0);
  return <figure className={styles.chart}>
    <figcaption><strong>{money(total)}</strong> Réglés après remboursements</figcaption>
    {max > 0 ?
    <ol className={styles.chartMonths}>
      {months.map(({ from, amount }, index) => <li key={from.toISOString()} tabIndex={0} aria-label={monthLong.format(from) + " · " + money(amount)}>
        <div className={styles.plot} aria-hidden="true"><i className={index === months.length - 1 ? styles.currentBar : undefined} style={{ minHeight: amount ? 3 : 0, height: `${max ? amount / max * 100 : 0}%` }}/></div>
        <span aria-hidden="true">{monthShort.format(from).replace(".", "")}</span>
        <strong aria-hidden="true">{monthLong.format(from)}<br/>{money(amount)}</strong>
      </li>)}
    </ol>
    : <div className={styles.empty}><CreditCard size={22} aria-hidden="true"/><p>Aucun règlement sur cette période.</p><SectionLink to="paiements">Voir mes paiements</SectionLink></div>}
  </figure>;
}

export default async function ClientOverview({ clientId, name }: { clientId: number; name: string }) {
  const now = new Date();
  const data = await clientOverview(clientId, now);
  const { intervention, quote, payment, confirmation } = data;
  const stats = [
    { title: "Interventions en cours", value: data.activeCount, href: "demandes", icon: Wrench },
    { title: "Prochains rendez-vous", value: data.appointmentCount, href: "reservations", icon: CalendarDays },
    { title: "Devis en attente", value: data.quoteCount, href: "devis", icon: FileText },
    { title: "Dépenses du mois", value: money(data.months[5].amount), href: "paiements", icon: CreditCard },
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
      <Skyline/>
      <time dateTime={today}><CalendarDays size={14} aria-hidden="true"/>{longDate.format(now)}</time>
      <h1>Bonjour{name.trim() && <>, <span>{name.trim().split(/\s+/)[0]}</span></>}</h1>
      <Link href={`${base}/professionnels`} className={styles.search}><Search size={17} aria-hidden="true"/>Trouver un professionnel<ArrowRight size={15} aria-hidden="true"/></Link>
    </header>

    <section className={styles.kpis} aria-label="Votre activité en chiffres">
      {stats.map(({ title, value, href, icon: Icon }) => <Link className={styles.kpi} href={`${base}/${href}`} key={href}>
        <span className={styles.kpiTop}><span className={styles.kpiIcon}><Icon size={19} aria-hidden="true"/></span><ArrowUpRight size={15} aria-hidden="true"/></span>
        <span className={styles.kpiLabel}>{title}</span><strong>{value}</strong>
      </Link>)}
    </section>

    <div className={styles.grid}>
      <section className={`${styles.panel} ${styles.active}`} aria-labelledby="client-active-title">
        <div className={styles.panelHeading}><h2 id="client-active-title">Intervention en cours</h2>{intervention
          ? <span className={styles.status}><i aria-hidden="true"/>{quoteLabel(intervention.status, intervention.quotes[0]) ?? statusLabels[intervention.status]}</span>
          : <Wrench size={19} aria-hidden="true"/>}</div>
        {intervention ? <ActiveIntervention item={intervention}/> : <div className={styles.activeEmpty}>
          <span className={styles.emptyIcon}><Wrench size={21} aria-hidden="true"/></span>
          <div><h3>Aucune intervention en cours</h3><p>Le suivi de votre prochain projet apparaîtra ici.</p><SectionLink to="professionnels">Trouver un professionnel</SectionLink></div>
        </div>}
      </section>

      <section className={`${styles.panel} ${styles.priorities}`} aria-labelledby="client-actions-title">
        <div className={styles.panelHeading}><h2 id="client-actions-title">Actions prioritaires</h2><Bell size={19} aria-hidden="true"/></div>
        {actions.length ? <ul className={styles.rows}>{actions.map(({ label, icon: Icon, href, detail, count, confirmId }) => <li key={label}>
          <div className={styles.actionRow}>
            <Link href={href} className={styles.rowLink}>
              <span className={styles.rowIcon}><Icon size={17} aria-hidden="true"/></span>
              <span className={styles.rowText}><strong>{label}</strong><small>{detail}</small></span>
              <span className={styles.count}>{count}</span><ArrowRight size={14} aria-hidden="true"/>
            </Link>
            {confirmId && <WorkspaceForm action="intervention.confirm" values={{ requestId: confirmId }} label="Confirmer la fin" success="Fin d’intervention confirmée." confirm="Confirmer que cette intervention est terminée ?" className={styles.confirmForm}/>}
          </div>
        </li>)}</ul> : <div className={styles.empty}><CircleCheck size={20} aria-hidden="true"/><p>Tout est à jour.</p><SectionLink to="demandes">Voir mes demandes</SectionLink></div>}
      </section>

      <section className={styles.panel} aria-labelledby="client-agenda-title">
        <div className={styles.panelHeading}><h2 id="client-agenda-title">Prochains rendez-vous</h2><SectionLink to="reservations">Mon agenda</SectionLink></div>
        {data.appointments.length ? <ul className={styles.rows}>{data.appointments.map(({ request, startsAt, endsAt }) => <li key={request.id}>
          <Link className={styles.rowLink} href={interventionHref(request.id)}>
            <time dateTime={startsAt.toISOString()} className={styles.dateTile}><strong>{dayNumber.format(startsAt)}</strong><small>{monthShort.format(startsAt)}</small></time>
            <span className={styles.rowText}><strong>{request.title}</strong><small>{request.professional.businessName || request.professional.name} · {tunisTime(startsAt)} – {tunisTime(endsAt)}</small></span>
            <ArrowRight size={15} aria-hidden="true"/>
          </Link>
        </li>)}</ul> : <div className={styles.empty}><CalendarDays size={20} aria-hidden="true"/><p>Aucun rendez-vous confirmé à venir.</p><SectionLink to="demandes">Suivre mes demandes</SectionLink></div>}
      </section>

      <section className={`${styles.panel} ${styles.home}`} aria-labelledby="client-home-title">
        <div className={styles.panelHeading}><h2 id="client-home-title"><House size={19} aria-hidden="true"/>Mon logement</h2><SectionLink to="logement">Gérer</SectionLink></div>
        {data.equipmentCount ? <>
          <p className={styles.homeCount}>{data.equipmentCount} équipement{data.equipmentCount > 1 ? "s enregistrés" : " enregistré"}</p>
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
    <nav className={styles.shortcuts} aria-label="Accès rapides">
      {shortcuts.map(({ to, label, icon: Icon }) => <Link key={to} href={`${base}/${to}`}>
        <Icon size={18} aria-hidden="true"/>{label}<ArrowUpRight size={14} aria-hidden="true"/>
      </Link>)}
    </nav>
  </div>;
}
