import { useEffect, useRef } from "react";
import { ArrowUpRight, BrainCircuit, CheckCheck, Flag, MessageSquareText, ShieldCheck, Star, X } from "lucide-react";
import type { adminReviews } from "@/app/lib/admin-operations";
import { ANALYSIS_PENDING, COMMENT_REJECTED, ML_REVIEW_SOURCE, PENDING_MODERATION } from "@/app/lib/review-visibility";
import AdminReviewAvatar from "./AdminReviewAvatar";
import AdminReviewActions from "./AdminReviewActions";
import s from "./AdminUsersList.module.css";

type Review = Awaited<ReturnType<typeof adminReviews>>["rows"][number];
type Props = { review: Review; onSuccess: () => void };
const dates = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Tunis" });
const levels: Record<string, string> = { low: "Faible", medium: "Intermédiaire", high: "Élevé" };

function state(review: Review) {
  if (["HIDDEN", COMMENT_REJECTED].includes(review.moderationStatus)) return "Masqué";
  if (review.published) return "Publié";
  if (review.moderationStatus === ANALYSIS_PENDING) return "En attente d’analyse";
  if (review.moderationStatus === PENDING_MODERATION) return "En attente de validation";
  return "Non publié";
}

function Summary({ review }: { review: Review }) {
  const { client, professional, rating, createdAt } = review;
  const name = professional.businessName || professional.name;
  const status = state(review);
  return <>
    <div className="ar-meta">
      <span className="ar-rating" aria-label={rating === null ? "Sans note" : `Note de ${rating} sur 5`}>
        {rating !== null && Array.from({ length: 5 }, (_, i) => <Star key={i} aria-hidden="true" size={15}
          fill={i < rating ? "currentColor" : "none"} strokeWidth={1.6} />)}
        <strong>{rating === null ? "Sans note" : `${rating}/5`}</strong>
      </span>
      <span className="ar-badge" data-status={status}>{status}</span>
    </div>
    <div className="ar-people">
      <div><AdminReviewAvatar className={s.avatar} userId={client.id} name={client.name} hasPhoto={!!client.profilePhotoMime} />
        <div><small>Client</small><strong>{client.name}</strong></div>
      </div>
      <div><AdminReviewAvatar className={s.avatar} userId={professional.id} name={name} hasPhoto={!!professional.profilePhotoMime} />
        <div><small>Professionnel</small><strong>{name}</strong>{name !== professional.name && <span>{professional.name}</span>}</div>
      </div>
    </div>
    <p className="ar-text">{review.comment || "Sans commentaire"}</p>
    <time dateTime={createdAt.toISOString()}>{dates.format(createdAt)}</time>
  </>;
}

function Actions({ review, onSuccess, inline }: Props & { inline?: boolean }) {
  return <AdminReviewActions key={`${review.id}-${review.moderationStatus}-${review._count.reports}`}
    onSuccess={onSuccess} inline={inline} reviewId={review.id} requestId={review.requestId}
    published={review.published} hidden={state(review) === "Masqué"} hasReports={review._count.reports > 0}
    analysisPending={review.moderationStatus === ANALYSIS_PENDING} moderationPending={review.moderationStatus === PENDING_MODERATION} />;
}

export function ReviewCard({ review, open, onSuccess }: Props & { open: () => void }) {
  const count = review._count.reports;
  const attention = count > 0 || review.moderationStatus === PENDING_MODERATION;
  return <article className="ar-card" data-attention={attention} aria-label={`Avis n°${review.id} de ${review.client.name}`}>
    <Summary review={review} />
    <footer className="ar-foot">
      {count > 0 && <span><Flag size={13} />{count} signalement{count > 1 ? "s" : ""}</span>}
      <button type="button" className={s.action} aria-haspopup="dialog" onClick={open}>
        {attention ? "Examiner" : "Voir l’avis"}<ArrowUpRight size={15} />
      </button>
      <Actions review={review} onSuccess={onSuccess} />
    </footer>
  </article>;
}

export function ReviewDrawer({ review, close, onSuccess }: Props & { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const { toxicityScore, toxicityLevel, toxicityModelVersion, reports } = review;
  const hasAnalysis = toxicityScore !== null || toxicityLevel || toxicityModelVersion;
  return <dialog ref={ref} aria-labelledby="ar-title" className="admin-complaint-drawer ar-drawer"
    onCancel={close} onClick={e => { if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) close(); }}>
    <header className="cc-drawer-header">
      <div><span>AVIS N° {review.id}</span><h2 id="ar-title">Dossier de modération</h2></div>
      <button type="button" className="admin-icon-button" aria-label="Fermer le dossier" onClick={close}><X size={19} /></button>
    </header>
    <div className="sp-case">
      <section className="cc-case-section ar-summary"><Summary review={review} /></section>
      <section className="cc-case-section">
        <h3><Flag size={17} />Signalements ouverts ({review._count.reports})</h3>
        {!reports.length && <p className="cc-muted">Aucun signalement à examiner.</p>}
        {reports.length < review._count.reports && <p className="cc-muted">Les {reports.length} plus récents sont affichés.</p>}
        {reports.map(report => <div key={report.id} className="ar-report">
          <strong>{report.source === ML_REVIEW_SOURCE ? "Analyse automatique V4" : "Signalement"}</strong>
          <time dateTime={report.createdAt.toISOString()}>{dates.format(report.createdAt)}</time>
          <ul><li>{report.reason}</li></ul>
        </div>)}
      </section>
      <section className="cc-case-section">
        <h3><BrainCircuit size={17} />Analyse IA de toxicité</h3>
        {review.moderationStatus === ANALYSIS_PENDING && <p className="cc-muted">Analyse en attente.</p>}
        {hasAnalysis ? <dl className="ar-analysis">
          {toxicityLevel && <div><dt>Niveau</dt><dd>{levels[toxicityLevel] ?? toxicityLevel}</dd></div>}
          {toxicityScore !== null && <div><dt>Score enregistré</dt><dd>{String(toxicityScore).replace(".", ",")}</dd></div>}
          {toxicityModelVersion && <div><dt>Modèle</dt><dd>{toxicityModelVersion}</dd></div>}
        </dl> : review.moderationStatus !== ANALYSIS_PENDING && <p className="cc-muted">Aucun résultat d’analyse disponible.</p>}
      </section>
      {review.moderationReason && <section className="cc-case-section">
        <h3><MessageSquareText size={17} />Motif de la décision</h3><p className="ar-text">{review.moderationReason}</p>
      </section>}
      <section className="cc-case-section">
        <h3><ShieldCheck size={17} />Actions de modération</h3>
        {review.moderationStatus === COMMENT_REJECTED && <p className="cc-muted"><CheckCheck size={14} /> Commentaire masqué, note conservée.</p>}
        <Actions review={review} inline onSuccess={onSuccess} />
      </section>
    </div>
  </dialog>;
}
