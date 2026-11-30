"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clock3, UserX, Wrench, Save, LoaderCircle } from "lucide-react";
import { sanctionLabels, type SanctionRuleInput } from "@/lib/sanctions";

function SanctionRuleFields({ rules, busy, change }: {
  rules: SanctionRuleInput[]; busy: boolean; change: (id: string, patch: Partial<SanctionRuleInput>) => void;
}) {
  return <div className="sn-rules">{rules.map(rule => {
    const Icon = rule.id === "LATE" ? Clock3 : rule.id === "NO_SHOW" ? UserX : Wrench;
    const late = rule.id === "LATE";
    return <article className={`sn-rule ${late ? "warning" : "danger"}`} key={rule.id}>
      <header><span className="sn-icon"><Icon size={22}/></span><label className="sn-switch"><input type="checkbox" checked={rule.enabled} disabled={busy} onChange={event => change(rule.id, { enabled: event.target.checked })}/><span/>{rule.enabled ? "Active" : "Inactive"}</label></header>
      <h2>{sanctionLabels[rule.id]}</h2>
      <label>{late ? "Retard supérieur à (minutes)" : "Délai après la fin prévue (minutes)"}
        <input type="number" min="0" max="10080" step="1" required disabled={busy} value={rule.thresholdMinutes} onChange={event => change(rule.id, { thresholdMinutes: Number(event.target.value) })}/>
      </label>
      <label>{late ? "Pénalité sur la note ajustée (étoiles)" : "Pénalité financière (DT)"}
        <input type="number" min={late ? "0.01" : "0.001"} max={late ? "4" : "1000"} step={late ? "0.01" : "0.001"} required disabled={busy}
          value={late ? rule.ratingHundredths / 100 : rule.amountMillimes / 1000}
          onChange={event => change(rule.id, late ? { ratingHundredths: Math.round(Number(event.target.value) * 100) } : { amountMillimes: Math.round(Number(event.target.value) * 1000) })}/>
      </label>
      <small>{late ? "Note ajustée minimum de 1/5. Les avis clients sont conservés." : "Déduction du solde comptable simulé."}</small>
    </article>;
  })}</div>;
}

export default function AdminSanctionRules({ initial }: { initial: SanctionRuleInput[] }) {
  const [rules, setRules] = useState(initial), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false); const router = useRouter();
  const change = (id: string, patch: Partial<SanctionRuleInput>) => { setRules(rows => rows.map(row => row.id === id ? { ...row, ...patch } : row)); setMessage(""); };
  return <form className="sn-rules-form" onSubmit={async event => {
    event.preventDefault(); if (busy) return; setBusy(true); setMessage(""); setFailed(false);
    try { const response = await fetch("/api/admin/sanctions/rules", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rules }) }); const result = await response.json(); if (!response.ok) throw new Error(result.error); setMessage(`Version ${result.versionId} disponible dans Gestion des contrats.`); router.refresh(); }
    catch (e) { setFailed(true); setMessage(e instanceof Error ? e.message : "Enregistrement impossible."); }
    finally { setBusy(false); }
  }}><SanctionRuleFields rules={rules} busy={busy} change={change}/><footer><p>Une modification publie une nouvelle version du contrat. Chaque intervention conserve les règles fixées lors de sa création.</p><button className="admin-button admin-button-primary" disabled={busy}>{busy ? <LoaderCircle size={16}/> : <Save size={16}/>}Publier les règles</button></footer>{message && <p className={failed ? "admin-action-error" : "sn-success"} role={failed ? "alert" : "status"}>{message}</p>}</form>;
}
