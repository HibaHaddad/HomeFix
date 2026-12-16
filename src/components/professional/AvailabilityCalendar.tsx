"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CalendarDays, MessageCircle, ShieldCheck, Check, ChevronLeft, ChevronRight, Clock3, LoaderCircle, Pencil, Plus, X } from "lucide-react";
import styles from "./AvailabilityCalendar.module.css";
import { availabilityHours, availabilityState, blockingBookingStatuses, tunisDay, tunisTime } from "@/lib/availability";
import { money, statusLabels } from "@/lib/client-domain";
import { workspaceAction } from "@/components/client/WorkspaceForm";
import { getChatSocket } from "@/lib/chat-socket";

type Slot = { id: number; startsAt: string; endsAt: string };
type Appointment = Slot & { requestId: number; status: string; request: { title: string; conversationId: number | null; client: { name: string }; quotes: { id: number; amountMillimes: number; status: string }[] } };
type Agenda = { slots: Slot[]; appointments: Appointment[]; serverNow?: string };
const overlaps = (a: Slot, b: Slot) => new Date(a.startsAt) < new Date(b.endsAt) && new Date(a.endsAt) > new Date(b.startsAt);
const held = (a: Appointment) => blockingBookingStatuses.includes(a.status);
const confirmed = (a: Appointment) => a.status === "CONFIRMED";
const labelDay = (day: string) => new Date(`${day}T12:00:00+01:00`).toLocaleDateString("fr-TN", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Tunis" });

export default function AvailabilityCalendar() {
  const [now, setNow] = useState(() => Date.now());
  const today = tunisDay(new Date(now));
  const clock = useRef<{ server: number; received: number } | null>(null);
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [agenda, setAgenda] = useState<Agenda>({ slots: [], appointments: [] });
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [busy, setBusy] = useState(false); const [saveError, setSaveError] = useState("");
  const [start, setStart] = useState("09:00"); const [end, setEnd] = useState("17:00");
  const [editorMode, setEditorMode] = useState<"add" | "replace">("add");
  const [saved, setSaved] = useState("");
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [confirmationError, setConfirmationError] = useState<{ id: number; message: string } | null>(null);
  const confirmationLock = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null); const dialogTitle = useId(); const version = useRef(0);
  const reload = useCallback(async (signal?: AbortSignal) => {
    const current = ++version.current;
    const response = await fetch(`/api/interactions?month=${month}`, { cache: "no-store", signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Agenda indisponible.");
    if (!signal?.aborted && current === version.current) {
      const server = Date.parse(data.serverNow);
      if (Number.isFinite(server)) { clock.current = { server, received: performance.now() }; setNow(server); }
      setAgenda(data); setError(""); setLoading(false);
    }
  }, [month]);
  useEffect(() => {
    const timer = setInterval(() => { const sync = clock.current; setNow(sync ? sync.server + performance.now() - sync.received : Date.now()); }, 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => { void reload(controller.signal).catch((e) => { if (!controller.signal.aborted) { setError(e instanceof Error ? e.message : "Agenda indisponible."); setLoading(false); } }); };
    refresh(); const timer = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 15000);
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [reload]);
  useEffect(() => {
    const socket = getChatSocket();
    const refresh = () => { void reload().catch(() => {}); };
    socket.on("chat:message-updated", refresh); socket.on("intervention:updated", refresh);
    return () => { socket.off("chat:message-updated", refresh); socket.off("intervention:updated", refresh); };
  }, [reload]);

  const daySlots = agenda.slots.filter((s) => tunisDay(s.startsAt) === selected);
  const dayAppointments = agenda.appointments.filter((a) => tunisDay(a.startsAt) <= selected && tunisDay(new Date(+new Date(a.endsAt) - 1)) >= selected);
  const occupied = dayAppointments.filter(held);
  const free = daySlots.filter((s) => availabilityState(s, now) !== "past" && !occupied.some((a) => overlaps(s, a)));
  async function confirmAppointment(appointment: Appointment, amount: string) {
    if (confirmationLock.current) return;
    confirmationLock.current = true; setConfirmingId(appointment.id); setConfirmationError(null); setSaved("");
    try {
      const result = await workspaceAction("booking.confirm", { requestId: appointment.requestId, amount }, true);
      // Update the card immediately, even if the following agenda refresh fails.
      setAgenda((current) => ({ ...current, appointments: current.appointments.map((a) => a.id === appointment.id ? { ...a, status: result.bookingStatus || "ACCEPTED", request: { ...a.request, quotes: result.quoteId ? [{ id: result.quoteId, amountMillimes: Math.round(Number(amount) * 1000), status: "PENDING" }] : a.request.quotes } } : a) }));
      setSaved("Créneau et prix envoyés au client pour confirmation.");
      try { await reload(); } catch { /* Keep the successfully updated card. */ }
    } catch (e) {
      setConfirmationError({ id: appointment.id, message: e instanceof Error ? e.message : "Confirmation impossible. Réessayez." });
      void reload().catch(() => {});
    } finally { confirmationLock.current = false; setConfirmingId(null); }
  }
  function openEditor(day: string, mode: "add" | "replace" = "add") {
    const slots = agenda.slots.filter((s) => tunisDay(s.startsAt) === day).sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt));
    setSelected(day); setSaveError(""); setEditorMode(mode);
    if (mode === "replace") {
      setStart(slots.length ? tunisTime(slots[0].startsAt) : "09:00");
      setEnd(slots.length ? tunisTime(slots[slots.length - 1].endsAt) : "17:00");
    } else {
      const next = Math.max(+new Date(`${day}T09:00:00+01:00`), day === today ? Math.ceil((now + 60000) / 900000) * 900000 : 0, slots.length ? +new Date(slots[slots.length - 1].endsAt) : 0);
      const until = next + 3600000;
      const fits = tunisDay(new Date(next)) === day && tunisDay(new Date(until)) === day;
      setStart(fits ? tunisTime(new Date(next)) : "09:00"); setEnd(fits ? tunisTime(new Date(until)) : "10:00");
    }
    dialog.current?.showModal();
  }
  function selectDay(day: string) {
    setSelected(day); setSaved("");
    if (day >= today && !agenda.slots.some((s) => tunisDay(s.startsAt) === day)) openEditor(day);
  }
  function moveMonth(delta: number) {
    const [year, m] = month.split("-").map(Number);
    setLoading(true); setAgenda({ slots: [], appointments: [] }); setError("");
    setMonth(new Date(Date.UTC(year, m - 1 + delta, 1)).toISOString().slice(0, 7)); setSelected(""); setSaved("");
  }
  function showToday() {
    if (month !== today.slice(0, 7)) { setLoading(true); setAgenda({ slots: [], appointments: [] }); setError(""); setMonth(today.slice(0, 7)); }
    setSelected(today);
  }
  const [year, monthNumber] = month.split("-").map(Number);
  const offset = (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7;
  const totalDays = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const monthLabel = new Date(`${month}-01T12:00:00Z`).toLocaleDateString("fr-TN", { month: "long", year: "numeric", timeZone: "Africa/Tunis" });

  const locked = busy || confirmingId !== null;
  const disabled = loading || Boolean(error) || locked;
  const days = useMemo(() => {
    const slotsByDay = new Map<string, Slot[]>();
    for (const slot of agenda.slots) {
      const date = tunisDay(slot.startsAt);
      if (!slotsByDay.has(date)) slotsByDay.set(date, []);
      slotsByDay.get(date)!.push(slot);
    }
    const ranges = agenda.appointments.filter(held).map(a => ({
      booking: a, first: tunisDay(a.startsAt), last: tunisDay(new Date(+new Date(a.endsAt) - 1))
    }));
    return Array.from({ length: totalDays }, (_, i) => {
      const key = `${month}-${String(i + 1).padStart(2, "0")}`;
      const bookings = ranges.filter(r => r.first <= key && r.last >= key).map(r => r.booking);
      const slots = slotsByDay.get(key) ?? [];
      return { key, bookings, slots, label: labelDay(key) };
    });
  }, [agenda, month, totalDays]);

  return <div className={styles.agenda}>
    <header className={styles.hero}>
      <span><CalendarDays size={26}/></span>
      <div><small>Planning professionnel</small><h1>Agenda & disponibilités</h1></div>
      <div className={styles.zone}><Clock3 size={15}/>Heure de Tunis</div>
    </header>
    {error && <p className={styles.error} role="alert">{error} <button onClick={() => { setLoading(true); void reload().catch((e) => { setError(e.message); setLoading(false); }); }}>Réessayer</button></p>}
    {saved && <p className={styles.success} role="status"><Check size={17}/>{saved}</p>}
    <section className={styles.layout} aria-label="Disponibilités et réservations" aria-busy={loading}>
      <div className={styles.panel}>
        <div className={styles.toolbar}>
          <h2 aria-live="polite">{monthLabel}</h2>
          <div className={styles.controls}>
            <button disabled={locked} aria-label="Mois précédent" onClick={() => moveMonth(-1)}><ChevronLeft size={17}/></button>
            <button disabled={locked} onClick={showToday}>Aujourd’hui</button>
            <button disabled={locked} aria-label="Mois suivant" onClick={() => moveMonth(1)}><ChevronRight size={17}/></button>
          </div>
        </div>
        <div className={styles.grid} key={month} role="group" aria-label={monthLabel}>
          {["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."].map(day => <small key={day}>{day}</small>)}
          {Array.from({length: offset}, (_, i) => <span key={i}/>)}
          {days.map(({key, slots, bookings, label}, i) => {
            const available = slots.some(s => availabilityState(s, now) !== "past" && !bookings.some(a => overlaps(s, a)));
            const full = !available && bookings.some(a => +new Date(a.endsAt) > now) && key >= today;
            const count = bookings.filter(confirmed).length;
            const pending = bookings.length - count;
            const state = key < today ? "past" : available ? "free" : full ? "full" : "empty";
            return <button key={key} disabled={disabled} data-state={state}
              aria-current={key === today ? "date" : undefined} aria-pressed={selected === key}
              aria-label={`${label}, ${available ? "disponible" : full ? "complet" : "sans disponibilité"}, ${count} confirmées, ${pending} en attente`}
              onClick={() => selectDay(key)}>
              {i + 1}
              <span>
                {!available && !bookings.length && key >= today && <i/>}
                {available && <i data-tone="free"/>}
                {count > 0 && <i data-tone="confirmed"/>}
                {pending > 0 && <i data-tone="pending"/>}
                {bookings.length > 0 && <b>{bookings.length}</b>}
              </span>
            </button>;
          })}
        </div>
        <div className={styles.legend}>
          <span><i data-tone="free"/>Disponible</span><span><i data-tone="confirmed"/>Confirmée</span>
          <span><i data-tone="pending"/>En attente</span><span><i/>Sans disponibilité</span>
          <span><i className={styles.today}/>Aujourd’hui</span>
        </div>
        <p className={styles.note}>Sélectionnez une date pour gérer vos horaires. Les réservations sont synchronisées avec la messagerie.</p>
      </div>
      <aside className={styles.panel} key={selected}>
        <small>Votre journée</small>
        <h2 aria-live="polite">{selected ? labelDay(selected) : "Sélectionnez une date"}</h2>
        {loading ? <p className={styles.empty} role="status"><LoaderCircle className="cx-spin" size={18}/>Chargement de l’agenda…</p> : !selected ?
          <p className={styles.empty}><CalendarDays size={20}/>Choisissez un jour dans le calendrier pour consulter vos créneaux et réservations.</p> : <>
          <div className={styles.stats}>
            <div data-tone="free"><Clock3 size={19}/><strong>{free.length}</strong><span>Créneau{free.length > 1 ? "x" : ""} libre{free.length > 1 ? "s" : ""}</span></div>
            <div data-tone="confirmed"><CalendarCheck size={19}/><strong>{occupied.length}</strong><span>Réservation{occupied.length > 1 ? "s" : ""}</span></div>
          </div>
          {selected >= today && <button className={styles.primary} disabled={disabled} onClick={() => openEditor(selected)}><Plus size={17}/>Ajouter une plage horaire</button>}
          <h3>Disponibilités <span>Créneaux de 1 h</span></h3>
          {daySlots.length ? <>
            <div className={styles.hours}>{daySlots.map(s => {
              const booking = occupied.find(a => overlaps(s, a));
              const state = availabilityState(s, now);
              const tone = booking ? confirmed(booking) ? "confirmed" : "pending" : state === "upcoming" ? "free" : state;
              return <div key={s.id} data-tone={tone}>
                <strong>{tunisTime(s.startsAt)} – {tunisTime(s.endsAt)}</strong>
                <span><i/>{{confirmed: "Confirmé", pending: "En attente", past: "Passé", ongoing: "En cours", free: "Libre"}[tone]}</span>
              </div>;
            })}</div>
            {selected >= today && <button className={styles.edit} disabled={disabled} onClick={() => openEditor(selected, "replace")}><Pencil size={14}/>Modifier les horaires de la journée</button>}
          </> : <p className={styles.empty}><Clock3 size={18}/>Aucun horaire publié pour cette date.</p>}
          <h3>Réservations <span>{dayAppointments.length}</span></h3>
          {dayAppointments.length ? dayAppointments.map(a => <article key={a.id} className={styles.booking}>
            <div className={styles.client}>
              <span aria-hidden="true">{a.request.client.name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join("").toUpperCase()}</span>
              <div><strong>{a.request.client.name}</strong><p>{a.request.title}</p></div>
            </div>
            <div className={styles.timing}>
              <strong>{tunisTime(a.startsAt)} – {tunisTime(a.endsAt)}</strong>
              <span data-tone={confirmed(a) ? "confirmed" : held(a) ? "pending" : "past"}>{confirmed(a) ? "Confirmée" : a.status === "ACCEPTED" ? "Confirmation client attendue" : statusLabels[a.status] || a.status}</span>
            </div>
            {a.status === "ACCEPTED" && a.request.quotes[0]?.status === "PENDING" && <p>Prix envoyé <strong>{money(a.request.quotes[0].amountMillimes)}</strong></p>}
            {["PROPOSED", "ACCEPTED"].includes(a.status) && !a.request.quotes.some((q) => q.status === "ACCEPTED") && !(a.status === "ACCEPTED" && a.request.quotes.some((q) => q.status === "PENDING")) && +new Date(a.endsAt) > now &&
              <form className={styles.price} onSubmit={(event) => { event.preventDefault(); void confirmAppointment(a, String(new FormData(event.currentTarget).get("amount"))); }}>
                <label>Prix de l’intervention (TND)<input type="number" name="amount" required min="1" max="1000000" step="0.001" defaultValue={a.request.quotes[0] ? a.request.quotes[0].amountMillimes / 1000 : ""} placeholder="Ex. 80" disabled={locked}/></label>
                <button type="submit" className={styles.primary} disabled={locked}>{confirmingId === a.id ? <LoaderCircle size={15} className="cx-spin"/> : <Check size={15}/>} {confirmingId === a.id ? "Envoi…" : "Confirmer et envoyer le prix"}</button>
              </form>}
            <Link href={`/professionnel/messagerie?demande=${a.request.conversationId ?? a.requestId}`}><MessageCircle size={15}/>Voir la conversation</Link>
            {confirmationError?.id === a.id && <p className={styles.error} role="alert">{confirmationError.message}</p>}
          </article>) : <p className={styles.empty}><CalendarCheck size={18}/>Aucune réservation ce jour.</p>}
          <p className={styles.note}>Les demandes en attente bloquent leur créneau. Le client confirme le créneau et le prix directement depuis le message reçu.</p>
        </>}
      </aside>
    </section>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={dialogTitle}
      onCancel={e => { if (busy) e.preventDefault(); }}
      onClick={e => {
        if (busy || e.target !== e.currentTarget) return;
        const box = e.currentTarget.getBoundingClientRect();
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) e.currentTarget.close();
      }}>
      <header><Clock3 size={23}/><h2 id={dialogTitle}>{editorMode === "add" ? "Ajouter une plage horaire" : "Modifier les horaires"}</h2>
        <button aria-label="Fermer" disabled={locked} onClick={() => dialog.current?.close()}><X size={19}/></button>
      </header>
      <form onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true); setSaveError("");
        try {
          availabilityHours(selected, start, end, now);
          await workspaceAction(editorMode === "add" ? "availability.add" : "availability.save", { day: selected, start, end }, true);
          await reload(); setSaved("Disponibilités enregistrées. Vos réservations existantes sont conservées."); dialog.current?.close();
        } catch (e) { setSaveError(e instanceof Error ? e.message : "Enregistrement impossible."); }
        finally { setBusy(false); }
      }}>
        <strong>{selected && labelDay(selected)} · Heure de Tunis</strong>
        <div className={styles.fields}>
          <label>Heure de début<input type="time" step="900" required value={start} onChange={e => {setStart(e.target.value); setSaveError("");}} disabled={locked}/></label>
          <label>Heure de fin<input type="time" step="900" required value={end} onChange={e => {setEnd(e.target.value); setSaveError("");}} disabled={locked}/></label>
        </div>
        <p>{editorMode === "add" ? "Cette plage s’ajoute aux horaires existants." : "Cette plage remplace les horaires publiés pour toute la journée."} Elle sera divisée en créneaux d’une heure.</p>
        {occupied.length > 0 && <p className={styles.success}><ShieldCheck size={18}/>Les réservations conservent leurs horaires, même en dehors de cette plage.</p>}
        {saveError && <p className={styles.error} role="alert">{saveError}</p>}
        <div className={styles.actions}>
          <button type="button" disabled={locked} onClick={() => dialog.current?.close()}>Annuler</button>
          <button type="submit" className={styles.primary} disabled={locked}>{busy ? <LoaderCircle size={17} className="cx-spin"/> : <Check size={17}/>} {busy ? "Enregistrement…" : "Enregistrer"}</button>
        </div>
      </form>
    </dialog>
  </div>;
}
