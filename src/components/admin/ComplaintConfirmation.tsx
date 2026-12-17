"use client";

import { useEffect, useRef } from "react";
import { ShieldCheck } from "lucide-react";

export default function ComplaintConfirmation({ title, message, confirm, onCancel, onConfirm }: {
  title: string; message: string; confirm: string; onCancel: () => void; onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className="sp-confirm" aria-label={title} onCancel={onCancel}>
    <ShieldCheck size={25} />
    <h3>{title}</h3>
    <p>{message}</p>
    <footer>
      <button type="button" onClick={onCancel}>Annuler</button>
      <button type="button" onClick={onConfirm}>{confirm}</button>
    </footer>
  </dialog>;
}
