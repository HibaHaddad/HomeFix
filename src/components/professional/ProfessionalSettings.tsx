"use client";

import Image from "next/image";
import { useState } from "react";
import { CheckCircle2, KeyRound, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import ClientAccountSecurity from "@/components/client/ClientAccountSecurity";
import profile from "@/components/client/ClientProfile.module.css";
import styles from "./ProfessionalSettings.module.css";

type Props = { name: string; email: string; hasPhoto: boolean };

export default function ProfessionalSettings({ name, email, hasPhoto }: Props) {
  const [photo, setPhoto] = useState(hasPhoto);
  const [dialog, setDialog] = useState<"closed" | "open" | "saved">("closed");
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();

  return <div className={profile.profile + " " + styles.account}>
    <div className={styles.grid}>
      <section className={styles.identity} aria-label="Identité du compte">
        <ShieldCheck size={140} strokeWidth={1} aria-hidden="true"/>
        <div className={styles.avatar} aria-hidden="true">
          {photo ? <Image unoptimized src="/api/professionnel/photo" alt="" width={72} height={72}
            onError={() => setPhoto(false)}/> : initials}
        </div>
        <div>
          <h2>{name}</h2>
          <p>Compte professionnel</p>
        </div>
      </section>
      <section className={styles.security}>
        <h2><ShieldCheck aria-hidden="true"/>Connexion et sécurité</h2>
        <div className={styles.row}>
          <Mail aria-hidden="true"/>
          <div><strong>Adresse e-mail</strong><p>{email}</p></div>
        </div>
        <div className={styles.row}>
          <LockKeyhole aria-hidden="true"/>
          <div><strong>Mot de passe</strong><p aria-hidden="true">••••••••••••</p></div>
          <button type="button" className={styles.edit} aria-haspopup="dialog" onClick={() => setDialog("open")}>
            <KeyRound size={16} aria-hidden="true"/>Modifier mon mot de passe
          </button>
        </div>
        {dialog === "saved" && <p role="status"><CheckCircle2 size={17}/>Votre mot de passe a été modifié.</p>}
      </section>
    </div>
    {dialog === "open" && <ClientAccountSecurity professional onClose={changed => setDialog(changed ? "saved" : "closed")}/>}
  </div>;
}
