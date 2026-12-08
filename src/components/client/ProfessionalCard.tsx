"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Briefcase, Heart, LoaderCircle, MapPin, ShieldCheck, Star } from "lucide-react";
import styles from "./Marketplace.module.css";
import Icon from "@/components/professional/ProfessionalIcon";
import type { DirectoryProfessional } from "@/app/lib/professional-directory";
import { availabilityLabels } from "@/lib/directory-filters";
import ContactButton from "./ContactButton";
import ProfessionalReportButton from "./ProfessionalReportButton";
import { workspaceAction } from "./WorkspaceForm";

export function ProfessionalAvatar({ id, name, hasPhoto }: { id: number; name: string; hasPhoto: boolean }) {
  return <span className="directory-avatar">{hasPhoto ? <img src={`/api/client/professionnels/${id}/photo`} alt={`Photo de ${name}`} loading="lazy" onError={(event) => { event.currentTarget.hidden = true; }}/>: null}<span>{name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("")}</span></span>;
}
export function priceLabel(p: Pick<DirectoryProfessional, "priceMin" | "priceMax" | "priceRange">) {
  if (p.priceMin !== null) return p.priceMax !== null && p.priceMax !== p.priceMin ? `${p.priceMin}–${p.priceMax} TND` : `Dès ${p.priceMin} TND`;
  return p.priceRange || "Sur devis";
}
export default function ProfessionalCard({ professional: p, returnTo, favorite = false, onFavoriteChange, marketplace = false }: { marketplace?: boolean; professional: DirectoryProfessional; returnTo: string; favorite?: boolean; onFavoriteChange?: (favorite: boolean) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggleFavorite() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await workspaceAction(favorite ? "favorite.remove" : "favorite.add", { professionalId: p.id });
      onFavoriteChange?.(!favorite);
      router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Impossible de modifier les favoris."); }
    finally { setBusy(false); }
  }
  const href = `/dashboard/professionnels/${p.id}?retour=${encodeURIComponent(returnTo)}`;
  const name = p.businessName || p.name;
  const favoriteButton = (className: string) => <button type="button" className={className} disabled={busy}
    aria-pressed={favorite} aria-label={`${favorite ? "Retirer" : "Ajouter"} ${name} ${favorite ? "des" : "aux"} favoris`}
    title={favorite ? "Retirer des favoris" : "Ajouter aux favoris"} onClick={() => void toggleFavorite()}>
    {busy ? <LoaderCircle size={18} className="cx-spin" aria-hidden="true"/> : <Heart size={18} fill={favorite ? "currentColor" : "none"} aria-hidden="true"/>}
  </button>;

  if (marketplace) return <article className={styles.card}>
    <div className={styles.cardTop}>
      <ProfessionalAvatar id={p.id} name={p.name} hasPhoto={p.hasPhoto}/>
      <div className={styles.cardTools}>
        {favoriteButton(styles.iconButton)}
        <ProfessionalReportButton professionalId={p.id} name={name} iconOnly/>
      </div>
    </div>
    <div className={styles.cardIdentity}>
      <p className={styles.specialty}>{p.specialty || "Services à domicile"}</p>
      <h3><Link href={href}>{name}</Link></h3>
      {p.businessName && <p className={styles.person}>{p.name}</p>}
      {p.verified && <span className={styles.verified}><ShieldCheck size={15} aria-hidden="true"/> Profil vérifié</span>}
    </div>
    <p className={styles.cardDescription}>{p.description || "Découvrez ce professionnel et échangez avec lui sur votre projet."}</p>
    <ul className={styles.cardFacts}>
      <li><MapPin size={15} aria-hidden="true"/>{p.serviceCity || "Zone non renseignée"}</li>
      <li><Briefcase size={15} aria-hidden="true"/>{p.experienceYears !== null ? `${p.experienceYears} an${p.experienceYears > 1 ? "s" : ""} d’expérience` : p.experience || "Expérience non renseignée"}</li>
    </ul>
    <div className={styles.cardStatus}>
      <span className={styles.rating}><Star size={15} aria-hidden="true"/>
        {p.rating !== null && p.reviewCount > 0 ? <><strong>{p.rating.toLocaleString("fr-TN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</strong> <span>({p.reviewCount} avis)</span></>
          : <span>{p.reviewCount ? `${p.reviewCount} avis écrit${p.reviewCount > 1 ? "s" : ""}` : "Pas encore d’avis"}</span>}
      </span>
      <span className={styles.availability} data-availability={p.availability || undefined}>{(p.availability && availabilityLabels[p.availability]) || "Disponibilité à confirmer"}</span>
    </div>
    <div className={styles.cardFooter}>
      <div className={styles.cardPrice}>
        <div><span>Tarif indicatif</span><strong>{priceLabel(p)}</strong></div>
        <Link href={href} className={styles.profileLink}>Voir le profil <ArrowRight size={15} aria-hidden="true"/></Link>
      </div>
      {error && <p className={styles.cardError} role="alert">{error}</p>}
      <div className={styles.cardActions}>
        <Link className={styles.primary} href={`${href}&action=devis#contact`}>Demander une intervention <ArrowRight size={15} aria-hidden="true"/></Link>
        <ContactButton professionalId={p.id}/>
      </div>
    </div>
  </article>;

  return <article className="directory-card">
    <div className="directory-card-top"><ProfessionalAvatar id={p.id} name={p.name} hasPhoto={p.hasPhoto}/><span className={`availability-dot ${p.availability === "AVAILABLE" ? "available" : ""}`}>{p.availability ? availabilityLabels[p.availability] : "Disponibilité à confirmer"}</span><ProfessionalReportButton professionalId={p.id} name={p.businessName || p.name} iconOnly/></div>
    <div className="directory-card-name"><h2><Link href={href}>{p.businessName || p.name}</Link></h2>{p.verified && <span className="verified-icon" title="Profil vérifié par HomeFix" aria-label="Profil vérifié"><Icon name="shield" size={17}/></span>}{favoriteButton(`directory-favorite${favorite ? " is-favorite" : ""}`)}</div>
    {error && <p className="client-feedback error" role="alert">{error}</p>}
    {p.businessName && <p className="directory-person-name">{p.name}</p>}
    <span className="directory-specialty">{p.specialty || "Services à domicile"}</span>
    <p className="directory-description">{p.description || "Découvrez ce professionnel et échangez avec lui sur votre projet."}</p>
    <div className="directory-meta"><span><Icon name="home" size={14}/>{p.serviceCity || "Zone non renseignée"}</span><span><Icon name="wrench" size={14}/>{p.experienceYears !== null ? `${p.experienceYears} an${p.experienceYears > 1 ? "s" : ""} d’expérience` : p.experience || "Expérience non renseignée"}</span></div>
    <div className="directory-card-rating"><span><Icon name="star" size={15}/>{p.rating !== null ? <><strong>{p.rating.toFixed(1)}</strong><small>({p.reviewCount} avis)</small></> : <small>{p.reviewCount ? `${p.reviewCount} avis écrit${p.reviewCount > 1 ? "s" : ""}` : "Pas encore d’avis"}</small>}</span>{p.verified && <small className="verified-text">Profil vérifié</small>}</div>
    <div className="directory-card-price"><span>Tarif indicatif<strong>{priceLabel(p)}</strong></span><Link className="directory-profile-link" href={href}>Voir le profil <Icon name="arrow" size={15}/></Link></div>
    <div className="directory-card-actions"><ContactButton professionalId={p.id}/><Link className="directory-primary" href={`${href}&action=devis#contact`}>Demander une intervention <Icon name="arrow" size={14}/></Link></div>
  </article>;
}
