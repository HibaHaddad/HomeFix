"use client";

import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, CalendarPlus, Check, ImagePlus, MapPin, Send, X } from "lucide-react";
import GeographicFields, { type GeographicFormValue } from "@/components/GeographicFields";
import SlotPicker, { type Slot } from "./SlotPicker";
import s from "./ProfessionalContact.module.css";

const steps = ["Rendez-vous", "Votre besoin", "Confirmation"];
const dateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Tunis" });
const time = new Intl.DateTimeFormat("fr-FR", { timeStyle: "short", timeZone: "Africa/Tunis" });

type Props = {
  dialog: RefObject<HTMLDialogElement | null>;
  professionalId: number;
  name: string;
  address: string;
  slot: Slot | null;
  setSlot: (slot: Slot | null) => void;
  geographic: GeographicFormValue;
  setGeographic: (value: GeographicFormValue) => void;
  busy: boolean;
  error: string;
  setError: (value: string) => void;
  saved: { conversationId: number } | null;
  submit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
};

export default function ProfessionalContact({ dialog, professionalId, name, address, slot, setSlot,
  geographic, setGeographic, busy, error, setError, saved, submit }: Props) {
  const [step, setStep] = useState(0);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [locationText, setLocationText] = useState(address);
  const [photoCount, setPhotoCount] = useState(0);
  const content = useRef<HTMLDivElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    function fromLink() {
      if (location.hash === "#contact") {
        dialog.current?.showModal();
        setOpen(true);
      }
    }
    fromLink();
    window.addEventListener("hashchange", fromLink);
    return () => window.removeEventListener("hashchange", fromLink);
  }, [dialog]);

  useEffect(() => {
    if (open) {
      content.current?.scrollTo(0, 0);
      content.current?.focus({ preventScroll: true });
    }
  }, [open, step]);

  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: "nearest" });
  }, [error]);

  function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (saved) return submit(event);
    if (!slot) {
      setStep(0);
      setError("Choisissez un créneau encore disponible.");
      return;
    }
    if (step === 1 && message.trim().length < 10) {
      setError("Décrivez votre besoin en 10 caractères minimum.");
      return;
    }
    if (step < 2) return setStep(step + 1);
    if (locationText.trim().length < 5) {
      setError("Indiquez votre adresse en 5 caractères minimum.");
      return;
    }
    if (event.currentTarget.reportValidity()) return submit(event);
  }

  return <>
    <button type="button" id="contact" aria-haspopup="dialog" onClick={() => { dialog.current?.showModal(); setOpen(true); }}>
      <CalendarPlus size={18}/>Demander une intervention
    </button>
    <dialog ref={dialog} className={s.modal} aria-labelledby="request-title"
      onCancel={e => { if (busy) e.preventDefault(); }}
      onClose={() => {
        setOpen(false);
        if (!saved) { setStep(0); setSlot(null); setError(""); }
        if (location.hash === "#contact") history.replaceState(history.state, "", location.pathname + location.search);
      }}>
      <form onSubmit={advance} noValidate>
        <header>
          <div><small>{name}</small><h2 id="request-title">Demander une intervention</h2></div>
          <button type="button" aria-label="Fermer" disabled={busy} onClick={() => dialog.current?.close()}><X size={20}/></button>
        </header>
        <ol className={s.steps} aria-label="Progression">
          {steps.map((title, index) => <li key={title} aria-current={index === step ? "step" : undefined} data-done={index < step}>
            <b>{index < step ? <Check size={16}/> : index + 1}</b>{title}
          </li>)}
        </ol>
        <div ref={content} className={s.content} tabIndex={-1} role="group" aria-label={steps[step]}>
          <fieldset hidden={step !== 0} disabled={busy || !!saved}>
            <legend>Choisissez votre créneau</legend>
            <p>Les dates marquées sont disponibles. Horaires de Tunis.</p>
            {open && !saved && <SlotPicker professionalId={professionalId} value={slot?.id ?? null}
              onChange={next => {
                setSlot(next);
                if (!next && slot && step !== 0 && !busy) {
                  setStep(0);
                  setError("Ce créneau n’est plus disponible. Choisissez-en un autre.");
                } else setError("");
              }}/>}
          </fieldset>
          <fieldset hidden={step !== 1 && !saved} disabled={busy}>
            <legend>{saved ? "Envoi des photos" : "Décrivez votre besoin"}</legend>
            {!saved && <label className={s.field}>Votre problème en quelques mots
              <textarea name="message" rows={5} value={message} required minLength={10} maxLength={3000}
                placeholder="Ex. Le robinet de la cuisine fuit depuis ce matin."
                onChange={e => { setMessage(e.target.value); setError(""); }}/>
              <small>10 caractères minimum · {message.length} / 3 000</small>
            </label>}
            <label className={s.photos}>
              <ImagePlus size={25}/>Photos du problème (facultatif)
              <small>JPG, PNG ou WebP · 5 photos maximum de 8 Mo chacune</small>
              <input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple onChange={e => {
                const files = Array.from(e.target.files || []);
                const invalid = files.length > 5 || files.some(file => file.size > 8 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type));
                if (invalid) e.target.value = "";
                setPhotoCount(invalid ? 0 : files.length);
                setError(invalid ? "Choisissez jusqu’à 5 photos JPG, PNG ou WebP de 8 Mo maximum chacune." : "");
              }}/>
            </label>
          </fieldset>
          <fieldset hidden={step !== 2 || !!saved} disabled={busy || !!saved}>
            <legend>Localisation et confirmation</legend>
            <div className={s.last}>
              <div>
                <label className={s.field}>Adresse de l’intervention
                  <input name="address" required minLength={5} maxLength={500} placeholder="Rue, quartier et ville"
                    value={locationText} onChange={e => { setLocationText(e.target.value); setError(""); }}/>
                </label>
                <GeographicFields value={geographic} disabled={busy || !!saved || !open} onChange={next => { setGeographic(next); setError(""); }}/>
              </div>
              <div className={s.recap}>
                <h3>Votre demande</h3>
                <strong>{name}</strong>
                {slot && <p><CalendarDays size={16}/>{dateTime.format(new Date(slot.startsAt))} – {time.format(new Date(slot.endsAt))}</p>}
                {locationText.trim() && <p><MapPin size={16}/>{locationText}</p>}
                <p className={s.problem}>{message}</p>
                {photoCount > 0 && <p><ImagePlus size={16}/>{photoCount} photo{photoCount > 1 && "s"}</p>}
                <small>Le rendez-vous sera confirmé après accord sur le créneau et le devis.</small>
              </div>
            </div>
          </fieldset>
          {error && <p className={s.error} role="alert" ref={alert}>{error}</p>}
        </div>
        <footer>
          {saved ? <a href={`/dashboard/messagerie?demande=${saved.conversationId}`}>Ouvrir la conversation</a>
            : step > 0 && <button type="button" disabled={busy} onClick={() => { setStep(step - 1); setError(""); }}><ArrowLeft size={16}/>Précédent</button>}
          <button type="submit" disabled={busy}>
            {busy ? "Envoi…" : saved ? "Réessayer l’envoi des photos" : step === 2 ? "Envoyer la demande" : "Suivant"}
            {step === 2 ? <Send size={16}/> : <ArrowRight size={16}/>}
          </button>
        </footer>
      </form>
    </dialog>
  </>;
}
