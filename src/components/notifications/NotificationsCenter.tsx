"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Bell, Check, CheckCheck, ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";
import type { NotificationsPageData } from "@/lib/notification-types";
import { dateLabel } from "@/lib/client-domain";
import { useNotifications } from "./NotificationProvider";
import NotificationIcon, { notificationPresentation } from "./NotificationIcon";

type Reminder = { id: number; title: string; equipmentName: string; dueAt: string };
type NotificationsRequest = { filter: "all" | "unread"; page: number };

export default function NotificationsCenter({ reminders = [] }: { reminders?: Reminder[] }) {
  const { unread, revision, updateCount, markRead } = useNotifications();
  const [listing, setListing] = useState<NotificationsPageData | null>(null);
  const [request, setRequest] = useState<NotificationsRequest>({ filter: "all", page: 1 });
  const [completed, setCompleted] = useState<{ request: NotificationsRequest; revision: number } | null>(null);
  const { filter } = request;
  const loading = completed?.request !== request || completed.revision !== revision;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | "all" | null>(null);
  const items = listing?.notifications ?? [];

  useEffect(() => {
    const { filter, page } = request;
    const controller = new AbortController();
    fetch(`/api/notifications?page=${page}&unread=${filter === "unread" ? 1 : 0}`, { cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error((await response.json()).error || "Notifications indisponibles.");
      const data: NotificationsPageData = await response.json();
      if (controller.signal.aborted) return;
      setListing(data);
      if (data.page !== page) setRequest({ filter, page: data.page });
      updateCount(data.unreadCount);
      setError("");
    }).catch((e) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Notifications indisponibles."); }).finally(() => { if (!controller.signal.aborted) setCompleted({ request, revision }); });
    return () => controller.abort();
  }, [revision, request, updateCount]);

  function changePage(nextPage: number) {
    setError("");
    setRequest({ filter, page: nextPage });
  }

  function changeFilter(nextFilter: NotificationsRequest["filter"]) {
    if (nextFilter === filter) return;
    setListing(null);
    setError("");
    setRequest({ filter: nextFilter, page: 1 });
  }

  async function read(id?: number) {
    if (busy !== null) return; setBusy(id || "all"); setError("");
    try { await markRead(id); }
    catch (e) { setError(e instanceof Error ? e.message : "Lecture non enregistrée."); }
    finally { setBusy(null); }
  }
  return <section className="nx-center" aria-label="Centre de notifications"><header className="nx-center-heading"><div><span className="nx-eyebrow">VOTRE FIL D’ACTUALITÉ</span><h2>Gardons le fil.<span>{unread > 0 ? `${unread} non lue${unread > 1 ? "s" : ""}` : "Tout est à jour"}</span></h2></div><button type="button" className="nx-mark-all" disabled={!unread || busy !== null} onClick={() => void read()}><CheckCheck size={16}/>{busy === "all" ? "Enregistrement…" : "Tout marquer comme lu"}</button></header>
    <div className="nx-tabs" role="group" aria-label="Filtrer les notifications"><button aria-pressed={filter === "all"} className={filter === "all" ? "is-active" : ""} onClick={() => changeFilter("all")}>Toutes</button><button aria-pressed={filter === "unread"} className={filter === "unread" ? "is-active" : ""} onClick={() => changeFilter("unread")}>Non lues{unread > 0 && <span>{unread}</span>}</button><span className="nx-color-legend"><i/>Non lue<b/>Lue</span></div>
    {error && <p className="nx-error" role="alert">{error}</p>}
    {loading && !items.length ? <div className="nx-loading" role="status" aria-label="Chargement des notifications"><span/><span/><span/></div> : !items.length ? <div className="nx-empty"><span><Bell size={28} strokeWidth={1.5}/></span><h3>{filter === "unread" ? "Vous avez tout lu." : "Votre fil est à jour."}</h3><p>Les nouvelles de vos conversations et interventions apparaîtront ici.</p></div> : <div className="nx-list" aria-busy={loading}>{items.map((notification) => <article className={`nx-card ${notification.readAt ? "is-read" : "is-unread"}`} key={notification.id}>
      <NotificationIcon type={notification.type}/><div className="nx-card-body"><div className="nx-card-meta"><span className="nx-kind">{notificationPresentation(notification.type).label}</span><span className="nx-read-status">{notification.readAt ? <><Check size={11}/>Lue</> : <><i/>Non lue</>}</span></div><Link className="nx-card-link" href={notification.href} onClick={() => { if (!notification.readAt) void markRead(notification.id).catch(() => {}); }}>{notification.title}<ArrowUpRight size={13}/></Link><time dateTime={notification.createdAt}>{dateLabel(notification.createdAt)}</time></div>
      {!notification.readAt && <button className="nx-mark-one" disabled={busy !== null} onClick={() => void read(notification.id)} title="Marquer comme lue" aria-label={`Marquer comme lue : ${notification.title}`}>{busy === notification.id ? <LoaderCircle size={16} className="cx-spin"/> : <Check size={17}/>}</button>}
    </article>)}</div>}
    {listing && listing.pageCount > 1 && <nav className="nx-pagination" aria-label="Pagination des notifications">
      <button type="button" disabled={loading || listing.page === 1} onClick={() => changePage(listing.page - 1)}><ChevronLeft size={16}/>Précédent</button>
      <span aria-live="polite">Page {listing.page} sur {listing.pageCount}</span>
      <button type="button" disabled={loading || listing.page === listing.pageCount} onClick={() => changePage(listing.page + 1)}>Suivant<ChevronRight size={16}/></button>
    </nav>}
    {reminders.length > 0 && <div className="nx-reminders"><h3>Rappels d’entretien</h3>{reminders.map((reminder) => <Link className="nx-reminder" href="/dashboard/logement" key={reminder.id}><NotificationIcon type="REMINDER"/><div><strong>{reminder.title}</strong><p>{reminder.equipmentName} · {dateLabel(reminder.dueAt)}</p></div><ArrowUpRight size={15}/></Link>)}</div>}
  </section>;
}
