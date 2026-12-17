"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, FileText, LoaderCircle, ReceiptText, RefreshCw, RotateCcw, X } from "lucide-react";
import type { adminPayments } from "@/app/lib/admin-operations";
import { commissionLabel } from "@/lib/payment-allocation";
import { testMoney } from "@/lib/payment-rules";
import { adminDate, adminMoney } from "./AdminWorkspace";
import AdminReviewAvatar from "./AdminReviewAvatar";

type Data = Awaited<ReturnType<typeof adminPayments>>;
export type Payment = Data["rows"][number];
export const labels: Record<string, string> = { SUCCEEDED: "Réussi", PARTIALLY_REFUNDED: "Remboursé en partie", REFUNDED: "Remboursé", OPEN: "Ouvert", PENDING: "En attente", PROCESSING: "En traitement", FAILED: "Échoué", EXPIRED: "Expiré", CREATING: "Initialisation" };
export function collected(payment: Payment) {
  return ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(payment.status);
}
function receipt(payment: Payment) {
  return payment.paymentIntentId && collected(payment)
    ? `/api/admin/payments/${payment.id}/recu` : null;
}
export function PaymentStatus({ status }: { status: string }) {
  const tone = status === "SUCCEEDED" ? "green" : ["REFUNDED", "PARTIALLY_REFUNDED", "FAILED"].includes(status) ? "red" : status === "EXPIRED" ? "neutral" : "orange";
  return <span className={`ap-status ap-${tone}`}><i/>{labels[status] ?? status}</span>;
}
export function Person({ person, professional = false }: { person: Payment["invoice"]["quote"]["request"]["professional"] | Payment["invoice"]["quote"]["request"]["client"]; professional?: boolean }) {
  const name = "businessName" in person ? person.businessName || person.name : person.name;
  return <div className="ap-person"><AdminReviewAvatar userId={person.id} name={name} hasPhoto={!!person.profilePhotoMime} professional={professional}/><span title={name}>{name}</span></div>;
}

function Split({ payment, summary = false }: { payment: Payment; summary?: boolean }) {
  const a = payment.allocation;
  const paid = collected(payment);
  return <dl className="ap-lines">
    <div><dt>{summary ? "Remboursement intégral" : paid ? "Montant encaissé" : "Tentative non encaissée"}</dt>
      <dd>{adminMoney(payment.amountMillimes)}</dd></div>
    {payment.stripeAmount !== null && payment.currency !== "tnd" &&
      <div><dt>Devise Stripe Test</dt><dd>{testMoney(payment.stripeAmount, payment.currency)}</dd></div>}
    {paid && a ? <>
      <div><dt>Commission HomeFix · {commissionLabel(a.commissionBps)}</dt><dd>{adminMoney(a.commissionMillimes)}</dd></div>
      <div><dt>Part pro · {commissionLabel(10000 - a.commissionBps)}</dt><dd>{adminMoney(a.professionalMillimes)}</dd></div>
      {a.refundedMillimes > 0 && <>
        <div className="ap-loss"><dt>Total remboursé</dt><dd>−{adminMoney(a.refundedMillimes)}</dd></div>
        <div><dt>Commission annulée</dt><dd>−{adminMoney(a.refundedCommissionMillimes)}</dd></div>
        <div><dt>Part pro annulée</dt><dd>−{adminMoney(a.refundedProfessionalMillimes)}</dd></div>
        <div><dt>Commission nette</dt><dd>{adminMoney(a.commissionMillimes - a.refundedCommissionMillimes)}</dd></div>
        <div><dt>Part pro nette</dt><dd>{adminMoney(a.professionalMillimes - a.refundedProfessionalMillimes)}</dd></div>
      </>}
    </> : <div><dt>Répartition</dt><dd>{paid ? "Indisponible" : "Aucune"}</dd></div>}
  </dl>;
}

