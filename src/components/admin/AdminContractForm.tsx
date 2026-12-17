"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, CheckCircle2, CircleAlert, LoaderCircle, Plus, Send, X } from "lucide-react";
import { contractChangeNotice } from "@/lib/professional-contracts";

type Initial = { id: number; clauses: string; effectiveDate: string; commission: string };
type Step = "edit" | "confirm" | "discard";

function useContractDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  function open() {
    ref.current?.showModal();
    ref.current?.scrollTo(0, 0);
  }
  async function close() {
    const dialog = ref.current;
    if (!dialog?.open) return;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      dialog.dataset.closing = "true";
      await new Promise(resolve => setTimeout(resolve, 160));
      delete dialog.dataset.closing;
    }
    dialog.close();
  }
  return { ref, open, close };
}

export function ContractConditions({ title, children, compact = false }: {
  title: string; children: ReactNode; compact?: boolean;
}) {
  const { ref, open, close } = useContractDialog();
  return <>
    <button className="ct-read" onClick={open} aria-haspopup="dialog" aria-label={`Consulter les conditions · ${title}`}>
      <BookOpen size={15} />{compact ? "Conditions" : "Consulter les conditions"}
    </button>
    <dialog className="ct-dialog" ref={ref} aria-label={title} onCancel={event => { event.preventDefault(); void close(); }}>
      <header><h2>{title}</h2><button aria-label="Fermer" onClick={close}><X size={18} /></button></header>
      <div className="ct-terms">{children}</div>
    </dialog>
  </>;
}

export default function AdminContractForm({ initial }: { initial: Initial | null }) {
  const router = useRouter();
  const { ref, open, close } = useContractDialog();
  const [base, setBase] = useState<Initial | null>(null);
  const [clauses, setClauses] = useState("");
  const [date, setDate] = useState("");
  const [step, setStep] = useState<Step>("edit");
  const [busy, setBusy] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dirty = !!base && (base.clauses !== clauses || base.effectiveDate !== date);

  useEffect(() => {
    if (!dirty && !busy) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true; }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6500);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!base) return;
    ref.current?.scrollTo(0, 0);
    ref.current?.querySelector<HTMLElement>(step === "edit" ? "textarea" : "footer button")?.focus({ preventScroll: true });
  }, [base, step, ref]);

  function begin() {
    if (!initial) return;
    setBase(initial);
    setClauses(initial.clauses);
    setDate(initial.effectiveDate);
    setStep("edit");
    setError("");
    setNotice("");
    open();
  }

  async function finish() {
    await close();
    setBase(null);
    setClauses("");
    setDate("");
    setError("");
  }

  function cancel() {
    if (busy) return;
    if (step !== "edit") setStep("edit");
    else if (dirty) setStep("discard");
    else void finish();
  }

  async function publish() {
    if (!base || busy || step !== "confirm") return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/contrats", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ basedOn: base.id, clauses, effectiveDate: date }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Publication indisponible.");
      await finish();
      setNotice(data.id === base.id ? "Conditions inchangées. Aucune nouvelle version publiée."
        : `Version ${data.id} publiée. Les professionnels concernés ont été notifiés.`);
      startTransition(() => {
        router.replace(`/admin/contrats?version=${data.id}`, { scroll: false });
        router.refresh();
      });
    } catch (cause) {
      setStep("edit");
      setError(cause instanceof Error && !(cause instanceof SyntaxError) ? cause.message : "Publication indisponible. Réessayez.");
    } finally { setBusy(false); }
  }

  return <>
    <button className="ct-new" onClick={begin} disabled={!initial || refreshing} aria-haspopup="dialog">
      <Plus size={18} />Nouvelle version
    </button>
    <dialog ref={ref} className="ct-dialog" aria-labelledby="ct-publish-title"
      onCancel={event => { event.preventDefault(); cancel(); }}>
      <header>
        <h2 id="ct-publish-title">{step === "edit" ? "Publier une nouvelle version"
          : step === "confirm" ? "Confirmer la publication" : "Abandonner les modifications ?"}</h2>
        <button disabled={busy} onClick={cancel} aria-label={step === "edit" ? "Fermer" : "Revenir au formulaire"}><X size={18} /></button>
      </header>
      {base && (step === "edit" ? <form onSubmit={event => {
        event.preventDefault();
        if (clauses.trim().length < 10) { setError("Saisissez au moins 10 caractères hors espaces de début et de fin."); return; }
        setError("");
        setStep("confirm");
      }}>
        <div className="ct-fields">
          {error && <div className="ct-warning" role="alert"><CircleAlert size={18} />{error}</div>}
          <div className="ct-base"><b>Version {base.id + 1} prévue</b>À partir de la version {base.id} · Commission {base.commission}</div>
          <label>Date d’effet à Tunis (facultative)
            <input type="date" name="effectiveDate" value={date} onChange={e => setDate(e.target.value)} aria-describedby="ct-date-help" />
          </label>
          <p id="ct-date-help">Laissez ce champ vide pour une prise d’effet immédiate. Une date future permet de signer à l’avance, avant l’entrée en vigueur à minuit à Tunis.</p>
          <label>Obligations et clauses du contrat
            <textarea name="clauses" rows={10} required minLength={10} maxLength={6000} value={clauses} onChange={e => setClauses(e.target.value)} />
          </label>
          <small>{clauses.length.toLocaleString("fr-FR")} / 6 000 caractères</small>
        </div>
        <footer>
          <button type="button" onClick={cancel}>Annuler</button>
          <button type="submit" className="ct-primary"><Send size={15} />Publier et demander les signatures</button>
        </footer>
      </form> : <div>
        <div className="ct-fields">
          {step === "discard" ? <p>Les modifications de la date et des clauses seront perdues si vous fermez cet éditeur.</p> : <>
            <strong>{date ? `Prise d’effet le ${date.split("-").reverse().join("/")} à minuit à Tunis` : "Prise d’effet immédiate"}</strong>
            <p>Si les conditions changent, les professionnels approuvés non suspendus recevront une notification dès la publication. Ils devront signer la nouvelle version pour poursuivre leur activité à partir de sa date d’effet.</p>
            <p>{contractChangeNotice}</p>
            <p>La commission de {base.commission} et les règles de pénalité de la version {base.id} sont reprises. Les contrats déjà signés restent intacts.</p>
          </>}
        </div>
        <footer>
          <button disabled={busy} onClick={cancel}>{step === "discard" ? "Continuer la saisie" : "Revenir au formulaire"}</button>
          {step === "discard" ? <button className="ct-danger" onClick={finish}>Abandonner</button>
            : <button disabled={busy} aria-busy={busy} className="ct-primary" onClick={publish}>
              {busy ? <><LoaderCircle size={16} />Publication…</> : "Confirmer et publier"}
            </button>}
        </footer>
      </div>)}
    </dialog>
    {notice && <div role="status" className="ct-toast"><CheckCircle2 size={19} />{notice}
      <button aria-label="Masquer la notification" onClick={() => setNotice("")}><X size={16} /></button>
    </div>}
  </>;
}
