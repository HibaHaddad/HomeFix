"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, LockKeyhole, X } from "lucide-react";
import styles from "./ClientProfile.module.css";

function PasswordField({ name, label }: { name: string; label: string }) {
  const [visible, setVisible] = useState(false);
  const current = name === "currentPassword";
  return <div className={styles.password}>
    <label htmlFor={name}>{label}</label>
    <div className={styles.field}>
      <LockKeyhole/>
      <input id={name} name={name} type={visible ? "text" : "password"} required
        minLength={current ? undefined : 12} maxLength={current ? 200 : 72}
        autoComplete={current ? "current-password" : "new-password"}
        aria-describedby={current ? undefined : "password-rules"}/>
      <button type="button" aria-label={`${visible ? "Masquer" : "Afficher"} le champ « ${label} »`}
        onClick={() => setVisible(!visible)}>
        {visible ? <EyeOff size={18}/> : <Eye size={18}/>}
      </button>
    </div>
  </div>;
}

export default function ClientAccountSecurity({ onClose }: { onClose: (changed: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { dialog.current?.showModal(); }, []);

  function close(changed: boolean) {
    dialog.current?.close();
    onClose(changed);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    if (values.password !== values.confirmPassword) {
      setError("Les nouveaux mots de passe ne correspondent pas.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/client/compte", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Modification impossible.");
      form.reset();
      close(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Modification impossible.");
    } finally {
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="password-title"
    onClick={event => {
      if (busy || event.target !== event.currentTarget) return;
      const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
      const { clientX, clientY } = event;
      if (clientX < left || clientX > right || clientY < top || clientY > bottom) close(false);
    }}
    onCancel={event => { event.preventDefault(); if (!busy) close(false); }}>
    <header>
      <h2 id="password-title"><LockKeyhole/>Modifier mon mot de passe</h2>
      <button type="button" aria-label="Fermer" disabled={busy} onClick={() => close(false)}><X size={19}/></button>
    </header>
    <form className="cx-form" onSubmit={submit}>
      <PasswordField name="currentPassword" label="Mot de passe actuel"/>
      <PasswordField name="password" label="Nouveau mot de passe"/>
      <p id="password-rules">Au moins 12 caractères, dans la limite de 72 octets.</p>
      <PasswordField name="confirmPassword" label="Confirmer le nouveau mot de passe"/>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="cx-btn" disabled={busy}>{busy ? "Mise à jour…" : "Mettre à jour le mot de passe"}</button>
    </form>
  </dialog>;
}
