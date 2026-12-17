"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ChartPie, FileSignature, LoaderCircle, Percent, X } from "lucide-react";
import { commissionLabel, validateCommissionBps } from "@/lib/payment-allocation";
import { adminDate } from "./AdminWorkspace";

type Props = { initialBps: number; currentBps: number; versionId?: number; scheduled: Date | null };

function Split({ bps }: { bps: number }) {
  return <div className="ads-split">
    <div className="ads-track" aria-hidden="true"><span style={{ width: `${bps / 100}%` }}/></div>
    <div><span>HomeFix TN</span><strong>{commissionLabel(bps)}</strong></div>
    <div><span>Professionnel</span><strong>{commissionLabel(10000 - bps)}</strong></div>
  </div>;
}

export default function AdminCommissionSettings({ initialBps, currentBps, versionId, scheduled }: Props) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [percent, setPercent] = useState(String(initialBps / 100));
  const [pending, setPending] = useState<number | null>(null);
  const [published, setPublished] = useState<{ id: number; bps: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const latest = published && published.id >= (versionId ?? 0) ? published : { id: versionId, bps: initialBps };
  const active = scheduled ? currentBps : latest.bps;
  const normalized = percent.trim().replace(",", ".");
  const value = Math.round(Number(normalized) * 100);
  const valid = /^\d{1,3}(?:\.\d{1,2})?$/.test(normalized) && value <= 10000;
  const changed = valid && value !== latest.bps;

  async function publish() {
    if (pending === null || busy || pending === latest.bps) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "PAYMENT_COMMISSION", value: { commissionBps: validateCommissionBps(pending) } }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "Enregistrement impossible.");
      setPublished({ id: data.versionId, bps: pending });
      setMessage(`Commission enregistrée dans la version ${data.versionId} du contrat.`);
      dialog.current?.close();
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Enregistrement impossible.");
    } finally { setBusy(false); }
  }

  return <section className="ads-commission" aria-labelledby="commission-heading">
    <article>
      <header><Percent size={18}/><h2 id="commission-heading">Commission HomeFix TN</h2></header>
      <div className="ads-rate"><span>Taux en vigueur</span><strong>{commissionLabel(active)}</strong>
        <small>Part professionnelle · {commissionLabel(10000 - active)}</small></div>
      {scheduled && <p>La version {latest.id} prévoit un taux de <b>{commissionLabel(latest.bps)}</b> à partir du {adminDate(scheduled)}.</p>}
      <form onSubmit={event => {
        event.preventDefault();
        if (!changed || busy) return;
        setError("");
        setPending(value);
        dialog.current?.showModal();
      }}>
        <label htmlFor="ads-rate">Nouveau taux de commission</label>
        <div className="ads-input"><input id="ads-rate" inputMode="decimal" required value={percent} disabled={busy}
          aria-invalid={!valid} aria-describedby="ads-help"
          onChange={event => { setPercent(event.target.value); setMessage(""); }}/>
          <Percent size={16}/></div>
        <small id="ads-help" className={valid ? "" : "ads-error"}>Entre 0 et 100 %, avec deux décimales au maximum.</small>
        <button className="ads-btn ads-primary" disabled={busy || !changed}>Modifier la commission <ArrowRight size={16}/></button>
        {message && <p className="ads-success" role="status">{message}</p>}
      </form>
    </article>
    <article>
      <header><ChartPie size={18}/><h2>{changed ? "Nouvelle répartition" : "Répartition du paiement"}</h2></header>
      {valid ? <Split bps={value}/> : <p>Saisissez un taux valide pour afficher la répartition.</p>}
      <div className="ads-impact">
        <h3><FileSignature size={17}/>Contrat professionnel</h3>
        <p>Chaque modification publie une nouvelle version à signer. Les interventions déjà créées conservent leur taux.</p>
        <Link href="/admin/contrats">Gestion des contrats <ArrowRight size={14}/></Link>
      </div>
    </article>
    <dialog className="ads-confirm" ref={dialog} aria-labelledby="ads-confirm-title"
      onCancel={event => { if (busy) event.preventDefault(); }}>
      <header><h2 id="ads-confirm-title">Confirmer la commission</h2>
        <button className="ads-btn" disabled={busy} aria-label="Fermer" onClick={() => dialog.current?.close()}><X size={16}/></button>
      </header>
      {pending !== null && <>
        <p>Le taux de la dernière version publiée passera de <b>{commissionLabel(latest.bps)}</b> à <b>{commissionLabel(pending)}</b>.</p>
        <Split bps={pending}/>
        <p>Vous allez publier une nouvelle version du contrat. Les professionnels concernés seront invités à la signer. Les interventions déjà créées conservent leur taux.</p>
        {scheduled && <p>Date d’effet prévue le {adminDate(scheduled)}.</p>}
        {error && <p className="ads-error" role="alert">{error}</p>}
        <footer>
          <button className="ads-btn" disabled={busy} onClick={() => dialog.current?.close()}>Annuler</button>
          <button className="ads-btn ads-primary" disabled={busy || !changed} onClick={publish}>
            {busy ? <><LoaderCircle size={16}/>Publication…</> : "Confirmer et publier"}
          </button>
        </footer>
      </>}
    </dialog>
  </section>;
}
