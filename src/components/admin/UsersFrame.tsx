import type { ReactNode } from "react";
import { BriefcaseBusiness, CircleAlert, FileCheck2, RotateCcw, ShieldCheck, UserRoundPlus, UsersRound } from "lucide-react";
import s from "./AdminUsersList.module.css";

export default function UsersFrame({ children, professionals = false }: { children: ReactNode; professionals?: boolean }) {
  const MainIcon = professionals ? ShieldCheck : UsersRound;
  const LeftIcon = professionals ? BriefcaseBusiness : UserRoundPlus;
  const RightIcon = professionals ? FileCheck2 : ShieldCheck;
  return <div className={`admin-content ${s.directory}`}>
    <div className={s.hero}>
      <div>
        <span>Gestion de la plateforme</span>
        <h1>{professionals ? "Validation des professionnels" : "Gestion des utilisateurs"}</h1>
        <p>{professionals ? "Examinez les inscriptions, vérifiez les dossiers et suivez les décisions de validation."
          : "Consultez les comptes et leurs informations de profil."}</p>
      </div>
      <div className={s.art} aria-hidden="true">
        <MainIcon size={54} strokeWidth={1.35} />
        <i><LeftIcon size={18} /></i>
        <i><RightIcon size={24} /></i>
      </div>
    </div>
    {children}
  </div>;
}

export function UsersError({ retryHref, professionals = false }: { retryHref: string; professionals?: boolean }) {
  return <UsersFrame professionals={professionals}>
    <div className={`${s.panel} ${s.empty}`} role="alert">
      <CircleAlert size={32} />
      <h2>Impossible de charger les {professionals ? "dossiers professionnels" : "utilisateurs"}</h2>
      <p>La liste est temporairement indisponible. Réessayez dans quelques instants.</p>
      <a href={retryHref} className={s.action}><RotateCcw size={15} />Réessayer</a>
    </div>
  </UsersFrame>;
}
