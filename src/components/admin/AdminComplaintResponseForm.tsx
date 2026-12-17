"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Send } from "lucide-react";

import ComplaintConfirmation from "./ComplaintConfirmation";

export default function AdminComplaintResponseForm({ complaintId, onSuccess, information = false, notify }: {
  complaintId: number;
  onSuccess?: () => void | Promise<void>;
  information?: boolean;
  notify: (text: string, failed?: boolean) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const router = useRouter();
  const [response, setResponse] = useState("");
  const [busy, setBusy] = useState(false);
  const fieldId = information ? "report-information" : "complaint-response";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy) setConfirm(true);
  }

  async function send() {
    if (busy) return;
    setConfirm(false);
    setBusy(true);
    try {
      const result = await fetch(`/api/admin/reclamations/${complaintId}/response`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(information ? { response, kind: "information" } : { response }),
      });
      const data = await result.json().catch(() => null);
      if (!result.ok) throw new Error(data?.error || "La réponse n’a pas pu être envoyée.");
      setResponse("");
      notify(information ? "Demande d’informations envoyée." : "Réponse envoyée et enregistrée dans le dossier.");
      await onSuccess?.();
      router.refresh();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Connexion impossible. Réessayez.";
      notify(message, true);
    } finally {
      setBusy(false);
    }
  }

  return <><form className="admin-complaint-response-form" onSubmit={submit}>
    <label htmlFor={fieldId}>{information ? "Informations à préciser" : "Votre réponse"}</label>
    <textarea id={fieldId} value={response} onChange={(event) => setResponse(event.target.value)} minLength={10} maxLength={3000} rows={information ? 3 : 6} required disabled={busy} placeholder={information ? "Quelles informations souhaitez-vous obtenir ?" : "Rédigez une réponse claire et complète…"}/>
    <div className="admin-complaint-response-form-footer"><small>{response.trim().length} / 3 000 caractères{!information && " · Envoi définitif"}</small><button className="admin-button admin-button-primary" type="submit" disabled={busy || response.trim().length < 10}>{busy ? <LoaderCircle size={15} className="admin-complaint-spinner"/> : <Send size={15}/>} {busy ? "Envoi…" : information ? "Demander des informations" : "Envoyer la réponse"}</button></div>
  </form>
    {confirm && <ComplaintConfirmation title={information ? "Demander des précisions ?" : "Envoyer la réponse définitive ?"}
      message={information ? "Le client pourra répondre dans son espace. Attendez son retour avant une nouvelle demande." : "L’utilisateur pourra consulter cette réponse dans son espace. Vous ne pourrez plus la modifier."}
      confirm={information ? "Envoyer la demande" : "Envoyer la réponse"} onCancel={() => setConfirm(false)} onConfirm={send} />}
  </>;
}
