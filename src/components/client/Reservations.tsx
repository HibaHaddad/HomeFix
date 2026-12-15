"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight, CalendarCheck, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight,
  Clock3, MapPin, MessageCircle, Plus, UserRound, X,
} from "lucide-react";
import type { WorkspaceData } from "@/app/lib/client-workspace";
import { tunisDay, tunisTime } from "@/lib/availability";
import { dateLabel, statusLabels } from "@/lib/client-domain";
import { reservationStatus } from "@/lib/reservation-status";
import styles from "./Reservations.module.css";

type Props = Pick<WorkspaceData, "requests"> & {
  now: number;
  info: { title: string; eyebrow: string; description: string };
};
const zone = { timeZone: "Africa/Tunis" };
const monthLabel = new Intl.DateTimeFormat("fr-TN", { ...zone, month: "long", year: "numeric" });
const dayLabel = new Intl.DateTimeFormat("fr-TN", { ...zone, weekday: "long", day: "numeric", month: "long" });
const weekdays = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const pending = ["PROPOSED", "COUNTER_PROPOSED", "ACCEPTED"];
const confirmed = ["CONFIRMED", "EN_ROUTE", "IN_PROGRESS"];
const label = (status: string) => statusLabels[status] || status;

// Calendar arithmetic uses date-only keys. Booking instants are converted to Tunis time first.
function calendarDays(selected: string) {
  const [year, month] = selected.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length: Math.ceil((offset + length) / 7) * 7 }, (_, i) =>
    new Date(Date.UTC(year, month - 1, i + 1 - offset)).toISOString().slice(0, 10));
}

function entriesFor(requests: Props["requests"], now: number) {
  return requests.flatMap(r => {
    const booking = r.booking;
    if (!booking || booking.status === "CANCELLED") return [];
    return [{
      request: r, booking, day: tunisDay(booking.startsAt), start: Date.parse(booking.startsAt),
      status: reservationStatus(r.status, booking, now),
      specialty: r.category || r.professional.specialty || r.title,
      professional: r.professional.businessName || r.professional.name,
    }];
  }).sort((a, b) => a.start - b.start);
}

type Entry = ReturnType<typeof entriesFor>[number];
function slotLabel(entry: Entry) {
  const { startsAt, endsAt } = entry.booking;
  return tunisDay(endsAt) === entry.day ? `${tunisTime(startsAt)} – ${tunisTime(endsAt)}` :
    `${dateLabel(startsAt)} → ${dateLabel(endsAt)}`;
}

