"use client";

import { CircleAlert, RotateCcw } from "lucide-react";
import s from "@/components/admin/AdminUsersList.module.css";

export default function AdminReviewsError({ retry }: { retry: () => void }) {
  return <div className={`admin-content ${s.directory}`}>
    <div className={s.hero}><div><span>Confiance et qualité</span><h1>Avis et modération</h1></div></div>
    <section className={`${s.panel} ${s.empty}`} role="alert">
      <CircleAlert size={32} /><h2>Impossible de charger les avis</h2>
      <p>Réessayez dans quelques instants pour retrouver les avis de la communauté.</p>
      <button className={s.action} onClick={() => retry()}><RotateCcw size={15} />Réessayer</button>
    </section>
  </div>;
}
