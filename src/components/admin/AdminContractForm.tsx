"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";

export default function AdminContractForm({ initial }: { initial: { id: number; clauses: string; effectiveDate: string } }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const router = useRouter();

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true); setNotice(undefined);
    try {
      const response = await fetch("/api/admin/contrats", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          basedOn: initial.id, clauses: fields.get("clauses"), effectiveDate: fields.get("effectiveDate"),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Publication indisponible.");
      setNotice({ text: data.id === initial.id ? "Les conditions correspondent à la dernière version." : `Version ${data.id} publiée. Les professionnels ont été notifiés.` });
      router.refresh();
    } catch (error) { setNotice({ text: error instanceof Error ? error.message : "Publication indisponible.", error: true }); }
    finally { setBusy(false); }
  }

  return <form onSubmit={publish}>
    <fieldset disabled={busy} className="contract-editor">
      <label className="aw-field"><span>Date d’effet à Tunis, facultative</span><input name="effectiveDate" type="date" defaultValue={initial.effectiveDate}/></label>
      <p>Une date vide rend la version applicable dès sa publication pour les professionnels qui la signent. Une date future permet de signer à l’avance.</p>
      <label className="aw-field"><span>Obligations et clauses du contrat</span><textarea name="clauses" rows={8} minLength={10} maxLength={6000} defaultValue={initial.clauses} required/></label>
      <button className="admin-button admin-button-primary" type="submit"><Send size={15}/>{busy ? "Publication…" : "Publier et demander les signatures"}</button>
    </fieldset>
    {notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "admin-action-error" : undefined}>{notice.text}</p>}
  </form>;
}
