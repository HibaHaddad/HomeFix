"use client";

import { CircleAlert, RotateCcw } from "lucide-react";
import s from "@/components/admin/AdminUsersList.module.css";
import "./contracts.css";

export default function ContractsError({ retry }: { retry: () => void }) {
  return <div className={`admin-content ${s.directory} contracts`}>
    <div className={s.hero}><div><span>Gestion contractuelle</span><h1>Gestion des contrats</h1></div></div>
    <section className={`${s.panel} ${s.empty}`} role="alert">
      <CircleAlert size={32} /><h2>Impossible de charger les contrats</h2>
      <p>Les versions et les signatures ne sont pas disponibles pour le moment.</p>
      <button className={s.action} onClick={() => retry()}><RotateCcw size={15} />Réessayer</button>
    </section>
  </div>;
}
