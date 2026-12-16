"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Banknote, BriefcaseBusiness, Check, Eye, LoaderCircle, MapPinned, Save, UserRound } from "lucide-react";
import ServiceAreaMap from "./ServiceAreaMap";
import styles from "./ProfessionalProfile.module.css";
import ServiceCategorySelect from "@/components/ServiceCategorySelect";
import GeographicFields, { type GeographicFormValue } from "@/components/GeographicFields";
import { validateProfessionalServiceArea } from "@/lib/geographic-validation";

export type EditableProfessionalProfile = {
  name: string;
  email: string;
  phone: string | null;
  businessName: string | null;
  specialty: string | null;
  experience: string | null;
  serviceCity: string | null;
  coveredAreas: string | null;
  priceRange: string | null;
  description: string | null;
  isPublic?: boolean;
  experienceYears?: number | null;
  priceMin?: number | null;
  priceMax?: number | null;
  availability?: string | null;
  serviceLatitude?: number | null;
  serviceLongitude?: number | null;
  serviceRadiusKm?: number | null;
};

type FormValues = Omit<EditableProfessionalProfile, "phone" | "businessName" | "specialty" | "experience" | "serviceCity" | "coveredAreas" | "priceRange" | "description"> & {
  phone: string; businessName: string; specialty: string; experience: string;
  serviceCity: string; coveredAreas: string; priceRange: string; description: string;
};

function initialValues(profile: EditableProfessionalProfile): FormValues {
  return { name: profile.name, email: profile.email, phone: profile.phone || "", businessName: profile.businessName || "", specialty: profile.specialty || "", experience: profile.experience || "", serviceCity: profile.serviceCity || "", coveredAreas: profile.coveredAreas || "", priceRange: profile.priceRange || "", description: profile.description || "" };
}

