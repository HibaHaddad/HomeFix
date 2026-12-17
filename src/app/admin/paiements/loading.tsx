import "./payments.css";

export default function PaymentsLoading() {
  return <div className="admin-content ap-page ap-loading" role="status">
    <span className="sr-only">Chargement des paiements…</span>
    <i/>
    <div className="ap-kpis">{Array.from({ length: 5 }, (_, index) => <i key={index}/>)}</div>
    <i/><i/><i/><i/>
  </div>;
}
