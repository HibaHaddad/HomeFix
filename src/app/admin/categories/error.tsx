"use client";

import { CircleAlert, RotateCcw } from "lucide-react";
import s from "@/components/admin/AdminUsersList.module.css";
import "./categories.css";

export default function AdminCategoriesError({ retry }: { retry: () => void }) {
  return <div className={`admin-content ${s.directory} catalog`}>
    <div className={`${s.hero} catalog-hero`}>
      <div><span>Catalogue de services</span><h1>Catégories et spécialités</h1></div>
    </div>
    <section className={`${s.panel} ${s.empty}`} role="alert">
      <CircleAlert size={32} />
      <h2>Impossible de charger les catégories</h2>
      <p>Réessayez dans quelques instants.</p>
      <button className={s.action} onClick={() => retry()}><RotateCcw size={15} />Réessayer</button>
    </section>
  </div>;
}