export default function ProfessionalProfileEditor({ profile }: { profile: EditableProfessionalProfile }) {
  const router = useRouter();
  const [values, setValues] = useState<FormValues>(() => initialValues(profile));
  const [currentPassword, setCurrentPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [directory, setDirectory] = useState({
    isPublic: profile.isPublic ?? true,
    experienceYears: profile.experienceYears?.toString() ?? "",
    priceMin: profile.priceMin?.toString() ?? "",
    priceMax: profile.priceMax?.toString() ?? "",
    availability: profile.availability ?? "",
  });
  const [geographic, setGeographic] = useState<GeographicFormValue>({
    latitude: profile.serviceLatitude?.toString() ?? "",
    longitude: profile.serviceLongitude?.toString() ?? "",
    radius: profile.serviceRadiusKm?.toString() ?? "",
  });

  const [geographicChanged, setGeographicChanged] = useState(false);

  const emailChanged = values.email.trim().toLowerCase() !== profile.email.toLowerCase();

  function update(field: keyof FormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setError(""); setSuccess("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    setError("");
    setSuccess("");

    const hasCoordinates = Boolean(geographic.latitude && geographic.longitude);
    const clearedLocation = !geographic.latitude && !geographic.longitude && !geographic.radius;

    let serviceArea: ReturnType<typeof validateProfessionalServiceArea>;

    try {
      serviceArea = geographicChanged && (hasCoordinates || clearedLocation)
        ? validateProfessionalServiceArea(
            geographic.latitude === "" ? null : Number(geographic.latitude),
            geographic.longitude === "" ? null : Number(geographic.longitude),
            geographic.radius === "" ? null : Number(geographic.radius)
          )
        : undefined;
    } catch (error) {
      setError(error instanceof Error ? error.message : "Zone d’intervention invalide.");
      return;
    }

    setBusy(true);

    try {
      const response = await fetch("/api/professionnel/profil", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, ...directory, ...serviceArea, experienceYears: directory.experienceYears === "" ? null : Number(directory.experienceYears), priceMin: directory.priceMin === "" ? null : Number(directory.priceMin), priceMax: directory.priceMax === "" ? null : Number(directory.priceMax), availability: directory.availability || null, currentPassword: emailChanged ? currentPassword : undefined }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setError(result.error || "Le profil n’a pas pu être enregistré."); return; }
      setGeographicChanged(false);
      setCurrentPassword(""); setSuccess(result.message || "Votre profil a été mis à jour.");
      router.refresh();
    } catch { setError("Impossible de joindre le serveur. Réessayez."); }
    finally { setBusy(false); }
  }

  return <form className={styles.editor} onSubmit={save} onChange={() => { setSuccess(""); setError(""); }}>
    <div className={styles.grid}>
      <section className={styles.card}>
        <h2><UserRound/>Informations personnelles</h2>
        <label><span>Nom complet</span><input required minLength={2} maxLength={120} autoComplete="name" value={values.name} onChange={(event) => update("name", event.target.value)} /></label>
        <label><span>Adresse e-mail</span><input required type="email" maxLength={254} autoComplete="email" value={values.email} onChange={(event) => update("email", event.target.value)} /></label>
        {emailChanged && <label className={styles.wide}><span>Mot de passe actuel <i>*</i></span><input required type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => { setCurrentPassword(event.target.value); setError(""); }} /><small>Confirmez votre identité pour modifier l’adresse e-mail de connexion.</small></label>}
        <label><span>Téléphone</span><input type="tel" autoComplete="tel" placeholder="+216 12345678" value={values.phone} onChange={(event) => update("phone", event.target.value)} /></label>
        <small>Vos coordonnées sont visibles par les clients HomeFix.</small>
      </section>
      <section className={styles.card}>
        <h2><BriefcaseBusiness/>Activité professionnelle</h2>
        <div className={styles.pair}>
          <label><span>Nom professionnel</span><input required minLength={2} maxLength={120} autoComplete="organization" value={values.businessName} onChange={(event) => update("businessName", event.target.value)} /></label>
          <label><span>Spécialité</span><ServiceCategorySelect value={values.specialty} onChange={value => update("specialty", value)}/></label>
          <label><span>Expérience</span><input required maxLength={120} value={values.experience} onChange={(event) => update("experience", event.target.value)} /></label>
          <label><span>Années d’expérience exactes</span><input type="number" min="0" max="80" placeholder="Non renseignées" value={directory.experienceYears} onChange={(e) => setDirectory({ ...directory, experienceYears: e.target.value })}/></label>
        </div>
        <label className={styles.wide}><span>Présentation de votre activité</span><textarea maxLength={2000} rows={3} value={values.description} onChange={(event) => update("description", event.target.value)} /></label>
      </section>
      <section className={styles.card}>
        <h2><Banknote/>Tarification</h2>
        <label><span>Fourchette de prix</span><input maxLength={160} placeholder="Ex. à partir de 40 DT" value={values.priceRange} onChange={(event) => update("priceRange", event.target.value)} /></label>
        <div className={styles.pair}>
          <label><span>Tarif minimum indicatif</span><span className={styles.amount}><input type="number" min="0" max="100000" required={directory.priceMax !== ""} placeholder="Sur devis" value={directory.priceMin} onChange={(e) => setDirectory({ ...directory, priceMin: e.target.value })}/><b>TND</b></span></label>
          <label><span>Tarif maximum indicatif</span><span className={styles.amount}><input type="number" min={directory.priceMin || "0"} max="100000" placeholder="Non renseigné" value={directory.priceMax} onChange={(e) => setDirectory({ ...directory, priceMax: e.target.value })}/><b>TND</b></span></label>
        </div>
        <small>Les montants indicatifs sont exprimés en dinars tunisiens.</small>
      </section>
      <section className={styles.card}>
        <h2><Eye/>Visibilité et disponibilité</h2>
        <label><span>Disponibilité annoncée</span><select value={directory.availability} onChange={(e) => setDirectory({ ...directory, availability: e.target.value })}><option value="">À confirmer</option><option value="AVAILABLE">Disponible</option><option value="THIS_WEEK">Cette semaine</option><option value="BUSY">Indisponible actuellement</option></select></label>
        <label className={styles.wide}><span>Visibilité dans la recherche client</span><select value={directory.isPublic ? "public" : "private"} onChange={(e) => setDirectory({ ...directory, isPublic: e.target.value === "public" })}><option value="public">Afficher mon profil approuvé</option><option value="private">Masquer mon profil</option></select><small>Votre profil apparaît dans la recherche si vous le rendez public, que HomeFix l’a approuvé, que votre compte est actif et que vous avez accepté les conditions.</small></label>
      </section>
      <section className={`${styles.card} ${styles.wide}`}>
        <h2><MapPinned/>Zone géographique d’intervention</h2>
        <div className={styles.area}>
          <div className={styles.settings}>
            <label className={styles.wide}><span>Zones d’intervention</span><textarea required minLength={2} maxLength={1000} rows={2} value={values.coveredAreas} onChange={(event) => update("coveredAreas", event.target.value)} /></label>
            <GeographicFields
              professional
              showManualCoordinates={false}
              governorate={{ value: values.serviceCity, onChange: (value) => update("serviceCity", value) }}
              value={geographic}
              disabled={busy}
              onChange={(next) => {
                setGeographic(next);
                setGeographicChanged(true);
                setError("");
                setSuccess("");
              }}
            />
          </div>
          <ServiceAreaMap value={geographic}/>
        </div>
      </section>
    </div>
    <div className={styles.saveBar}>
      {error && <p role="alert">{error}</p>}
      {success && <p role="status"><Check size={17}/>{success}</p>}
      <button type="submit" disabled={busy}>{busy ? <LoaderCircle className="cx-spin" size={17}/> : <Save size={17}/>}{busy ? "Enregistrement…" : "Enregistrer les modifications"}</button>
    </div>
  </form>;
}
