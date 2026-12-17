import type { ReactNode } from "react";
import { CalendarCheck, CircleAlert, ClipboardList, ClipboardCheck, RotateCcw, Wrench } from "lucide-react";
import s from "./AdminUsersList.module.css";
import r from "./AdminRequestList.module.css";

export default function RequestsFrame({ total, children }: { total?: number; children: ReactNode }) {
  return <div className={`admin-content ${s.directory}`}>
    <div className={s.hero}>
      <div>
        <div className={r.summary}>
          <span>Supervision de la plateforme</span>
          {total !== undefined && <b><ClipboardList size={14} />
            {total.toLocaleString("fr-FR")} demande{total > 1 ? "s" : ""} de service
          </b>}
        </div>
        <h1>Demandes et interventions</h1>
        <p>Consultez les demandes, réservations et événements sans modifier leur parcours métier.</p>
      </div>
      <div className={`${s.art} ${r.artwork}`} aria-hidden="true">
        <ClipboardCheck size={52} strokeWidth={1.4} />
        <i><CalendarCheck size={18} /></i>
        <i><Wrench size={21} /></i>
      </div>
    </div>
    {children}
  </div>;
}

export function RequestsError({ retryHref }: { retryHref: string }) {
  return <RequestsFrame>
    <div className={`${s.panel} ${s.empty}`} role="alert">
      <CircleAlert size={32} />
      <h2>Impossible de charger les demandes</h2>
      <p>Réessayez dans quelques instants pour retrouver la liste et vos filtres.</p>
      <a href={retryHref} className={s.action}><RotateCcw size={15} />Réessayer</a>
    </div>
  </RequestsFrame>;
}
