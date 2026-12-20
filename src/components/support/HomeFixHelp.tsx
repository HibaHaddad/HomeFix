"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, CircleHelp, ClipboardList, Headphones, LoaderCircle, ArrowUpRight, X, RotateCcw, Send } from "lucide-react";
import styles from "./HomeFixHelp.module.css";
import { professionalTopics, supportTopics, SUPPORT_FILE_LIMIT, SUPPORT_TOTAL_LIMIT, type SupportIntervention, type ClientSupportPage } from "@/lib/support-complaints";
import SupportFiles from "./SupportFiles";
import hub from "./CareHub.module.css";
import ClientComplaintHistory from "./ClientComplaintHistory";

export default function HomeFixHelp({ name, email, professional = false, initialRequestId, selectedId, interventions = [], history }: { name: string; email: string; professional?: boolean; initialRequestId?: number; selectedId?: number; interventions?: SupportIntervention[]; history?: ClientSupportPage }) {
  const endpoint = professional ? "/api/professionnel/reclamations" : "/api/client/reclamations";
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [fileError, setFileError] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [openedAs, setOpenedAs] = useState("complaint");
  const sending = useRef(false);
  const submissionId = useRef<string | null>(null);
  const [type, setType] = useState("complaint");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState(initialRequestId ? "intervention" : "");
  const [requestId, setRequestId] = useState(initialRequestId ? String(initialRequestId) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const interventionRequired = !professional && type === "complaint" && category === "intervention";
  const selected = interventions.find(item => String(item.id) === requestId);

  useEffect(() => {
    if (initialRequestId) dialog.current?.showModal();
  }, [initialRequestId]);

  function openForm(kind: "help" | "complaint") {
    setFileError("");
    setOpenedAs(kind);
    setType(kind);
    setSuccess("");
    setError("");
    dialog.current?.showModal();
    dialog.current?.querySelector("form")?.scrollTo(0, 0);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setError(""); setSuccess("");
    if (files.length > 3 || files.some(file => file.size > SUPPORT_FILE_LIMIT) || files.reduce((sum, file) => sum + file.size, 0) > SUPPORT_TOTAL_LIMIT) { setError("Joignez au maximum 3 fichiers de 5 Mo chacun, pour un total de 10 Mo."); return; }
    const body = new FormData();
    body.set("type", type); body.set("category", category); body.set("requestId", requestId); body.set("subject", String(values.get("subject") ?? "")); body.set("message", description);
    for (const file of files) body.append("files", file);
    sending.current = true; setBusy(true);
    try {
      submissionId.current ??= crypto.randomUUID();
      const response = await fetch(endpoint, { method: "POST", body, headers: { "Idempotency-Key": submissionId.current } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "L’envoi a échoué. Réessayez.");
      form.reset();
      dialog.current?.close();
      setSuccess("Votre demande a bien été envoyée à l’équipe HomeFix. Vous pouvez suivre son traitement ci-dessous.");
      router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Connexion impossible. Votre message est conservé pour réessayer."); }
    finally { sending.current = false; setBusy(false); }
  }

  function resetForm() {
    submissionId.current = null;
    setType(openedAs);
    setFiles([]);
    setFileError("");
    setDescription("");
    setCategory(initialRequestId ? "intervention" : "");
    setRequestId(initialRequestId ? String(initialRequestId) : "");
    setError("");
    setSuccess("");
  }

  const form = <form method="post" action={endpoint}
    encType="multipart/form-data" onSubmit={submit} onReset={resetForm} aria-busy={busy}>
        <fieldset disabled={busy} className={styles.formFields}>
        <fieldset className={styles.type}><legend>Votre demande</legend>
          <label className={type === "help" ? styles.selected : ""}><input type="radio" name="type" value="help" checked={type === "help"} onChange={() => setType("help")} /><CircleHelp size={19} /><span><strong>Demande d’aide</strong><small>Une question ou un accompagnement</small></span></label>
          <label className={type === "complaint" ? styles.selected : ""}><input type="radio" name="type" value="complaint" checked={type === "complaint"} onChange={() => setType("complaint")} /><ClipboardList size={19} /><span><strong>Réclamation</strong><small>Un problème à signaler</small></span></label>
        </fieldset>
        <div className={styles.fields}>
          <label><span>{professional ? "Nom professionnel" : "Nom complet"}</span><input value={name} readOnly autoComplete={professional ? "organization" : "name"} /></label>
          <label><span>Adresse e-mail</span><input type="email" value={email} readOnly autoComplete="email" /></label>
          <label><span>Catégorie <b>*</b></span><select name="category" required value={category} onChange={event => setCategory(event.target.value)}><option value="" disabled>Choisir une catégorie</option>{Object.entries(professional ? professionalTopics : supportTopics).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>
            <span>Intervention concernée {interventionRequired ? <b>*</b> : <small>(facultatif)</small>}</span>
            <select name="requestId" value={requestId} onChange={event => setRequestId(event.target.value)} required={interventionRequired}>
              <option value="">{interventions.length ? "Choisir une intervention" : "Aucune intervention enregistrée"}</option>
              {interventions.map(item => <option key={item.id} value={item.id}>{item.title} · {item.client ?? item.professional}</option>)}
            </select>
            {selected && <small className={styles.selectionNote}>{professional ? "Client concerné" : "Professionnel concerné"} : {selected.client ?? selected.professional}</small>}
          </label>
          <label className={styles.wide}><span>Sujet <b>*</b></span><input name="subject" required minLength={5} maxLength={150} placeholder={type === "complaint" ? "Résumez le problème rencontré" : "Comment pouvons-nous vous aider ?"} /></label>
          <label className={styles.wide}><span>{type === "complaint" ? "Détails de la réclamation" : "Votre message"} <b>*</b></span><textarea name="message" required minLength={20} maxLength={3000} rows={5} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Précisez les faits, la date et toute information utile pour comprendre votre situation." /><small className={styles.counter}>{description.length} / 3 000 caractères</small></label>
          <SupportFiles files={files} onChange={setFiles} disabled={busy} error={fileError} setError={setFileError}/>
        </div>
        <footer className={styles.footer}><span>Les champs marqués d’un * sont obligatoires.</span><div>{professional && <button type="button" onClick={() => dialog.current?.close()}>Annuler</button>}<button type="reset"><RotateCcw size={14} />Effacer</button><button type="submit" disabled={busy}>{busy ? <LoaderCircle size={14} className={styles.spinner}/> : <Send size={14}/>} {busy ? "Envoi en cours…" : "Envoyer la demande"}</button></div></footer>
        </fieldset>
        {error && <p className={styles.error} role="alert">{error}</p>}
      </form>;

  return <div className={hub.hub}>
    <header className={hub.hero}>
      <div><span>À votre écoute</span><h1>Aide & réclamations</h1>
        <p>Contactez l’équipe HomeFix et suivez vos échanges.</p>
      </div>
      <Headphones size={52} strokeWidth={1.5} aria-hidden="true"/>
    </header>
    <div className={hub.choices}>
      <button type="button" aria-haspopup="dialog" onClick={() => openForm("help")}>
        <CircleHelp/><span><strong>Besoin d’aide ?</strong>Posez une question à notre équipe.</span><ArrowUpRight/>
      </button>
      <button type="button" aria-haspopup="dialog" onClick={() => openForm("complaint")}>
        <ClipboardList/><span><strong>Une réclamation ?</strong>Signalez un problème à HomeFix.</span><ArrowUpRight/>
      </button>
    </div>
    {success && <p className={styles.success} role="status"><CheckCheck size={18}/>{success}</p>}
    <dialog ref={dialog} className={hub.dialog} aria-labelledby="help-form-title"
      onCancel={event => { if (busy) event.preventDefault(); }}
      onClick={event => {
        if (busy || event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.current?.close();
      }}>
      <header>
        <h2 id="help-form-title">{type === "help" ? <><CircleHelp/>Demande d’aide</> : <><ClipboardList/>Réclamation</>}</h2>
        <button type="button" disabled={busy} onClick={() => dialog.current?.close()} aria-label="Fermer"><X size={19}/></button>
      </header>
      {form}
    </dialog>
    {history && <ClientComplaintHistory key={JSON.stringify([selectedId, history.items.map(item => [item.id, item.updatedAt])])} professional={professional} initialPage={history} selectedId={success ? undefined : selectedId}/>}
  </div>;
}
