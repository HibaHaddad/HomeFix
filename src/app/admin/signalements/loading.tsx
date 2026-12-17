import s from "@/components/admin/AdminUsersList.module.css";
import "../reclamations/support.css";
import "./reports.css";

export default function AdminReportsLoading() {
  return <div className={`admin-content ${s.directory} sp-inbox rp-inbox`} aria-busy="true" role="status">
    <div className={`${s.hero} sp-hero`}>
      <div><span>Modération</span><h1>Centre de signalements</h1><p>Chargement des signalements…</p></div>
    </div>
    <div className="sp-stats" aria-hidden="true">
      {Array.from({ length: 5 }, (_, index) => <div className={s.skeleton} key={index} />)}
    </div>
    <div className="rp-cards rp-loading" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => <div className={s.skeleton} key={index} />)}
    </div>
  </div>;
}
