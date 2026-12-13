"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowUpRight, Building2, Check, CircleAlert, Eye, EyeOff, FileText, House, LoaderCircle, LockKeyhole, Mail, MapPin, Phone, ShieldCheck, UserRound, Wrench } from "lucide-react";
import { reverseGeocodeGovernorate } from "@/lib/reverse-geocode";
import { TAB_SESSION_HEADER, TAB_SESSION_STORAGE_KEY } from "@/lib/tab-session";
import type { PublicServiceCategory } from "@/lib/service-categories";
import homeStyles from "@/app/HomePage.module.css";
import loginStyles from "@/app/login/LoginPage.module.css";
import signup from "@/app/register/RegisterPage.module.css";
import RegisterScene from "./RegisterScene";

type RegistrationRole = "CLIENT" | "PROFESSIONAL";

const clientSteps = ["Profil", "Coordonnées", "Informations complémentaires", "Sécurité", "Récapitulatif"];
const professionalSteps = ["Profil", "Coordonnées", "Votre activité", "Intervention", "Sécurité", "Récapitulatif"];
const mobileStepLabels: Record<string, string> = {
  Coordonnées: "Contact", "Informations complémentaires": "Infos", Intervention: "Zone", Récapitulatif: "Récap.",
};

export default function AuthForm({ mode, categories = [], children }: { mode: "login" | "register"; categories?: PublicServiceCategory[]; children?: ReactNode }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [registerRole, setRegisterRole] = useState<RegistrationRole | null>(null);
  const [specialtyChoice, setSpecialtyChoice] = useState("");
  const [certificationName, setCertificationName] = useState("");
  const [serviceCityChoice, setServiceCityChoice] = useState("");
  const [locationMessage, setLocationMessage] = useState("");
  const [locating, setLocating] = useState(false);
  const [registrationPending, setRegistrationPending] = useState(false);
  const [summary, setSummary] = useState<[string, string][]>([]);
  const [step, setStep] = useState(1);
  const [stepDirection, setStepDirection] = useState<"forward" | "backward">("forward");
  const steps = registerRole === "PROFESSIONAL" ? professionalSteps : clientSteps;
  const previousStep = useRef(step);

  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    formRef.current?.querySelector<HTMLElement>(`fieldset[data-step="${step}"] legend > span`)?.focus();
  }, [step]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const formData = new FormData(e.currentTarget);
    const data = Object.fromEntries(formData);
    if (mode === "register" && typeof data.phone === "string") {
      data.phone = `+216${data.phone.replace(/\D/g, "")}`;
      formData.set("phone", data.phone);
    }
    if (mode === "register") {
      const serviceCity = formData.get("serviceCity");
      if (typeof serviceCity === "string" && serviceCity) {
        data.coveredAreas = serviceCity;
        formData.set("coveredAreas", serviceCity);
      }
      if (typeof data.specialtyChoice === "string") {
        data.specialty = data.specialtyChoice;
        formData.set("specialty", String(data.specialty));
        delete data.specialtyChoice;
        formData.delete("specialtyChoice");
      }
    }

    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        ...(mode === "login"
          ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: formData.get("email"),
              password: formData.get("password"),
              rememberMe: formData.has("rememberMe"),
            }),
          }
          : { body: formData }),
      });

      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setError(json.error ?? "Une erreur est survenue");
        return;
      }

      let destination = "/dashboard";
      if (mode === "register") {
        const result = await res.json();
        if (result.status === "PENDING_VERIFICATION") {
          setRegistrationPending(true);
          return;
        }
      } else {
        const result = await res.json();
        if (result.tabSessionId) {
          try {
            sessionStorage.setItem(TAB_SESSION_STORAGE_KEY, result.tabSessionId);
          } catch (error) {
            await fetch("/api/auth/logout", { method: "POST", headers: { [TAB_SESSION_HEADER]: result.tabSessionId } });
            throw error;
          }
        }
        if (result.role === "PROFESSIONAL") destination = "/professionnel/tableau-de-bord";
        if (result.role === "ADMIN") destination = "/admin/professionnels";
      }

      router.push(destination);
      router.refresh();
    } catch {
      setError(mode === "login"
        ? "Impossible de vous connecter pour le moment. Réessayez."
        : "Impossible de créer votre compte pour le moment. Réessayez.");
    } finally {
      setLoading(false);
    }
  }

  if (mode === "login") {
    return (
      <form onSubmit={onSubmit} className={loginStyles.form} aria-labelledby="auth-title">
        <div className={loginStyles.field}>
          <label htmlFor="login-email">Adresse e-mail</label>
          <div className={loginStyles.control}>
            <Mail size={18} strokeWidth={1.65} aria-hidden="true" />
            <input id="login-email" name="email" type="email" placeholder="vous@exemple.tn" autoComplete="email" required />
          </div>
        </div>
        <div className={loginStyles.field}>
          <label htmlFor="login-password">Mot de passe</label>
          <div className={loginStyles.control}>
            <LockKeyhole size={18} strokeWidth={1.65} aria-hidden="true" />
            <input id="login-password" name="password" type={showPassword ? "text" : "password"} placeholder="Votre mot de passe" autoComplete="current-password" required />
            <button type="button" className={loginStyles.passwordToggle} onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"} aria-pressed={showPassword}>
              {showPassword ? <EyeOff size={19} strokeWidth={1.65} aria-hidden="true" /> : <Eye size={19} strokeWidth={1.65} aria-hidden="true" />}
            </button>
          </div>
        </div>
        <div className={loginStyles.options}>
          <label className={loginStyles.remember}><input type="checkbox" name="rememberMe" />Se souvenir de moi</label>
          <a href="mailto:support@homefix.tn?subject=Mot%20de%20passe%20oubli%C3%A9">Mot de passe oublié&nbsp;?</a>
        </div>
        {error && <p className={loginStyles.error} role="alert"><CircleAlert size={18} aria-hidden="true" />{error}</p>}
        <button disabled={loading} className={`${homeStyles.primary} ${loginStyles.submit}`} type="submit">
          {loading ? <><LoaderCircle className={loginStyles.spinner} size={18} aria-hidden="true" /> Connexion en cours…</> : <>Se connecter <ArrowUpRight size={18} aria-hidden="true" /></>}
        </button>
        <span className="sr-only" role="status">{loading ? "Connexion en cours…" : ""}</span>
        <p className={loginStyles.security}><ShieldCheck size={16} strokeWidth={1.7} aria-hidden="true" />Vos informations restent protégées.</p>
      </form>
    );
  }

  function validateCurrentStep() {
    setError("");
    if (step === 1) {
      if (!registerRole) {
        setError("Choisissez le profil qui vous correspond pour continuer.");
        return false;
      }
      return true;
    }

    const activeFieldset = formRef.current?.querySelector<HTMLFieldSetElement>(`fieldset[data-step="${step}"]`);
    if (!activeFieldset) return false;
    const controls = Array.from(activeFieldset.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea"));
    if (step === 4) {
      const password = formRef.current?.elements.namedItem("password") as HTMLInputElement | null;
      const confirmation = formRef.current?.elements.namedItem("passwordConfirmation") as HTMLInputElement | null;
      confirmation?.setCustomValidity(password?.value === confirmation?.value ? "" : "Les mots de passe ne correspondent pas.");
    }
    const firstInvalid = controls.find((control) => !control.checkValidity());
    if (firstInvalid) {
      firstInvalid.reportValidity();
      firstInvalid.focus();
      return false;
    }
    return true;
  }

  function goNext() {
    if (!validateCurrentStep()) return;
    if (step === steps.length - 1) setSummary(getSummary());
    setStepDirection("forward");
    setStep((current) => Math.min(current + 1, steps.length));
    setError("");
  }

  function suggestCityFromLocation() {
    setLocationMessage("");
    if (!navigator.geolocation) {
      setLocationMessage("La géolocalisation n’est pas disponible sur cet appareil. Choisissez votre ville dans la liste.");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const governorate = await reverseGeocodeGovernorate(coords.latitude, coords.longitude);
          setServiceCityChoice(governorate);
          setLocationMessage(`Gouvernorat détecté : ${governorate}. Vérifiez-le avant de continuer.`);
        } catch (error) {
          setLocationMessage(error instanceof Error && error.name !== "TimeoutError"
            && error.name !== "TypeError" ? error.message
            : "Le service de localisation est inaccessible. Réessayez ou choisissez votre gouvernorat dans la liste.");
        } finally {
          setLocating(false);
        }
      },
      (error) => {
        setLocating(false);
        setLocationMessage(error.code === error.PERMISSION_DENIED
          ? "Accès à la position refusé. Autorisez la localisation dans votre navigateur ou choisissez votre gouvernorat dans la liste."
          : error.code === error.TIMEOUT
            ? "La recherche de votre position a pris trop de temps. Réessayez ou choisissez votre gouvernorat dans la liste."
            : "Position non accessible. Choisissez votre gouvernorat dans la liste.");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  function getSummary() {
    const formData = formRef.current ? new FormData(formRef.current) : null;
    if (!formData) return [];
    const values: [string, string][] = [
      ["Profil", registerRole === "CLIENT" ? "Client" : "Professionnel"],
      ["Nom", `${formData.get("firstName") ?? ""} ${formData.get("lastName") ?? ""}`.trim()],
      ["E-mail", String(formData.get("email") ?? "")],
      ["Téléphone", `+216 ${formData.get("phone") ?? ""}`],
      ["Conditions", formData.get("termsAccepted") === "true" ? "Acceptées" : "À accepter"],
    ];
    if (registerRole === "CLIENT") {
      const address = String(formData.get("address") ?? "").trim();
      const city = String(formData.get("city") ?? "").trim();
      if (address) values.push(["Adresse", address]);
      if (city) values.push(["Gouvernorat", city]);
    } else {
      values.push(["Activité", String(formData.get("businessName") ?? "")]);
      const specialty = specialtyChoice;
      values.push(["Spécialité", specialty]);
      values.push(["Ville d’intervention", String(formData.get("serviceCity") ?? "")]);
      values.push(["Expérience", String(formData.get("experience") ?? "")]);
      const description = String(formData.get("description") ?? "").trim();
      if (description) values.push(["Description", description]);
      const priceRange = String(formData.get("priceRange") ?? "").trim();
      if (priceRange) values.push(["Tarifs indicatifs", priceRange]);
      if (certificationName) values.push(["Justificatif", certificationName]);
    }
    return values;
  }

  const wizard = (
    <form ref={formRef} onSubmit={onSubmit} className="register-form register-wizard" aria-labelledby="auth-title" noValidate>
      <input type="hidden" name="role" value={registerRole ?? ""} />

      <div className="register-progress">
        <div className="register-progress-top" aria-live="polite" aria-atomic="true"><span>Étape {step} / {steps.length}</span><strong>{steps[step - 1]}</strong></div>
        <ol className="register-progress-track" aria-label="Progression de l’inscription" style={{
          "--register-steps": steps.length, "--register-progress": (step - 1) / (steps.length - 1),
        } as CSSProperties}>
          {steps.map((label, index) => {
            const number = index + 1;
            return (
              <li key={label} aria-current={number === step ? "step" : undefined} className={number < step ? "is-done" : undefined}>
                <span className="register-progress-marker" aria-hidden="true">{number < step ? <Check size={15} /> : number}</span>
                <span className="register-progress-label">{label}</span>
                <span className="register-progress-label-short" aria-hidden="true">{mobileStepLabels[label] ?? label}</span>
                {number < step && <span className="sr-only"> terminée</span>}
              </li>
            );
          })}
        </ol>
      </div>

      <div className="register-step-viewport"><fieldset data-step="1" hidden={step !== 1} className={`register-step-panel step-${stepDirection}`}>
        <legend><span tabIndex={-1}>Quel profil vous correspond ?</span></legend>
        <p className="register-step-copy">Choisissez votre espace HomeFix pour personnaliser votre inscription.</p>
        <div className="register-role-options register-role-options-large">
          <button type="button" className="register-role-option" aria-pressed={registerRole === "CLIENT"} onClick={() => { setRegisterRole("CLIENT"); setError(""); }}><span className="register-role-icon" aria-hidden="true"><House size={22} /></span><span><strong>Je suis client</strong><small>Je cherche un professionnel de confiance</small></span><span className="register-role-radio" aria-hidden="true" /></button>
          <button type="button" className="register-role-option" aria-pressed={registerRole === "PROFESSIONAL"} onClick={() => { setRegisterRole("PROFESSIONAL"); setError(""); }}><span className="register-role-icon register-role-icon-pro" aria-hidden="true"><Wrench size={22} /></span><span><strong>Je suis professionnel</strong><small>Je souhaite proposer mes services</small></span><span className="register-role-radio" aria-hidden="true" /></button>
        </div>
        <div className="register-role-footnote"><span aria-hidden="true">✳</span> Vous pourrez compléter votre profil après l’inscription.</div>
      </fieldset>

      <fieldset data-step="2" hidden={step !== 2} className={`register-step-panel step-${stepDirection}`}>
        <legend><span tabIndex={-1}>Vos coordonnées</span></legend><p className="register-step-copy">Comment pouvons-nous vous joindre ?</p>
        <div className="register-fields-grid">
          <label className="register-field"><span><UserRound size={15} aria-hidden="true" />Prénom <i>*</i></span><input name="firstName" placeholder="Ex. Amira" autoComplete="given-name" minLength={2} required /></label>
          <label className="register-field"><span><UserRound size={15} aria-hidden="true" />Nom <i>*</i></span><input name="lastName" placeholder="Ex. Ben Ali" autoComplete="family-name" minLength={2} required /></label>
          <label className="register-field register-field-full"><span><Mail size={15} aria-hidden="true" />Adresse e-mail <i>*</i></span><input name="email" type="email" placeholder="vous@exemple.tn" autoComplete="email" required /></label>
          <label className="register-field register-field-full"><span><Phone size={15} aria-hidden="true" />Téléphone <i>*</i></span><span className="register-phone-wrap"><span>+216</span><input name="phone" type="tel" placeholder="12 345 678" autoComplete="tel-national" inputMode="numeric" pattern="[0-9 ]{8,10}" minLength={8} maxLength={10} required /></span></label>
        </div>
      </fieldset>

      <fieldset data-step="3" hidden={step !== 3} className={`register-step-panel step-${stepDirection}`}>
        {registerRole === "CLIENT" ? <><legend><span tabIndex={-1}>Un peu plus sur vous</span></legend><p className="register-step-copy">Ces informations aident à trouver des professionnels près de chez vous.</p><div className="register-fields-grid"><label className="register-field register-field-full"><span><MapPin size={15} aria-hidden="true" />Adresse</span><input name="address" placeholder="Rue, quartier…" autoComplete="street-address" /></label><label className="register-field register-field-full"><span>Gouvernorat</span><select name="city" defaultValue="" autoComplete="address-level1"><option value="">Choisir un gouvernorat</option><option>Ariana</option><option>Béja</option><option>Ben Arous</option><option>Bizerte</option><option>Gabès</option><option>Gafsa</option><option>Jendouba</option><option>Kairouan</option><option>Kasserine</option><option>Kébili</option><option>Le Kef</option><option>Mahdia</option><option>La Manouba</option><option>Médenine</option><option>Monastir</option><option>Nabeul</option><option>Sfax</option><option>Sidi Bouzid</option><option>Siliana</option><option>Sousse</option><option>Tataouine</option><option>Tozeur</option><option>Tunis</option><option>Zaghouan</option></select></label></div></> : <><legend><span tabIndex={-1}>Parlez-nous de votre activité</span></legend><p className="register-step-copy">Présentez votre savoir-faire et vos services.</p><div className="register-fields-grid">
          <label className="register-field register-field-full"><span><Building2 size={15} aria-hidden="true" />Nom commercial <i>*</i></span><input name="businessName" placeholder="Ex. Plomberie Ben Ali" autoComplete="organization" minLength={2} required /></label>
          <label className="register-field"><span>Spécialité <i>*</i></span><select name="specialtyChoice" value={specialtyChoice} onChange={(event) => setSpecialtyChoice(event.target.value)} required><option value="" disabled>{categories.length ? "Choisir" : "Aucune catégorie disponible"}</option>{categories.map(category => <option key={category.id} value={category.name}>{category.name}</option>)}</select></label>
          <label className="register-field"><span>Expérience <i>*</i></span><select name="experience" defaultValue="" required><option value="" disabled>Choisir</option><option>Débutant</option><option>1 à 3 ans</option><option>4 à 7 ans</option><option>8 à 15 ans</option><option>Plus de 15 ans</option></select></label>
          <label className="register-field register-field-full"><span>Description de votre activité</span><textarea name="description" placeholder="Présentez vos services et votre savoir-faire…" rows={3} /></label>
        </div></>}
      </fieldset>

      {registerRole === "PROFESSIONAL" && <fieldset data-step="4" hidden={step !== 4} className={`register-step-panel step-${stepDirection}`}>
        <legend><span tabIndex={-1}>Où intervenez-vous ?</span></legend><p className="register-step-copy">Choisissez votre ville d’intervention. Nous pouvons identifier votre gouvernorat à partir de votre position actuelle.</p>
        <button type="button" className="register-location-button" onClick={suggestCityFromLocation} disabled={locating}><MapPin size={16} aria-hidden="true" />{locating ? "Recherche de votre position…" : "Utiliser ma position"}</button>
        <p className="register-field-hint">En utilisant ce bouton, vous transmettez votre position à <a href="https://www.bigdatacloud.com/privacy" target="_blank" rel="noreferrer">BigDataCloud</a> pour identifier votre gouvernorat.</p>
        {locationMessage && <p className="register-location-message" role="status" aria-live="polite">{locationMessage}</p>}
        <div className="register-fields-grid"><label className="register-field register-field-full"><span>Ville d’intervention <i>*</i></span><select name="serviceCity" value={serviceCityChoice} onChange={(event) => setServiceCityChoice(event.target.value)} required><option value="" disabled>Choisir un gouvernorat</option><option>Ariana</option><option>Béja</option><option>Ben Arous</option><option>Bizerte</option><option>Gabès</option><option>Gafsa</option><option>Jendouba</option><option>Kairouan</option><option>Kasserine</option><option>Kébili</option><option>Le Kef</option><option>Mahdia</option><option>La Manouba</option><option>Médenine</option><option>Monastir</option><option>Nabeul</option><option>Sfax</option><option>Sidi Bouzid</option><option>Siliana</option><option>Sousse</option><option>Tataouine</option><option>Tozeur</option><option>Tunis</option><option>Zaghouan</option></select></label>
          <label className="register-field register-field-full"><span>Tarifs indicatifs</span><input name="priceRange" placeholder="Ex. À partir de 40 DT" /></label>
          <div className="register-field register-field-full"><span id="certification-label"><FileText size={15} aria-hidden="true" />Certification professionnelle</span><label className="register-file-picker"><input className="register-file-input" name="certification" type="file" accept="application/pdf,.pdf" aria-labelledby="certification-label" aria-describedby="certification-hint" onChange={(event) => setCertificationName(event.target.files?.[0]?.name ?? "")} /><span className="register-file-button">Choisir un fichier</span><span className="register-file-name">{certificationName || "Aucun fichier sélectionné"}</span></label><small className="register-field-hint" id="certification-hint">Format PDF · 5 Mo maximum.</small></div>
        </div><p className="register-review-note"><span aria-hidden="true">◷</span> Votre profil professionnel restera en attente de vérification.</p>
      </fieldset>}

      <fieldset data-step={registerRole === "PROFESSIONAL" ? 5 : 4} hidden={step !== (registerRole === "PROFESSIONAL" ? 5 : 4)} className={`register-step-panel step-${stepDirection}`}>
        <legend><span tabIndex={-1}>Sécurisez votre compte</span></legend><p className="register-step-copy">Choisissez un mot de passe personnel pour protéger votre espace.</p>
        <div className="register-fields-grid"><label className="register-field register-field-full"><span><LockKeyhole size={15} aria-hidden="true" />Mot de passe <i>*</i></span><span className="register-password-wrap"><input name="password" type={showPassword ? "text" : "password"} placeholder="8 caractères minimum" autoComplete="new-password" minLength={8} required /><button type="button" className="register-password-toggle" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Masquer les mots de passe" : "Afficher les mots de passe"} aria-pressed={showPassword}>{showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}</button></span></label><label className="register-field register-field-full"><span><LockKeyhole size={15} aria-hidden="true" />Confirmer le mot de passe <i>*</i></span><input name="passwordConfirmation" type={showPassword ? "text" : "password"} placeholder="Saisissez à nouveau votre mot de passe" autoComplete="new-password" minLength={8} required /></label></div>
        <label className="register-terms"><input type="checkbox" name="termsAccepted" value="true" required /><span className="register-terms-check" /><span>J’accepte les <a href="mailto:support@homefix.tn?subject=Conditions%20d’utilisation">conditions d’utilisation</a> et la politique de confidentialité. <i>*</i></span></label>
        <p className="register-security-note"><span aria-hidden="true">♢</span> Vos données sont protégées et utilisées pour votre compte HomeFix.</p>
      </fieldset>

      <fieldset data-step={steps.length} hidden={step !== steps.length} className={`register-step-panel register-summary-panel step-${stepDirection}`}>
        <legend><span tabIndex={-1}>Tout est prêt</span></legend><p className="register-step-copy">Vérifiez vos informations avant de créer votre compte.</p>
        <dl className="register-summary-list">{summary.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>)}</dl>
        <p className="register-summary-note"><span aria-hidden="true">✓</span> {registerRole === "PROFESSIONAL" ? "Votre profil sera soumis à vérification après l’inscription." : "Vous pourrez retrouver vos demandes depuis votre espace personnel."}</p>
      </fieldset></div>

      {error && <p className="register-error" role="alert"><CircleAlert size={17} aria-hidden="true" />{error}</p>}
      <div className="register-wizard-actions">
        {step > 1 ? <button type="button" className="register-back" onClick={() => { setError(""); setStepDirection("backward"); setStep((current) => current - 1); }}><ArrowLeft size={16} aria-hidden="true" /> Retour</button> : <span />}
        {step < steps.length ? (
          <button key="next" type="button" className={homeStyles.primary} onClick={goNext}>Suivant <ArrowRight size={17} aria-hidden="true" /></button>
        ) : (
          <button key="submit" type="submit" disabled={loading} className={homeStyles.primary}>
            {loading ? <><LoaderCircle size={17} className={signup.spinner} aria-hidden="true" /> Création de votre compte…</> : <>Créer mon compte <ArrowUpRight size={17} aria-hidden="true" /></>}
          </button>
        )}
      </div>
      <span className="sr-only" role="status">{loading ? "Création de votre compte…" : ""}</span>
      <p className="register-required-note"><i>*</i> Champs obligatoires</p>
    </form>
  );

  return (
    <>
      <section className={signup.journey} aria-labelledby="auth-title">
        {children}
        <div className={signup.card}>
          {registrationPending ? (
            <div className="register-pending" role="status" aria-live="polite">
              <span className="register-pending-icon" aria-hidden="true"><Check size={22} /></span>
              <h2>Demande bien reçue !</h2>
              <p>Votre profil professionnel est enregistré. Il restera en attente de vérification avant que vous puissiez accéder à votre espace.</p>
              <p className="register-pending-note">Vous pourrez vous connecter dès que votre profil sera validé.</p>
            </div>
          ) : wizard}
        </div>
      </section>
      <RegisterScene role={registerRole} />
    </>
  );
}
