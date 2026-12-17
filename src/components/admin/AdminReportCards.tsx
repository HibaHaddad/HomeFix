import { ArrowUpRight, CheckCheck, Clock3, Flag, MessageCircle, UserRoundX } from "lucide-react";
import type { getAdminComplaintList } from "@/app/lib/admin-complaints";
import { reportStatuses } from "@/lib/support-complaints";
import AdminReviewAvatar from "./AdminReviewAvatar";
import s from "./AdminUsersList.module.css";

type Report = Awaited<ReturnType<typeof getAdminComplaintList>>["complaints"][number];
const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Africa/Tunis" });

export default function AdminReportCards({ reports, examine, pending }: {
  reports: Report[];
  examine: (id: number) => void;
  pending: boolean;
}) {
  return <div className="rp-cards" aria-busy={pending}>
    {reports.map(report => {
      const { client, professional, status, id } = report;
      const reference = `REC-${String(id).padStart(4, "0")}`;
      const name = report.reportedName || professional?.businessName || professional?.name;
      return <article className="rp-case" key={id} aria-labelledby={`rp-title-${id}`} onClick={event => {
        if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !window.getSelection()?.toString()) examine(id);
      }}>
        <header>
          <a href={`/admin/signalements/${id}`} onClick={event => {
            if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
              event.preventDefault();
              examine(id);
            }
          }}>{reference}</a>
          <time dateTime={new Date(report.createdAt).toISOString()}>{date.format(new Date(report.createdAt))}</time>
          <span className={`cc-status status-${status.toLowerCase()}`}>
            {reportStatuses[status as keyof typeof reportStatuses] ?? status}
          </span>
        </header>
        <h3 id={`rp-title-${id}`}><Flag size={16} />{report.subject}</h3>
        <div className="rp-people">
          <div>
            <AdminReviewAvatar className={s.avatar} userId={client.id} name={client.name} hasPhoto={!!client.profilePhotoMime} />
            <div><small>Client</small><strong>{client.name}</strong><span>{client.email}</span></div>
          </div>
          <div>
            {professional
              ? <AdminReviewAvatar className={s.avatar} userId={professional.id} name={name || professional.name} hasPhoto={!!professional.profilePhotoMime} />
              : <span className={s.avatar}><UserRoundX size={17} /></span>}
            <div>
              <small>Professionnel signalé</small>
              <strong>{name || "Profil indisponible"}</strong>
              {professional ? professional.name !== name && <span>{professional.name}</span> : <span>Profil supprimé</span>}
            </div>
          </div>
        </div>
        <footer>
          <div>
            {report.response?.trim() ? <span><CheckCheck size={15} />Réponse envoyée</span>
              : <span className="rp-wait"><MessageCircle size={14} />Sans réponse</span>}
            {report.closedAt && <span><Clock3 size={13} />Clôturé</span>}
          </div>
          <button className={s.action} aria-label={`Examiner le dossier ${reference}`} aria-haspopup="dialog"
            onClick={() => examine(id)}>Examiner le dossier <ArrowUpRight size={15} /></button>
        </footer>
      </article>;
    })}
  </div>;
}
