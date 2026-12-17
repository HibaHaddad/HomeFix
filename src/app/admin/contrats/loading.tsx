import s from "@/components/admin/AdminUsersList.module.css";
import "./contracts.css";

export default function ContractsLoading() {
  return <div className={`admin-content ${s.directory} contracts`} aria-busy="true" role="status">
    <div className={s.hero}><div><span>Gestion contractuelle</span>
      <h1>Gestion des contrats</h1><p>Chargement des versions et des signatures…</p>
    </div></div>
    <div className={`${s.metrics} ct-stats`} aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => <div className={s.skeleton} key={index} />)}
    </div>
    <div className="ct-overview" aria-hidden="true">
      <div className={`${s.skeleton} ct-placeholder`} /><div className={`${s.skeleton} ct-placeholder`} />
    </div>
    <div className={`${s.skeleton} ${s.panel} ct-placeholder`} aria-hidden="true" />
  </div>;
}
