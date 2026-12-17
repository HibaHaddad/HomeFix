import s from "@/components/admin/AdminUsersList.module.css";
import "./categories.css";

export default function AdminCategoriesLoading() {
  return <div className={`admin-content ${s.directory} catalog`} aria-busy="true" aria-live="polite">
    <div className={`${s.hero} catalog-hero`}>
      <div><span>Catalogue de services</span><h1>Chargement des catégories…</h1></div>
    </div>
    <div className={`${s.metrics} catalog-stats`} aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => <div key={index} className={s.skeleton} />)}
    </div>
    <div className={`${s.panel} ${s.skeleton}`} aria-hidden="true" />
    <div className="catalog-grid" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => <div className={`catalog-card ${s.skeleton}`} key={index} />)}
    </div>
  </div>;
}
