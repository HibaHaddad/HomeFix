"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUp, Droplets, Flame, Hammer, House, LayoutGrid, LockKeyhole, PaintRoller, Plug, Shapes, Snowflake, Sparkles, Wrench, Zap } from "lucide-react";
import { normalizeCategoryName, type PublicServiceCategory } from "@/lib/service-categories";
import styles from "@/app/HomePage.module.css";

const icons = { wrench: Wrench, droplets: Droplets, zap: Zap, snowflake: Snowflake, flame: Flame, key: LockKeyhole, hammer: Hammer, paintbrush: PaintRoller, sparkles: Sparkles, plug: Plug, leaf: House, shapes: Shapes };
const descriptions = new Map([
  ["plomberie", "Fuites, installations et réparations."],
  ["electricite", "Pannes, prises et installations."],
  ["climatisation", "Pose, entretien et dépannage."],
  ["serrurerie", "Ouverture et remplacement de serrures."],
  ["peinture", "Murs, plafonds et finitions."],
  ["chauffage", "Entretien et dépannage du chauffage."],
  ["electromenager", "Diagnostic et réparation des appareils."],
  ["maconnerie", "Réparations et travaux de maçonnerie."],
  ["menuiserie", "Ajustements et réparations de menuiserie."],
  ["menage", "Entretien courant de la maison."],
  ["nettoyage", "Nettoyage des espaces de vie."],
  ["autre", "Décrivez un besoin spécifique."],
]);
const initialCount = 5;

export default function HomeServices({ categories, unavailable }: { categories?: PublicServiceCategory[]; unavailable: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const hasMore = (categories?.length ?? 0) > initialCount;

  function card(category: PublicServiceCategory, index: number) {
    const Icon = Object.hasOwn(icons, category.icon) ? icons[category.icon as keyof typeof icons] : Wrench;
    const description = category.description.trim() || descriptions.get(normalizeCategoryName(category.name));
    return (
      <li key={category.id} data-home-reveal={index % 5}>
        <Link href="/register" prefetch={false} className={styles.serviceCard}>
          <Icon className={styles.serviceIcon} size={31} strokeWidth={1.5} aria-hidden="true" />
          <h3>{category.name}</h3>
          {description && <p>{description}</p>}
          <span className={styles.serviceArrow}><ArrowRight size={14} aria-hidden="true" /></span>
        </Link>
      </li>
    );
  }

  return (
    <section className={`${styles.shell} ${styles.services}`} id="services" aria-labelledby="home-services-title">
      <div className={styles.sectionHeading} data-home-reveal>
        <div><p className={styles.kicker}>Nos services</p><h2 id="home-services-title">Un expert pour chaque besoin.</h2></div>
        {hasMore && (
          <button type="button" className={styles.textLink} aria-expanded={expanded} aria-controls="home-service-list" onClick={() => setExpanded(!expanded)}>
            {expanded ? "Afficher moins" : "Voir tous les services"} {expanded ? <ArrowUp size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
          </button>
        )}
      </div>
      {categories?.length ? (
        <ul id="home-service-list" className={styles.servicesGrid}>
          {categories.slice(0, initialCount).map(card)}
          {hasMore && <li data-home-reveal="4">
            <button type="button" className={styles.serviceCard} aria-expanded={expanded} aria-controls="home-service-list" onClick={() => setExpanded(!expanded)}>
              <LayoutGrid className={styles.serviceIcon} size={31} strokeWidth={1.5} aria-hidden="true" />
              <strong>{expanded ? "Afficher moins" : "Autres services"}</strong>
              <span className={styles.browseCopy}>{expanded ? "Revenir à la sélection" : "Explorer toutes les catégories"}</span>
              <span className={styles.serviceArrow}>{expanded ? <ArrowUp size={14} aria-hidden="true" /> : <ArrowDown size={14} aria-hidden="true" />}</span>
            </button>
          </li>}
          {expanded && categories.slice(initialCount).map(card)}
        </ul>
      ) : (
        <p role="status" className={styles.status}>
          {unavailable ? "Les catégories sont momentanément indisponibles." : categories ? "Aucune spécialité disponible pour le moment." : "Chargement des services…"}
        </p>
      )}
    </section>
  );
}
