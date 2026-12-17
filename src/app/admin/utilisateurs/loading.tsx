import UsersFrame from "@/components/admin/UsersFrame";
import s from "@/components/admin/AdminUsersList.module.css";

export default function AdminUsersLoading() {
  return <UsersFrame>
    <div role="status" aria-busy="true">
      <span className="sr-only">Chargement des utilisateurs…</span>
      <div className={s.metrics} aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => <div className={s.skeleton} key={index} />)}
      </div>
      <div className={s.panel} aria-hidden="true">
        {Array.from({ length: 8 }, (_, index) => <div className={s.skeleton} key={index} />)}
      </div>
    </div>
  </UsersFrame>;
}
