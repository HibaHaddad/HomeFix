import RequestsFrame from "@/components/admin/RequestsFrame";
import s from "@/components/admin/AdminUsersList.module.css";
import r from "@/components/admin/AdminRequestList.module.css";

export default function AdminRequestsLoading() {
  return <RequestsFrame>
    <div role="status" aria-busy="true">
      <span className="sr-only">Chargement des demandes…</span>
      <div className={`${s.metrics} ${r.stats}`} aria-hidden="true">
        {Array.from({ length: 7 }, (_, index) => <div className={s.skeleton} key={index} />)}
      </div>
      <div className={s.panel} aria-hidden="true">
        {Array.from({ length: 8 }, (_, index) => <div className={s.skeleton} key={index} />)}
      </div>
    </div>
  </RequestsFrame>;
}
