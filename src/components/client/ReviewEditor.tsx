"use client";
import { useState, type FormEvent } from "react";
import { LoaderCircle, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { workspaceAction } from "./WorkspaceForm";

type Review = { id: number; rating: number | null; comment: string; published: boolean };
type Props = { professionalId: number; review?: never; editable?: never } | { review: Review; editable: boolean; professionalId?: never };

export default function ReviewEditor({ professionalId, review, editable }: Props) {
  const router = useRouter();
  const [rating, setRating] = useState<number | null>(review?.rating ?? null);
  const [comment, setComment] = useState(review?.comment ?? "");
  const [editing, setEditing] = useState(!review);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState(false);

  function startEdit() {
    setRating(review?.rating ?? null);
    setComment(review?.comment ?? "");
    setFeedback("");
    setEditing(true);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback("");
    try {
      if (review) {
        await workspaceAction("review.update", { reviewId: review.id, rating, comment });
        setEditing(false);
      } else {
        const response = await fetch(`/api/client/professionnels/${professionalId}/avis`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rating, comment }),
        });
        if (!response.ok) {
          const result = await response.json().catch(() => null);
          throw new Error(result?.error || "Votre avis n’a pas pu être enregistré.");
        }
        setRating(null);
        setComment("");
        setFeedback("Votre avis a été enregistré. Retrouvez-le dans Mes avis.");
      }
      setError(false);
      router.refresh();
    } catch (err) {
      setError(true);
      setFeedback(err instanceof Error ? err.message : "Connexion impossible.");
    } finally { setBusy(false); }
  }

  if (review && !editing) {
    const savedRating = review.rating;
    return <div className="hf-review">
      <div className="hf-review-stars" aria-label={savedRating ? `${savedRating} sur 5` : "Avis sans note"}>
        {savedRating ? [1, 2, 3, 4, 5].map(n => <Star key={n} size={20} fill={n <= savedRating ? "currentColor" : "none"}/>) : <span>Sans note</span>}
      </div>
      {review.comment.trim() ? <p className="cx-pre-wrap">{review.comment}</p> : <small>Sans commentaire</small>}
      <div className="cx-actions">
        <span className="cx-badge" data-published={review.published}>{review.published ? "Publié" : "Non publié"}</span>
        {editable && <button type="button" className="cx-text-btn" onClick={startEdit}>Modifier mon avis</button>}
      </div>
    </div>;
  }

  return <form className="cx-form hf-review" onSubmit={save}>
    <fieldset disabled={busy}><legend>Votre expérience</legend>
      <div className="hf-star-picker">{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" aria-label={`${n} étoile${n > 1 ? "s" : ""}`} aria-pressed={rating === n} onClick={() => setRating(n)}><Star size={30} fill={rating !== null && n <= rating ? "currentColor" : "none"}/></button>)}</div>
      {rating !== null && <button type="button" className="cx-text-btn" onClick={() => setRating(null)}>Retirer la note</button>}
      <label>Votre commentaire<textarea value={comment} onChange={event => setComment(event.target.value)} maxLength={3000} rows={3} placeholder="Décrivez votre expérience avec ce professionnel."/></label>
      <small>Vous pouvez laisser une note, un commentaire ou les deux.</small>
    </fieldset>
    <div className="cx-actions"><button className="cx-btn" disabled={busy || (!rating && !comment.trim())} type="submit">{busy && <LoaderCircle size={16} className="cx-spin"/>}{review ? "Enregistrer les modifications" : "Publier mon avis"}</button>{review && <button type="button" className="cx-text-btn" disabled={busy} onClick={() => { setEditing(false); setFeedback(""); }}>Annuler</button>}</div>
    {feedback && <p className={`cx-feedback ${error ? "is-error" : ""}`} role={error ? "alert" : "status"}>{feedback}</p>}
  </form>;
}
