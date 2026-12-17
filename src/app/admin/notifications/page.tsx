import Link from "next/link";
import { CheckCheck, ChevronRight, Bell, BellOff, Clock3, Flag, MessageSquareText, MessageSquareWarning, ShieldAlert, UserRoundCheck } from "lucide-react";
import { requireAdminPage } from "@/app/lib/admin-access";
import { prisma } from "@/app/lib/prisma";
import { REVIEW_REPORT_NOTIFICATION_TITLE } from "@/app/lib/review-report-notifications";
import styles from "@/components/notifications/NotificationsCenter.module.css";
import { Filters, Pagination } from "./Navigation";
import AdminAction from "@/components/admin/AdminAction";
import { adminPage } from "@/lib/admin-validation";
import { NOTIFICATIONS_PAGE_SIZE } from "@/lib/notification-types";
import "./notifications.css";

const dayLabel = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Tunis" });
const timeLabel = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const legacyReviewReportTitle = /^L’avis #\d+ a été signalé et (?:doit être vérifié|attend une modération)$/;
function category(href: string) {
  return href.startsWith("/admin/signalements") ? { icon: Flag, label: "Signalement", tone: "orange" }
    : href.includes("reclamations") ? { icon: MessageSquareWarning, label: "Réclamation", tone: "orange" }
    : href.includes("sanctions") ? { icon: ShieldAlert, label: "Sanction", tone: "red" }
    : href.includes("professionnels") || href.includes("utilisateurs") ? { icon: UserRoundCheck, label: "Professionnel", tone: "green" }
    : href.includes("avis") ? { icon: MessageSquareText, label: "Modération", tone: "orange" } : { icon: Bell, label: "Information", tone: "green" };
}

export default async function NotificationsPage({ searchParams }: PageProps<"/admin/notifications">) {
  const admin = await requireAdminPage();
  const settings = await prisma.adminSetting.findUnique({ where: { key: "GENERAL" } });
  const value = settings?.value;
  const hours = value && typeof value === "object" && !Array.isArray(value) && typeof value.complaintSlaHours === "number" ? value.complaintSlaHours : 48;
  const overdueBefore = new Date();
  overdueBefore.setHours(overdueBefore.getHours() - hours);
  const [total, unread, pending, reports, overdue] = await Promise.all([
    prisma.clientNotification.count({ where: { userId: admin.id } }),
    prisma.clientNotification.count({ where: { userId: admin.id, readAt: null } }),
    prisma.user.count({ where: { role: "PROFESSIONAL", status: "PENDING_VERIFICATION" } }),
    prisma.reviewReport.count({ where: { status: "OPEN" } }),
    prisma.complaint.count({ where: { reportReason: null, status: { in: ["OPEN", "IN_PROGRESS"] }, createdAt: { lt: overdueBefore } } }),
  ]);
  const query = await searchParams;
  const onlyUnread = query.unread === "1";
  const pages = Math.max(1, Math.ceil((onlyUnread ? unread : total) / NOTIFICATIONS_PAGE_SIZE));
  const page = Math.min(adminPage(query.page), pages);
  const rows = await prisma.clientNotification.findMany({
    where: { userId: admin.id, ...(onlyUnread && { readAt: null }) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * NOTIFICATIONS_PAGE_SIZE,
    take: NOTIFICATIONS_PAGE_SIZE,
  });
  const days = new Map<string, typeof rows>();
  for (const row of rows) {
    const day = dayLabel.format(row.createdAt);
    const group = days.get(day);
    if (group) group.push(row);
    else days.set(day, [row]);
  }
  const now = new Date();
  const today = dayLabel.format(now);
  const yesterday = dayLabel.format(now.getTime() - 86400000);

  return <div className="admin-content admin-notifications-page">
    <section className={styles.center} aria-label="Notifications">
      <header className={styles.hero}>
        <div>
          <span>NE MANQUEZ RIEN</span>
          <h1>Notifications</h1>
          <p>Retrouvez votre activité et les dossiers qui nécessitent votre attention.</p>
        </div>
        <div className={styles.bell} aria-hidden="true"><Bell size={32} strokeWidth={1.6}/></div>
      </header>
      <div className={styles.toolbar}>
        <Filters unread={unread} onlyUnread={onlyUnread}/>
        {unread ? <div className="an-action">
          <CheckCheck size={17} aria-hidden="true"/>
          <AdminAction label="Tout marquer comme lu" endpoint="/api/admin/notifications" method="PATCH"/>
        </div> : <button className={styles.markAll} disabled><CheckCheck size={17}/>Tout marquer comme lu</button>}
      </div>
      {!rows.length && <div className="an-empty" role="status">
        {onlyUnread ? <CheckCheck size={26}/> : <BellOff size={26}/>}
        <h2>{onlyUnread ? "Vous avez tout lu" : "Aucune notification pour le moment"}</h2>
        {onlyUnread ? <Link href="/admin/notifications">Voir toutes les notifications</Link>
          : <p>Les nouvelles activités et les dossiers à examiner apparaîtront ici.</p>}
      </div>}
      {Array.from(days, ([day, records]) => <section key={day} className={styles.day}>
        <h2>{day === today ? "Aujourd’hui" : day === yesterday ? "Hier" : day}</h2>
        <div className={styles.list}>
          {records.map(notification => {
            const href = notification.href.startsWith("/admin/") ? notification.href : "/admin";
            const title = href.startsWith("/admin/avis?") && legacyReviewReportTitle.test(notification.title)
              ? REVIEW_REPORT_NOTIFICATION_TITLE : notification.title;
            const { icon: Icon, label, tone } = category(href);
            return <article key={notification.id} className={styles.row + " an-row"} data-unread={!notification.readAt}>
              <span className={styles.icon + " an-icon " + tone}><Icon size={20} strokeWidth={1.6} aria-hidden="true"/></span>
              <Link href={href}><strong>{label}</strong>{title}</Link>
              <div className={styles.meta}>
                <time dateTime={notification.createdAt.toISOString()}>{timeLabel.format(notification.createdAt)}</time>
                <span>{notification.readAt ? "Lue" : "Non lue"}</span>
              </div>
              <ChevronRight size={17} aria-hidden="true"/>
            </article>;
          })}
        </div>
      </section>)}
      {pages > 1 && <Pagination page={page} pages={pages} onlyUnread={onlyUnread}/>}
    </section>
    <details className="an-summary">
      <summary>Dossiers à suivre</summary>
      <div>
        <span><UserRoundCheck size={17}/>Professionnels à valider <b>{pending}</b></span>
        <span><Flag size={17}/>Signalements ouverts sur les avis <b>{reports}</b></span>
        <span><Clock3 size={17}/>Réclamations en retard (&gt; {hours} h) <b>{overdue}</b></span>
      </div>
    </details>
  </div>;
}
