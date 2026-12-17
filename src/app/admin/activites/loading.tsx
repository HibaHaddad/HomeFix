import "./audit.css";

export default function AuditLoading() {
  return <div className="admin-content au-page au-loading" role="status">
    <span className="sr-only">Chargement du journal d’audit…</span>
    <i/>
    <div className="au-kpis">{Array.from({ length: 4 }, (_, i) => <i key={i}/>)}</div>
    <div className="au-history">{Array.from({ length: 8 }, (_, i) => <i key={i}/>)}</div>
  </div>;
}