function RefundAction({ payment }: { payment: Payment }) {
  const router = useRouter();
  const modal = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const sync = !!payment.refund;
  const label = sync ? "Vérifier dans Stripe" : "Rembourser";
  const eligible = sync ? payment.refund?.status !== "SUCCEEDED" : payment.status === "SUCCEEDED" && !!payment.paymentIntentId;
  const request = payment.invoice.quote.request;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !eligible) return;
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (!sync && (reason.length < 10 || reason.length > 1000)) {
      setError("Saisissez un motif de 10 à 1 000 caractères hors espaces de début et de fin.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/payments/${payment.id}/refund`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sync ? { action: "SYNC" } : { action: "REFUND", reason }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result?.error || "Vérification impossible. Actualisez la transaction.");
        return;
      }
      setFeedback(result?.status === "SUCCEEDED" ? "Remboursement confirmé par Stripe Test."
        : result?.status === "FAILED" ? "Le remboursement a échoué. Vérifiez son état dans Stripe."
        : "Remboursement en attente de confirmation Stripe.");
      modal.current?.close();
    } catch {
      setError("Confirmation indisponible. Vérifiez le statut de la transaction avant de réessayer.");
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  const notice = feedback && <p className="ap-feedback" role="status">{feedback}</p>;
  if (!eligible || (!sync && feedback)) return notice;
  return <>
    {notice}
    <button className={sync ? "ap-btn" : "ap-btn ap-danger"}
      onClick={() => { setError(""); modal.current?.showModal(); }}>
      {sync ? <RefreshCw size={15}/> : <RotateCcw size={15}/>}{label}
    </button>
    <dialog ref={modal} className="ap-confirm" aria-labelledby="ap-confirm-title" onCancel={e => { if (busy) e.preventDefault(); }}>
      <form onSubmit={submit}>
        <header><h2 id="ap-confirm-title">{sync ? "Vérifier le remboursement" : "Confirmer le remboursement"}</h2>
          <button type="button" className="ap-btn" disabled={busy} aria-label="Fermer la confirmation" onClick={() => modal.current?.close()}><X size={17}/></button>
        </header>
        <div className="ap-confirm-body">
          <strong>{request.client.name} · {request.title}</strong>
          <Split payment={payment} summary/>
          {sync ? <p>Vérifier auprès de Stripe Test le statut de la demande déjà enregistrée.</p> : <>
            <p>Stripe Test remboursera la totalité du paiement dans sa devise d’origine. La commission et la part professionnelle seront annulées après confirmation.</p>
            <label>Motif du remboursement
              <textarea name="reason" required minLength={10} maxLength={1000} disabled={busy} rows={3} placeholder="Précisez le motif en 10 caractères minimum"/>
            </label>
          </>}
          {error && <p className="ap-loss" role="alert">{error}</p>}
        </div>
        <footer>
          <button type="button" className="ap-btn" disabled={busy} onClick={() => modal.current?.close()}>Annuler</button>
          <button type="submit" className={sync ? "ap-btn ap-primary" : "ap-btn ap-danger"} disabled={busy}>
            {busy ? <><LoaderCircle size={15}/>Traitement…</> : sync ? "Vérifier" : "Confirmer le remboursement"}
          </button>
        </footer>
      </form>
    </dialog>
  </>;
}

export default function AdminPaymentDetails({ payment, close }: { payment: Payment; close: () => void }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const r = payment.invoice.quote.request;
  const url = receipt(payment);
  const a = payment.allocation;
  const refund = payment.refund;
  useEffect(() => { drawer.current?.showModal(); }, []);

  return <dialog ref={drawer} className="ap-drawer" aria-labelledby="ap-detail-title"
    onClose={event => { if (event.target === event.currentTarget) close(); }}
    onClick={event => {
      if (event.target === event.currentTarget && event.clientX < event.currentTarget.getBoundingClientRect().left) drawer.current?.close();
    }}>
    <header><ReceiptText size={20}/><h2 id="ap-detail-title">Détail de la transaction</h2>
      <button className="ap-btn" aria-label="Fermer les détails" onClick={() => drawer.current?.close()}><X size={18}/></button>
    </header>
    <div className="ap-body">
      <section className="ap-identity">
        <PaymentStatus status={payment.status}/>
        <small>{collected(payment) ? "Encaissement initial" : "Tentative non encaissée"}</small>
        <strong>{adminMoney(payment.amountMillimes)}</strong>
        <span>Stripe Test · {adminDate(payment.createdAt)}</span>
      </section>
      <section>
        <h3>Participants et intervention</h3>
        <div className="ap-parties">
          <div>Client<Person person={r.client}/></div>
          <div>Professionnel<Person person={r.professional} professional/></div>
        </div>
        <Link href={`/admin/demandes/${r.id}`}>INT-{r.id} · {r.title} <ArrowUpRight size={15}/></Link>
      </section>
      <section>
        <h3>Répartition du paiement</h3>
        <Split payment={payment}/>
        {a?.historical && <p>Paiement historique sans commission rétroactive.</p>}
        {a && <p>Part professionnelle avant sanctions individuelles.</p>}
      </section>
      <section>
        <h3>Historique disponible</h3>
        <ol>
          <li>Création de la transaction<small>{adminDate(payment.createdAt)}</small></li>
          {a && <li>Répartition comptabilisée<small>{adminDate(a.createdAt)}</small></li>}
          {refund && <>
            <li>Demande de remboursement<small>{adminDate(refund.createdAt)}</small></li>
            <li>Remboursement · {labels[refund.status] ?? refund.status}<small>{adminDate(refund.updatedAt)}</small></li>
          </>}
        </ol>
        <details><summary>Références du paiement</summary>
          <p>Transaction · {payment.id}</p>
          {payment.paymentIntentId && <p>Stripe · {payment.paymentIntentId}</p>}
          {refund?.stripeRefundId && <p>Remboursement · {refund.stripeRefundId}</p>}
        </details>
      </section>
    </div>
    <footer>
      {url && <a className="ap-btn" href={url} target="_blank" rel="noreferrer"><FileText size={15}/>Consulter le reçu</a>}
      <RefundAction payment={payment}/>
    </footer>
  </dialog>;
}
