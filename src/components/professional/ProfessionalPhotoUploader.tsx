"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Camera, MapPin, Trash2, Wrench } from "lucide-react";
import styles from "./ProfessionalProfile.module.css";

const PHOTO_URL = "/api/professionnel/photo";

export default function ProfessionalPhotoUploader({ name, hasPhoto, specialty, location, status }: { name: string; hasPhoto: boolean; specialty?: string | null; location?: string | null; status?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [photoAvailable, setPhotoAvailable] = useState(hasPhoto);
  const [photoVersion, setPhotoVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function choosePhoto(selected: File | undefined) {
    if (!selected) return;
    setError(""); setMessage("");
    if (!new Set(["image/jpeg", "image/png", "image/webp"]).has(selected.type)) {
      setError("Choisissez une image JPG, PNG ou WebP."); return;
    }
    if (selected.size > 5 * 1024 * 1024) {
      setError("La photo ne doit pas dépasser 5 Mo."); return;
    }
    setFile(selected); setPreview(URL.createObjectURL(selected));
  }

  async function savePhoto() {
    if (!file) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const formData = new FormData();
      formData.set("photo", file);
      const response = await fetch(PHOTO_URL, { method: "POST", body: formData });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setError(result.error || "La photo n’a pas pu être enregistrée."); return; }
      setPhotoAvailable(true); setPhotoVersion(Date.now()); setFile(null); setPreview("");
      setMessage(result.message || "Photo de profil mise à jour.");
      router.refresh();
    } catch { setError("Impossible de joindre le serveur. Réessayez."); }
    finally { setBusy(false); }
  }

  async function removePhoto() {
    if (!photoAvailable || !window.confirm("Supprimer votre photo de profil ?")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(PHOTO_URL, { method: "DELETE" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setError(result.error || "La photo n’a pas pu être supprimée."); return; }
      setPhotoAvailable(false); setPhotoVersion(Date.now()); setFile(null); setPreview("");
      setMessage(result.message || "Photo supprimée.");
      router.refresh();
    } catch { setError("Impossible de joindre le serveur. Réessayez."); }
    finally { setBusy(false); }
  }

  const imageSrc = preview || (photoAvailable ? `${PHOTO_URL}?v=${photoVersion}` : "");
  const choose = () => inputRef.current?.click();
  return <section className={styles.identity} aria-labelledby="pro-photo-title">
    <div className={styles.banner}>
      <input hidden ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
        choosePhoto(event.currentTarget.files?.[0]);
        event.currentTarget.value = "";
      }} aria-label="Choisir une photo de profil"/>
      <button className={styles.avatar} type="button" disabled={busy} onClick={choose} aria-label="Changer la photo de profil">
        {imageSrc ? <img src={imageSrc} alt={`Photo de profil de ${name}`} /> : name.slice(0, 1).toUpperCase()}
        <span><Camera size={17}/></span>
      </button>
      <div className={styles.info}>
        <small>Profil professionnel</small>
        <h1 id="pro-photo-title">{name}</h1>
        <div>
          {specialty && <span><Wrench size={15}/>{specialty}</span>}
          {location && <span><MapPin size={15}/>{location}</span>}
          {status === "APPROVED" && <span className={styles.verified}><BadgeCheck size={16}/>Profil approuvé</span>}
        </div>
      </div>
      <div className={styles.photoActions}>
        <button type="button" disabled={busy} onClick={choose}>{photoAvailable ? "Modifier la photo" : "Choisir une photo"}</button>
        {file && <button type="button" disabled={busy} onClick={savePhoto}>{busy ? "Enregistrement…" : "Enregistrer la photo"}</button>}
        {photoAvailable && !file && <button type="button" disabled={busy} onClick={removePhoto}><Trash2 size={15}/>Supprimer</button>}
        <small>JPG, PNG ou WebP · 5 Mo maximum</small>
      </div>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </div>
  </section>;
}
