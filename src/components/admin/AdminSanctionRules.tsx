"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Clock3, UserX, Wrench, Save, LoaderCircle, Settings2, Star, Wallet, X, FileCheck2 } from "lucide-react";
import { sanctionLabels, sanctionPenalty, validateSanctionRules, type SanctionRuleInput } from "@/lib/sanctions";

function same(a: SanctionRuleInput, b: SanctionRuleInput) {
  return a.enabled === b.enabled && a.thresholdMinutes === b.thresholdMinutes &&
    a.amountMillimes === b.amountMillimes && a.ratingHundredths === b.ratingHundredths;
}

export default function AdminSanctionRules({ initial }: { initial: SanctionRuleInput[] }) {
  const router = useRouter();
  const modal = useRef<HTMLDialogElement>(null);
  const [drafts, setDrafts] = useState<Record<string, SanctionRuleInput>>({});
  const [editing, setEditing] = useState<SanctionRuleInput | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const rules = initial.map(item => drafts[item.id] ?? item);
  const changed = rules.filter((rule, index) => !same(rule, initial[index]));
  const rating = editing?.id === "LATE";

  useEffect(() => {
    if (editing !== undefined) modal.current?.showModal();
  }, [editing]);

  function open(rule: SanctionRuleInput | null) {
    setEditing(rule);
    setMessage("");
    setError("");
  }

  function close() {
    modal.current?.close();
    setEditing(undefined);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    try {
      if (editing) {
        const form = new FormData(event.currentTarget);
        const value = Number(form.get("value"));
        const draft = {
          ...editing, enabled: form.has("enabled"), thresholdMinutes: Number(form.get("threshold")),
          ...(rating ? { ratingHundredths: Math.round(value * 100) } : { amountMillimes: Math.round(value * 1000) }),
        };
        validateSanctionRules(rules.map(rule => rule.id === draft.id ? draft : rule));
        setDrafts({ ...drafts, [draft.id]: draft });
        close();
        return;
      }
      if (!changed.length) return;
      setBusy(true);
      const response = await fetch("/api/admin/sanctions/rules", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules: validateSanctionRules(rules) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Publication impossible.");
      setDrafts({});
      setMessage(`Version ${result.versionId} publiée dans Gestion des contrats.`);
      close();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enregistrement impossible.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="sn-config">
    <div className="sn-rules">{rules.map(rule => {
      const Icon = rule.id === "LATE" ? Clock3 : rule.id === "NO_SHOW" ? UserX : Wrench;
      const late = rule.id === "LATE";
      const Benefit = late ? Star : Wallet;
      return <article key={rule.id} className={late ? "sn-copper" : "sn-red"}>
        <header><i><Icon size={20}/></i>
          {changed.includes(rule) && <small>Modifiée</small>}
          <span className={`sn-badge ${rule.enabled ? "sn-enabled" : ""}`}>{rule.enabled ? "Active" : "Inactive"}</span>
        </header>
        <h2>{sanctionLabels[rule.id]}</h2>
        <div className="sn-value"><span><Benefit size={15}/>{late ? "Pénalité de notation" : "Pénalité financière"}</span>
          <strong>−{sanctionPenalty(rule)}</strong>
        </div>
        <p>{late ? "Retard supérieur à" : "Délai après la fin prévue"} <b>{rule.thresholdMinutes} min</b></p>
        <button className="sn-btn" aria-label={`Configurer · ${sanctionLabels[rule.id]}`} onClick={() => open(rule)}><Settings2 size={15}/>Configurer</button>
      </article>;
    })}</div>
    <footer><FileCheck2 size={18}/><p>La publication crée une version du contrat. Chaque intervention conserve les règles fixées à sa création.</p>
      {!!changed.length && <button className="sn-btn" onClick={() => setDrafts({})}>Réinitialiser</button>}
      <button className="sn-btn sn-primary" disabled={!changed.length || busy} onClick={() => open(null)}><Save size={15}/>Publier les règles</button>
    </footer>
    {message && <div className="sn-feedback" role="status">{message}</div>}
    {editing !== undefined && <dialog className="sn-edit" ref={modal} aria-labelledby="sn-edit-title"
      onCancel={e => { if (busy) e.preventDefault(); else setEditing(undefined); }}>
      <form key={editing?.id ?? "publish"} onSubmit={submit}>
        <header><h2 id="sn-edit-title">{editing ? sanctionLabels[editing.id] : "Publier les règles"}</h2>
          <button type="button" className="sn-btn" aria-label="Fermer" disabled={busy} onClick={close}><X size={17}/></button>
        </header>
        {editing ? <>
          <label className="sn-switch"><input name="enabled" type="checkbox" defaultChecked={editing.enabled}/>Règle active</label>
          <label>{rating ? "Retard supérieur à (minutes)" : "Délai après la fin prévue (minutes)"}
            <input name="threshold" type="number" min="0" max="10080" step="1" required defaultValue={editing.thresholdMinutes}/>
          </label>
          <label>{rating ? "Pénalité sur la note ajustée (étoiles)" : "Pénalité financière (DT)"}
            <input name="value" type="number" min={rating ? "0.01" : "0.001"} max={rating ? "4" : "1000"} step={rating ? "0.01" : "0.001"}
              required defaultValue={rating ? editing.ratingHundredths / 100 : editing.amountMillimes / 1000}/>
          </label>
          <p>{rating ? "La note ajustée reste au minimum à 1/5. Les avis clients sont conservés." : "La pénalité réduit le solde comptable simulé."} Les changements prendront effet à la publication.</p>
        </> : <>
          <p>Les changements suivants seront publiés dans une nouvelle version du contrat.</p>
          {changed.map(rule => <div className="sn-review" key={rule.id}>
            <b>{sanctionLabels[rule.id]}</b><br/>{rule.enabled ? "Active" : "Inactive"} · {rule.thresholdMinutes} min · {sanctionPenalty(rule)}
          </div>)}
        </>}
        {error && <p role="alert">{error}</p>}
        <footer>
          <button className="sn-btn" type="button" disabled={busy} onClick={close}>Annuler</button>
          <button className="sn-btn sn-primary" type="submit" disabled={busy || (!editing && !changed.length)}>
            {busy ? <LoaderCircle size={16}/> : <Save size={16}/>}{editing ? "Garder les modifications" : busy ? "Publication…" : "Confirmer la publication"}
          </button>
        </footer>
      </form>
    </dialog>}
  </div>;
}
