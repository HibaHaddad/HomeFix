import s from "@/components/admin/AdminUsersList.module.css";
import "../reclamations/support.css";

export default function AdminReviewsLoading() {
  return <div className={`admin-content ${s.directory} sp-inbox`} aria-busy="true" role="status">
    <div className={`${s.hero} sp-hero`}>
      <div><span>Confiance et qualité</span><h1>Avis et modération</h1><p>Chargement des avis…</p></div>
    </div>
    <div className="sp-stats" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => <div className={s.skeleton} key={index} />)}
    </div>
    <div className={s.panel} aria-hidden="true">
      {Array.from({ length: 7 }, (_, index) => <div className={s.skeleton} key={index} />)}
    </div>
  </div>;
}
