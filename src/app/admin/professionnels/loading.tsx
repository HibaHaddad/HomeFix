import UsersFrame from "@/components/admin/UsersFrame";
import "./validation.css";
import s from "@/components/admin/AdminUsersList.module.css";

export default function ProfessionalsLoading() {
  return <UsersFrame professionals>
    <div role="status" aria-busy="true">
      <span className="sr-only">Chargement des professionnels…</span>
      <div className={`${s.metrics} pv-metrics`} aria-hidden="true">
        {Array.from({ length: 5 }, (_, index) => <div className={s.skeleton} key={index} />)}
      </div>
      <div className={s.panel} aria-hidden="true">
        {Array.from({ length: 8 }, (_, index) => <div className={s.skeleton} key={index} />)}
      </div>
    </div>
  </UsersFrame>;
}
