"use client";
import { formatInterventionStatusMessage } from "@/lib/intervention-status-message";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Bell, Check, CheckCheck, ShieldAlert, ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";
import styles from "./NotificationsCenter.module.css";
import type { NotificationsPageData } from "@/lib/notification-types";
import { dateLabel } from "@/lib/client-domain";
import { useNotifications } from "./NotificationProvider";
import NotificationIcon, { notificationPresentation } from "./NotificationIcon";

type Reminder = { id: number; title: string; equipmentName: string; dueAt: string };
type NotificationsRequest = { filter: "all" | "unread"; page: number };


const timeZone = "Africa/Tunis";
const dayFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone });
const hourFormat = new Intl.DateTimeFormat("fr-TN", { timeStyle: "short", timeZone });

const professionalHour = new Intl.DateTimeFormat("fr-FR", { timeStyle: "short", hourCycle: "h23", timeZone });

function paymentTitle(item: NotificationsPageData["notifications"][number]) {
  if (item.type !== "PAYMENT_RECEIVED" && item.href?.split("?")[0] !== "/professionnel/revenus") return formatInterventionStatusMessage(item.title);
  return item.title.replace(/\b(?:en mode )?Stripe Test\b/gi, "en mode test").replace(/\bStripe\s*/gi, "").trim();
}

function groupedDays(items: NotificationsPageData["notifications"]) {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setUTCDate(today.getUTCDate() - 1);
  const groups = new Map<string, typeof items>();
  for (const item of items) {
    const day = dayFormat.format(new Date(item.createdAt));
    const group = groups.get(day);
    if (group) group.push(item);
    else groups.set(day, [item]);
  }
  return Array.from(groups, ([day, records]) => ({
    day, records,
    label: day === dayFormat.format(today) ? "Aujourd’hui" : day === dayFormat.format(yesterday) ? "Hier" : day,
  }));
}

function pageNumbers(page: number, count: number) {
  const start = Math.max(1, Math.min(page - 2, count - 4));
  return Array.from({ length: Math.min(count, 5) }, (_, index) => start + index);
}

type CenterProps = {
  reminders?: Reminder[];
  professional?: boolean;
  info: { title: string; description: string; eyebrow: string };
};

export default function NotificationsCenter({ reminders = [], info, professional = false }: CenterProps) {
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
  const maintenance = reminders.length > 0 && <div className="nx-reminders"><h3>Rappels d’entretien</h3>{reminders.map((reminder) => <Link className="nx-reminder" href="/dashboard/logement" key={reminder.id}><NotificationIcon type="REMINDER"/><div><strong>{reminder.title}</strong><p>{reminder.equipmentName} · {dateLabel(reminder.dueAt)}</p></div><ArrowUpRight size={15}/></Link>)}</div>;

  const toolbar = <div className={styles.toolbar}>
      <div className={styles.filters} role="group" aria-label="Filtrer les notifications">
        <button type="button" aria-pressed={filter === "all"} onClick={() => changeFilter("all")}>Toutes</button>
        <button type="button" aria-pressed={filter === "unread"} onClick={() => changeFilter("unread")}>
          Non lues <span aria-live="polite">{unread}</span>
        </button>
      </div>
      <button type="button" className={styles.markAll} disabled={!unread || busy !== null} onClick={() => void read()}>
        <CheckCheck size={17}/>{busy === "all" ? "Enregistrement…" : "Tout marquer comme lu"}
      </button>
    </div>;

  const recordsByDate = professional ? [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)) : items;
  const clock = professional ? professionalHour : hourFormat;
  return <section className={styles.center} aria-label={info.title}>
    <header className={styles.hero}>
      <div>
        <span>{info.eyebrow}</span>
        <h1>{info.title}</h1>
        <p>{info.description}</p>
      </div>
      <div className={styles.bell} aria-hidden="true"><Bell size={32} strokeWidth={1.6}/></div>
    </header>
    {toolbar}
    {error && <p className="nx-error" role="alert">{error}</p>}
    {loading && !items.length && <div className="nx-loading" role="status" aria-label="Chargement des notifications"><span/><span/><span/></div>}
    {!loading && !error && !items.length && <div className="nx-empty" role="status">
      <span>{filter === "unread" ? <CheckCheck size={28}/> : <Bell size={26}/>}</span>
      <h2>{professional
        ? (filter === "unread" ? "Vous êtes à jour ! Aucune notification non lue." : "Vous n'avez aucune notification.")
        : (filter === "unread" ? "Vous avez tout lu" : "Aucune notification pour le moment")}</h2>
      {filter === "unread" ? <button type="button" onClick={() => changeFilter("all")}>Voir toutes les notifications</button>
        : <p>Vos prochains messages et les mises à jour de vos interventions apparaîtront ici.</p>}
    </div>}
    <div aria-busy={loading}>
      {groupedDays(recordsByDate).map(({ day, label, records }) => <section key={day} className={styles.day}>
        <h2>{label}</h2>
        <div className={styles.list}>
          {records.map((item) => {
            const title = professional ? paymentTitle(item) : item.title;
            const sanction = professional && item.type === "SANCTION";
            const message = <><strong>{sanction ? "Sanction" : notificationPresentation(item.type).label}</strong>{title}</>;
            return <article key={item.id} className={styles.row} data-unread={!item.readAt}>
              {sanction ? <span className={`nx-icon tone-rose ${styles.icon}`} aria-hidden="true"><ShieldAlert size={22} strokeWidth={1.6}/></span>
                : <NotificationIcon type={item.type} className={styles.icon}/>}
              {item.href ? <Link href={item.href} onClick={() => { if (!item.readAt) void markRead(item.id).catch(() => {}); }}>{message}</Link>
                : <span className={styles.message}>{message}</span>}
              <div className={styles.meta}>
                <time dateTime={item.createdAt}>{clock.format(new Date(item.createdAt))}</time>
                <span>{item.readAt ? "Lue" : "Non lue"}</span>
              </div>
              {item.readAt ? (item.href ? <ChevronRight size={17} aria-hidden="true"/> : <span/>) :
                <button type="button" disabled={busy !== null} onClick={() => void read(item.id)}
                  title="Marquer comme lue" aria-label={`Marquer comme lue : ${title}`}>
                  {busy === item.id ? <LoaderCircle size={16} className="cx-spin"/> : <Check size={17}/>}
                </button>}
            </article>;
          })}
        </div>
      </section>)}
    </div>
    {listing && listing.pageCount > 1 && <nav className={styles.pages} aria-label="Pagination des notifications">
      <button type="button" aria-label="Page précédente" disabled={loading || listing.page === 1} onClick={() => changePage(listing.page - 1)}><ChevronLeft size={17}/></button>
      {pageNumbers(listing.page, listing.pageCount).map((page) => <button type="button" key={page}
        aria-label={`Page ${page} sur ${listing.pageCount}`} aria-current={listing.page === page ? "page" : undefined}
        disabled={loading} onClick={() => { if (page !== listing.page) changePage(page); }}>{page}</button>)}
      <button type="button" aria-label="Page suivante" disabled={loading || listing.page === listing.pageCount} onClick={() => changePage(listing.page + 1)}><ChevronRight size={17}/></button>
    </nav>}
    {maintenance}
  </section>;
}
