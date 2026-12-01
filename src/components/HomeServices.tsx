"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpRight, Droplets, Flame, Hammer, KeyRound, Leaf, Paintbrush, Plug, Shapes, Snowflake, Sparkles, Wrench, Zap } from "lucide-react";
import { normalizeCategoryName, type PublicServiceCategory } from "@/lib/service-categories";

const icons = { wrench: Wrench, droplets: Droplets, zap: Zap, snowflake: Snowflake, flame: Flame, key: KeyRound, hammer: Hammer, paintbrush: Paintbrush, sparkles: Sparkles, plug: Plug, leaf: Leaf, shapes: Shapes };

const servicePresentation: Record<string, { photo: string; price?: string; position?: string }> = {
  plomberie: { photo: "plombier.webp", price: "Dès 35 DT", position: "70% 80%" },
  electricite: { photo: "electricite.webp", price: "Dès 40 DT" },
  climatisation: { photo: "climatisation.webp", price: "Dès 50 DT" },
  serrurerie: { photo: "serrurerie.webp", price: "Dès 30 DT" },
  electromenager: { photo: "electromenager.webp", price: "Dès 45 DT" },
  peinture: { photo: "peinture.webp", price: "Sur devis" },
  menage: { photo: "menage.webp", price: "Dès 25 DT" },
  menuiserie: { photo: "serrurerie.webp" },
  chauffage: { photo: "chauffage.webp" },
  maconnerie: { photo: "maconnerie.webp" },
  nettoyage: { photo: "menage.webp" },
};

const serviceOrder = Object.keys(servicePresentation);
const initialCount = 4;

export default function HomeServices() {
  const [categories, setCategories] = useState<PublicServiceCategory[]>();
  const [unavailable, setUnavailable] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/categories", { signal: controller.signal });
        if (!response.ok) throw new Error();
        const result: { categories: PublicServiceCategory[] } = await response.json();
        const rank = (name: string) => {
          const index = serviceOrder.indexOf(normalizeCategoryName(name));
          return index < 0 ? serviceOrder.length : index;
        };
        if (!controller.signal.aborted) setCategories([...result.categories].sort((left, right) => rank(left.name) - rank(right.name)));
      } catch {
        if (!controller.signal.aborted) setUnavailable(true);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  const hasMore = (categories?.length ?? 0) > initialCount;
  const visibleCategories = categories?.slice(0, expanded ? undefined : initialCount);

  return (
    <section className="hf-section hf-services" id="services" aria-labelledby="home-services-title">
      <div className="hf-shell">
        <div className="hf-section-header" data-reveal>
          <div><p className="hf-kicker"><span />Les services à portée de main</p><h2 id="home-services-title">La maison a besoin <em>d’un coup de main&nbsp;?</em></h2></div>
          {hasMore && (
            <button type="button" className="hf-text-link hf-service-toggle" aria-expanded={expanded} aria-controls="home-service-list" onClick={() => setExpanded(value => !value)}>
              {expanded ? "Afficher moins" : "Tous les services"} {expanded ? <ArrowUp size={16} aria-hidden="true" /> : <ArrowDown size={16} aria-hidden="true" />}
            </button>
          )}
        </div>
        {visibleCategories?.length ? (
          <ul id="home-service-list" className="hf-services-grid">
            {visibleCategories.map((category, index) => {
              const design = servicePresentation[normalizeCategoryName(category.name)];
              const Icon = Object.hasOwn(icons, category.icon) ? icons[category.icon as keyof typeof icons] : Wrench;
              return (
                <li key={category.id} data-reveal={index % 4}>
                  <Link href="/register" className="hf-service">
                    <div className="hf-service-photo">
                      <Image src={"/accueil/" + (design?.photo || "salon.jpg")} alt="" fill sizes="(max-width: 640px) 46vw, (max-width: 1000px) 44vw, 23vw" style={{ objectPosition: design?.position }} />
                    </div>
                    <div className="hf-service-info">
                      <span className="hf-service-icon"><Icon size={20} strokeWidth={1.75} aria-hidden="true" /></span>
                      <span><strong>{category.name}</strong>{design?.price && <small>{design.price}</small>}</span>
                      <ArrowUpRight className="hf-service-arrow" size={17} aria-hidden="true" />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p role="status" className="hf-catalog-status">
            {unavailable ? "Les catégories sont momentanément indisponibles." : categories ? "Aucune spécialité disponible pour le moment." : "Chargement des services…"}
          </p>
        )}
        <div className="hf-services-bottom">
          <p>Prix indicatifs, susceptibles de varier selon la nature de l’intervention. Le professionnel vous confirme son devis avant tout engagement.</p>
          <Link className="hf-text-link" href="/register">Et bien plus <span>Découvrir <ArrowUpRight size={15} aria-hidden="true" /></span></Link>
        </div>
      </div>
    </section>
  );
}