export default function Reservations({ requests, now, info }: Props) {
  const [clock, setClock] = useState(now);
  const today = tunisDay(new Date(clock));
  const [selected, setSelected] = useState(today);
  const [detailId, setDetailId] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const days = calendarDays(selected);
  const entries = entriesFor(requests, clock);
  const daily = entries.filter(entry => entry.day === selected);
  const detail = entries.find(entry => entry.request.id === detailId);
  const upcoming = entries.filter(e => e.start >= clock && (pending.includes(e.status) || confirmed.includes(e.status)));
  const booked = upcoming.filter(e => confirmed.includes(e.status));
  const next = booked[0];
  const stats = [
    { name: "À venir", value: upcoming.length, icon: CalendarDays },
    { name: "Confirmées", value: booked.length, icon: CalendarCheck },
    { name: "En attente", value: upcoming.length - booked.length, icon: Clock3 },
  ];
  const byDay = new Map<string, Entry[]>();
  for (const entry of entries) {
    const group = byDay.get(entry.day);
    if (group) group.push(entry);
    else byDay.set(entry.day, [entry]);
  }
  const statuses = new Set(days.flatMap(day => byDay.get(day)?.map(e => e.status) || []));

  useEffect(() => {
    const tick = () => setClock(Date.now());
    const timer = window.setInterval(tick, 30000);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);

  function moveMonth(step: number) {
    const [year, month] = selected.split("-").map(Number);
    setSelected(new Date(Date.UTC(year, month - 1 + step, 1)).toISOString().slice(0, 10));
  }
  function open(entry: Entry) {
    setSelected(entry.day);
    setDetailId(entry.request.id);
    dialog.current?.showModal();
  }

  return <div className={styles.agenda}>
    <header className={styles.hero}>
      <div>
        <span>{info.eyebrow}</span>
        <h1>{info.title}</h1>
        <p>{info.description}</p>
      </div>
      <dl aria-label="Réservations à venir dans cette liste">
        {stats.map(({ name, value, icon: Icon }) => <div key={name}>
          <dt><Icon size={17}/>{name}</dt><dd>{value}</dd>
        </div>)}
      </dl>
    </header>

    <div className={styles.layout}>
      <section className={styles.month} aria-label="Calendrier mensuel">
        <div className={styles.navigation}>
          <h2 aria-live="polite">{monthLabel.format(new Date(selected))}</h2>
          <div>
            <button type="button" onClick={() => setSelected(today)}>Aujourd’hui</button>
            <button type="button" aria-label="Mois précédent" onClick={() => moveMonth(-1)}><ChevronLeft size={18}/></button>
            <button type="button" aria-label="Mois suivant" onClick={() => moveMonth(1)}><ChevronRight size={18}/></button>
          </div>
        </div>
        <div className={styles.grid}>
          {weekdays.map(day => <span className={styles.weekday} key={day}>{day}</span>)}
          {days.map(day => {
            const items = byDay.get(day) || [];
            const fullDate = dayLabel.format(new Date(day));
            return <div key={day} className={styles.cell} data-outside={day.slice(0, 7) !== selected.slice(0, 7)}
              data-selected={day === selected}>
              <button type="button" className={styles.day} aria-pressed={day === selected}
                aria-current={day === today ? "date" : undefined}
                aria-label={`${fullDate}, ${items.length} réservation${items.length === 1 ? "" : "s"}`}
                onClick={() => setSelected(day)}><span>{Number(day.slice(-2))}</span></button>
              {items.slice(0, 2).map(entry => {
                const description = `${slotLabel(entry)} · ${entry.specialty} · ${entry.request.title} · ${label(entry.status)}`;
                return <button type="button" key={entry.request.id} className={styles.event} data-status={entry.status}
                  title={description} aria-label={description} aria-haspopup="dialog" onClick={() => open(entry)}>
                  <time dateTime={entry.booking.startsAt}>{tunisTime(entry.booking.startsAt)}</time>
                  <span>{entry.specialty}</span>
                </button>;
              })}
              {items.length > 2 && <button type="button" className={styles.more} aria-label={`Voir les ${items.length} réservations du ${fullDate}`}
                onClick={() => setSelected(day)}>+{items.length - 2}</button>}
            </div>;
          })}
        </div>
        {statuses.size > 0 ? <div className={styles.legend} aria-label="Légende des statuts">
          {[...statuses].map(status => <span key={status} data-status={status}>{label(status)}</span>)}
        </div> : <p className={styles.monthEmpty}>Aucune réservation sur cette période.</p>}
      </section>

      <aside className={styles.side}>
        <section className={styles.next}>
          <h2><CalendarCheck size={18}/>Prochain rendez-vous</h2>
          {next ? <button type="button" onClick={() => open(next)} aria-haspopup="dialog">
            <time dateTime={next.booking.startsAt}>{dayLabel.format(new Date(next.day))} · {slotLabel(next)}</time>
            <strong>{next.request.title}<ArrowUpRight size={18}/></strong>
            <span>{next.professional} · {label(next.status)}</span>
          </button> : <p>Aucun rendez-vous confirmé à venir.</p>}
          <Link href="/dashboard/professionnels"><Plus size={16}/>Trouver un professionnel</Link>
        </section>
        <section className={styles.daily} aria-live="polite">
          <div><h2>{dayLabel.format(new Date(selected))}</h2><span>{daily.length}</span></div>
          {daily.length ? daily.map(entry => <button key={entry.request.id} type="button" data-status={entry.status}
            aria-haspopup="dialog" onClick={() => open(entry)}>
            <time dateTime={entry.booking.startsAt}>{slotLabel(entry)}<ChevronRight size={16}/></time>
            <strong>{entry.request.title}</strong>
            <span>{entry.specialty} · {entry.professional}</span>
            <small className={styles.badge}>{label(entry.status)}</small>
          </button>) : <div className={styles.empty}>
            <CalendarPlus size={25}/>
            <p>Pas de réservation ce jour-là.</p>
            {next ? <button type="button" onClick={() => setSelected(next.day)}>Voir le prochain créneau</button> :
              <Link href="/dashboard/messagerie">Ouvrir la messagerie</Link>}
          </div>}
        </section>
      </aside>
    </div>

    <dialog ref={dialog} className={`flow-dialog ${styles.dialog}`} aria-labelledby="reservation-dialog-title"
      onClose={() => setDetailId(null)} onClick={event => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.current?.close();
      }}>
      {detail && <>
        <div className={styles.dialogTop}>
          <span>{detail.specialty}</span>
          <button type="button" aria-label="Fermer" onClick={() => dialog.current?.close()}><X size={18}/></button>
        </div>
        <h2 id="reservation-dialog-title">{detail.request.title}</h2>
        <span className={styles.badge} data-status={detail.status}>{label(detail.status)}</span>
        <p><UserRound size={17}/>{detail.professional}</p>
        <p><CalendarDays size={17}/>{dateLabel(detail.booking.startsAt)} → {dateLabel(detail.booking.endsAt)}</p>
        {detail.request.address && <p><MapPin size={17}/>{detail.request.address}</p>}
        <p className={styles.description}>{detail.request.message}</p>
        <Link href={`/dashboard/messagerie?demande=${detail.request.conversationId ?? detail.request.id}`}>
          <MessageCircle size={16}/>Gérer dans la conversation<ArrowUpRight size={16}/>
        </Link>
      </>}
    </dialog>
  </div>;
}
