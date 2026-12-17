"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw, X } from "lucide-react";
import AdminComplaintCase, { type ComplaintCase } from "./AdminComplaintCase";

export default function AdminComplaintDrawer({ complaintId, onClose }: { complaintId: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [complaint, setComplaint] = useState<ComplaintCase | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback((signal?: AbortSignal) => {
    return fetch(`/api/admin/reclamations/${complaintId}`, { signal, cache: "no-store" }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Chargement impossible.");
      if (!signal?.aborted) setComplaint(data);
    }).catch(error => {
      if (!signal?.aborted) setError(error instanceof Error ? error.message : "Connexion impossible.");
    }).finally(() => {
      if (!signal?.aborted) setLoading(false);
    });
  }, [complaintId]);
  async function reload() {
    setError("");
    setLoading(true);
    await load();
  }
  useEffect(() => {
    const controller = new AbortController();
    const panel = dialog.current!;
    const trigger = document.activeElement;
    if (!panel.open) panel.showModal();
    void load(controller.signal);
    return () => {
      controller.abort();
      panel.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [load]);
  return <dialog ref={dialog} className="admin-complaint-drawer" aria-labelledby="cc-drawer-title" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) { const bounds = event.currentTarget.getBoundingClientRect(); if (event.clientX < bounds.left) onClose(); } }}>
    <header className="cc-drawer-header"><div><span>{complaint?.reportReason ? "SIGNALEMENT" : "DOSSIER"} · RÉF. REC-{String(complaintId).padStart(4, "0")}</span><h2 id="cc-drawer-title">{complaint?.subject ?? "Détail du dossier"}</h2></div><button className="admin-icon-button" onClick={onClose} aria-label="Fermer le panneau"><X size={20}/></button></header>
    {error ? <div className="cc-drawer-state" role="alert"><p>{error}</p><button className="admin-button admin-button-light" onClick={() => void reload()}><RefreshCw size={15}/>Réessayer</button></div> : !complaint && loading ? <div className="cc-drawer-state" role="status"><LoaderCircle size={24} className="cc-spinner"/><p>Chargement du dossier…</p></div> : complaint && <AdminComplaintCase complaint={complaint} onNavigate={onClose} onUpdated={reload}/>}
  </dialog>;
}
