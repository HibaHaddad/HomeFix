import s from "@/components/admin/AdminUsersList.module.css";
import "./support.css";

export default function AdminComplaintsLoading() {
  return <div className={`admin-content ${s.directory} sp-inbox`} aria-busy="true" role="status">
    <div className={`${s.hero} sp-hero`}>
      <div><span>Centre de support</span><h1>Réclamations</h1><p>Chargement de la boîte de réception…</p></div>
    </div>
    <div className="sp-stats" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => <div className={s.skeleton} key={index} />)}
    </div>
    <div className={s.panel} aria-hidden="true">
      {Array.from({ length: 7 }, (_, index) => <div className={s.skeleton} key={index} />)}
    </div>
  </div>;
}
