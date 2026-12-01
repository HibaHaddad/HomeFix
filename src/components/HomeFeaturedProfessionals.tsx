"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, CircleCheck, MapPin } from "lucide-react";
import type { FeaturedProfessional } from "@/app/lib/featured-professionals";

const countFormatter = new Intl.NumberFormat("fr-TN");

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join("").toLocaleUpperCase("fr");
}

export default function HomeFeaturedProfessionals() {
  const [professionals, setProfessionals] = useState<FeaturedProfessional[]>();
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/accueil/professionnels", { signal: controller.signal });
        if (!response.ok) throw new Error();
        const result: { professionals: FeaturedProfessional[] } = await response.json();
        if (!controller.signal.aborted) setProfessionals(result.professionals);
      } catch {
        if (!controller.signal.aborted) setUnavailable(true);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  return (
    <section className="hf-section hf-professionals" id="trust" aria-labelledby="featured-title">
      <div className="hf-shell">
        <div className="hf-centered" data-reveal>
          <h2 id="featured-title">Les professionnels en tête <em>par spécialité</em></h2>
          <p>Classement établi à parts égales sur le nombre d’interventions terminées et les gains nets comptabilisés.</p>
        </div>
        {professionals?.length ? (
          <div className="hf-professionals-grid">
            {professionals.map((professional, index) => (
              <article className="hf-professional" key={professional.specialty} data-reveal={index % 4}>
                <div className="hf-professional-photo" aria-hidden="true">
                  <span>{initials(professional.name)}</span>
                  {professional.hasPhoto && (
                    <Image
                      src={`/api/accueil/professionnels/${professional.id}/photo`}
                      alt=""
                      fill
                      sizes="(max-width: 620px) 90vw, 380px"
                      unoptimized
                      onError={event => { event.currentTarget.hidden = true; }}
                    />
                  )}
                </div>
                <div className="hf-professional-content">
                  <p className="hf-professional-specialty">{professional.specialty}</p>
                  <h3>{professional.name}</h3>
                  <div className="hf-professional-facts">
                    {professional.serviceCity && <span><MapPin size={16} aria-hidden="true" />{professional.serviceCity}</span>}
                    <span><CircleCheck size={16} aria-hidden="true" />{countFormatter.format(professional.completed)} {professional.completed === 1 ? "intervention terminée" : "interventions terminées"}</span>
                  </div>
                  <Link className="hf-button hf-button-small" href="/register" aria-label={`Voir le profil de ${professional.name}`}>
                    Voir le profil <ArrowUpRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="hf-professionals-status" role="status">
            {unavailable ? "Le classement est momentanément indisponible."
              : professionals ? "Le classement sera disponible après les premières interventions terminées."
                : "Chargement du classement…"}
          </p>
        )}
      </div>
    </section>
  );
}
