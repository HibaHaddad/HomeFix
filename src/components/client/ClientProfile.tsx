import { useState } from "react";
import { Bell, Building2, Camera, CircleUserRound, ContactRound, LockKeyhole, Mail, MapPin, Phone, ShieldCheck, UserRound } from "lucide-react";
import type { WorkspaceData } from "@/app/lib/client-workspace";
import ClientAccountSecurity from "./ClientAccountSecurity";
import ClientProfilePhoto from "./ClientProfilePhoto";
import WorkspaceForm from "./WorkspaceForm";
import styles from "./ClientProfile.module.css";

type ProfileProps = {
  profile: WorkspaceData["profile"];
  info: { title: string; description: string; eyebrow: string };
};

export default function ClientProfile({ profile, info }: ProfileProps) {
  const [enabled, setEnabled] = useState(profile.notificationEnabled);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);

  return <div className={styles.profile}>
    <header className={styles.hero}>
      <div><span>{info.eyebrow}</span><h1>{info.title}</h1><p>{info.description}</p></div>
      <CircleUserRound size={55} strokeWidth={1.4} aria-hidden="true"/>
    </header>
    <section className={styles.identity} aria-label="Identité du client">
      <ClientProfilePhoto name={profile.name} hasPhoto={!!profile.profilePhotoMime}/>
      <div>
        <span>Compte client</span>
        <h2>{profile.name}</h2>
        <p><Mail size={15}/>{profile.email}</p>
      </div>
      <label htmlFor="client-profile-photo" className={styles.action}><Camera size={16}/>Modifier ma photo</label>
    </section>
    <WorkspaceForm action="profile.update" values={{ notificationEnabled: enabled }} className={styles.settings}
      label="Enregistrer mes informations" success="Vos informations et préférences ont été enregistrées.">
      <section className={styles.personal}>
        <h2><ContactRound/>Informations personnelles</h2>
        <label>Nom complet
          <span className={styles.field}><UserRound/><input name="name" required minLength={2} maxLength={120} autoComplete="name" defaultValue={profile.name}/></span>
        </label>
        <label>Téléphone
          <span className={styles.field}><Phone/><input name="phone" type="tel" maxLength={30} autoComplete="tel" defaultValue={profile.phone || ""}/></span>
        </label>
        <label>Adresse principale
          <span className={styles.field}><MapPin/><input name="address" maxLength={500} autoComplete="street-address" defaultValue={profile.address || ""}/></span>
        </label>
        <label>Ville
          <span className={styles.field}><Building2/><input name="city" maxLength={100} autoComplete="address-level2" defaultValue={profile.city || ""}/></span>
        </label>
      </section>
      <section className={styles.alerts}>
        <h2><Bell/>Préférences de notification</h2>
        <label>Recevoir les notifications HomeFix
          <input type="checkbox" role="switch" checked={enabled} onChange={event => setEnabled(event.target.checked)} aria-describedby="project-alerts"/>
        </label>
        <p id="project-alerts">Enregistrez pour appliquer ce choix. Une fois les alertes désactivées, vous ne recevrez plus de nouvelles notifications. Vos messages et votre historique resteront accessibles.</p>
      </section>
      <section className={styles.security}>
        <h2><ShieldCheck/>Sécurité du compte</h2>
        <button type="button" className={styles.action} aria-haspopup="dialog"
          onClick={() => { setPasswordChanged(false); setPasswordOpen(true); }}>
          <LockKeyhole size={16}/>Modifier mon mot de passe
        </button>
        {passwordChanged && <p role="status">Mot de passe modifié.</p>}
      </section>
    </WorkspaceForm>
    {passwordOpen && <ClientAccountSecurity onClose={changed => {
      setPasswordOpen(false);
      setPasswordChanged(changed);
    }}/>}
  </div>;
}
