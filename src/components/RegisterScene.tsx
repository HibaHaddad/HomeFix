import Image from "next/image";
import { CalendarCheck, CalendarDays, CreditCard, Eye, ShieldCheck, TrendingUp } from "lucide-react";
import styles from "@/app/register/RegisterPage.module.css";

type Profile = "CLIENT" | "PROFESSIONAL";

const scenes = {
  welcome: { image: "/accueil/villa-mediter-bleue.webp", title: "La maison,", accent: "ensemble.", benefits: [] },
  CLIENT: {
    image: "/accueil/salon.jpg", title: "Une maison", accent: "bien entourée.",
    benefits: [
      { icon: ShieldCheck, label: "Professionnels vérifiés" },
      { icon: CreditCard, label: "Paiement sécurisé" },
      { icon: CalendarCheck, label: "Suivi des interventions" },
    ],
  },
  PROFESSIONAL: {
    image: "/accueil/professionnel-navy.webp", title: "Votre savoir‑faire", accent: "mérite d’être reconnu.",
    benefits: [
      { icon: Eye, label: "Visibilité auprès des clients" },
      { icon: CalendarDays, label: "Gestion des interventions" },
      { icon: TrendingUp, label: "Développement de votre activité" },
    ],
  },
};

export default function RegisterScene({ role }: { role: Profile | null }) {
  const current = role ?? "welcome";
  const { title, accent, benefits } = scenes[current];

  return (
    <aside className={styles.scene} data-profile={current} aria-label="Votre espace HomeFix">
      <div className={styles.photo}>
        {Object.entries(scenes).map(([key, scene]) => (
          <Image key={key} className={styles.layer} data-scene={key} data-active={key === current}
            src={scene.image} alt="" fill sizes="(max-width: 780px) 1px, (max-width: 1440px) 37vw, 515px" />
        ))}
        <div className={styles.sceneCopy} key={current}>
          <p className={styles.sceneTitle}>{title} <em>{accent}</em></p>
          {benefits.length > 0 && <ul className={styles.benefits}>
            {benefits.map(({ icon: Icon, label }) => <li key={label}><Icon size={17} strokeWidth={1.65} aria-hidden="true" />{label}</li>)}
          </ul>}
        </div>
      </div>
    </aside>
  );
}
