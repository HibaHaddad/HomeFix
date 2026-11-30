"use client";

import Link from "next/link";
import { CheckCircle2, Flag, ImagePlus, LoaderCircle, X } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { reportHref, reportReasons, SUPPORT_FILE_LIMIT } from "@/lib/support-complaints";
import styles from "./ProfessionalReportButton.module.css";

export default function ProfessionalReportButton({ professionalId, name, iconOnly = false }: { professionalId: number; name: string; iconOnly?: boolean }) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const dialogTitle = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<number | null>(null);

  function open() {
    setError("");
    dialog.current?.showModal();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    const body = new FormData(event.currentTarget);
    const photo = body.get("files");
    if (photo instanceof File && photo.size > SUPPORT_FILE_LIMIT) {
      setError("La photo ne doit pas dépasser 5 Mo.");
      return;
    }
    body.set("type", "report");
    body.set("professionalId", String(professionalId));
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/client/reclamations", { method: "POST", body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Impossible d’envoyer le signalement.");
      setReceipt(data.id);
      dialogTitle.current?.focus();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Connexion indisponible.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return <>
    <button ref={trigger} type="button" className={`${styles.trigger} ${iconOnly ? styles.iconTrigger : styles.labeledTrigger}`}
      aria-label={`Signaler ${name}`} aria-haspopup="dialog" title={iconOnly ? "Signaler" : undefined} onClick={open}>
      <Flag size={16} aria-hidden="true"/>{!iconOnly && "Signaler"}
    </button>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId}
      onClose={() => trigger.current?.focus()}
      onCancel={event => { if (sending.current) event.preventDefault(); }}>
      <header className={styles.header}>
        <span className={styles.icon}>{receipt ? <CheckCircle2 size={23}/> : <Flag size={23}/>}</span>
        <button type="button" className={styles.close} aria-label="Fermer" disabled={busy} onClick={() => dialog.current?.close()}><X size={20}/></button>
      </header>
      <h2 id={titleId} ref={dialogTitle} tabIndex={-1}>{receipt ? "Signalement envoyé" : "Signaler un professionnel"}</h2>
      {receipt ? <div role="status">
        <p>L’équipe HomeFix a reçu votre signalement concernant <strong>{name}</strong>.</p>
        <footer><Link className={styles.primary} href={reportHref(receipt)}>Suivre mon signalement</Link></footer>
      </div> : <>
        <p>Professionnel concerné <strong>{name}</strong></p>
        <form onSubmit={submit}>
          <fieldset disabled={busy}>
            <label>Motif<select name="reportReason" required defaultValue="">
              <option value="" disabled>Choisir un motif</option>
              {Object.entries(reportReasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            <label>Description<textarea name="message" required maxLength={3000} rows={4} placeholder="Décrivez les faits…"/></label>
            <label><span className={styles.photo}><ImagePlus size={16}/>Photo justificative <small>Facultative</small></span>
              <input type="file" name="files" accept="image/jpeg,image/png"/>
              <small>JPG ou PNG, 5 Mo maximum.</small>
            </label>
          </fieldset>
          {error && <p className={styles.error} role="alert">{error} <Link href="/dashboard/signalements">Mes signalements</Link></p>}
          <footer>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => dialog.current?.close()}>Annuler</button>
            <button type="submit" className={styles.primary} disabled={busy}>{busy && <LoaderCircle size={16} className="cx-spin"/>}{busy ? "Envoi…" : "Envoyer le signalement"}</button>
          </footer>
        </form>
      </>}
    </dialog>
  </>;
}
