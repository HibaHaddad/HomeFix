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

export default function ClientAccountSecurity({ onClose, professional = false }: {
  onClose: (changed: boolean) => void;
  professional?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { dialog.current?.showModal(); }, []);

  async function close(changed: boolean) {
    if (closing.current) return;
    closing.current = true;
    if (professional && dialog.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      await dialog.current.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(6px)" }], 140).finished.catch(() => {});
    }
    dialog.current?.close();
    onClose(changed);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || closing.current) return;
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
      if (!response.ok || !result.ok) {
        setError(result.error || "Modification impossible.");
        return;
      }
      form.reset();
      await close(true);
    } catch {
      setError("Modification impossible. Vérifiez votre connexion et réessayez.");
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
      {professional ? <footer>
        <button type="button" disabled={busy} onClick={() => close(false)}>Annuler</button>
        <button type="submit" className="cx-btn" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer le mot de passe"}</button>
      </footer> : <button type="submit" className="cx-btn" disabled={busy}>{busy ? "Mise à jour…" : "Mettre à jour le mot de passe"}</button>}
    </form>
  </dialog>;
}
