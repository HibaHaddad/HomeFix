import Link from "next/link";
import { ShieldAlert, Star, Scale } from "lucide-react";
import { prisma } from "@/app/lib/prisma";
import { reviewCountsForRating } from "@/app/lib/review-visibility";
import { sanctionLabels, sanctionPenalty, adjustedRating } from "@/lib/sanctions";
import { ReviewsError } from "./ProfessionalReviewsList";
import AdminAction from "@/components/admin/AdminAction";
import ratingStyles from "./ProfessionalSanctions.module.css";
import moneyStyles from "./ProfessionalPayments.module.css";
import { financeDate } from "./financeDate";
import { FinanceError } from "./ProfessionalFinanceDashboard";

export default async function ProfessionalSanctions({ professionalId, kind }: { professionalId: number; kind: "money" | "rating" }) {
  const money = kind === "money";
  const styles = money ? moneyStyles : ratingStyles;
  const formatDate = financeDate;
  const rows = await prisma.professionalSanction.findMany({ where: { professionalId, status: { in: ["APPLIED","REVOKED"] }, ...(kind === "money" ? { amountMillimes: { gt: 0 } } : { ratingHundredths: { gt: 0 } }) }, orderBy: { appliedAt: "desc" }, select: { id: true, status: true, ruleId: true, reason: true, decisionReason: true, amountMillimes: true, ratingHundredths: true, incidentAt: true, appliedAt: true, appealStatus: true, appealText: true, appealResolution: true, requestId: true, request: { select: { title: true } } } }).catch(() => null);
  if (!rows) return money ? <FinanceError sanctions/> : <ReviewsError penalties/>;
  const original = kind === "rating" ? await prisma.professionalReview.aggregate({ where: { professionalId, ...reviewCountsForRating }, _avg: { rating: true } }).catch(() => null) : null;
  if (!money && !original) return <ReviewsError penalties/>;
  const penalty = rows.reduce((sum,row) => sum + (row.status === "APPLIED" ? row.ratingHundredths : 0), 0);
  const adjusted = adjustedRating(original?._avg.rating ?? null, penalty);
  return <section className={styles.panel}><header><span>{kind === "money" ? <Scale size={20}/> : <Star size={20}/>}</span><div><h2>{kind === "money" ? "Sanctions financières" : "Pénalités de notation"}</h2><p>{kind === "money" ? "Ces décisions administratives sont distinctes des commissions. Vous pouvez contester une sanction active." : "Les avis originaux restent inchangés. Les pénalités validées affectent uniquement la note ajustée."}</p></div></header>
    {kind === "rating" && <div className={styles.rating}><div><span>Note originale</span><strong>{original?._avg.rating === null ? "Aucun avis noté" : `${original?._avg.rating?.toFixed(1).replace(".", ",") ?? "—"}/5`}</strong></div><div><span>Pénalités actives</span><strong>{penalty > 0 ? "−" : ""}{(penalty / 100).toLocaleString("fr-FR")} étoile{penalty > 100 ? "s" : ""}</strong></div><div><span>Note ajustée · minimum 1/5</span><strong>{adjusted === null ? "Disponible après un avis noté" : `${adjusted.toFixed(1).replace(".", ",")}/5`}</strong></div></div>}
    {!rows.length ? <div className={styles.empty}>
      <ShieldAlert size={22}/><p>Aucune sanction {money ? "financière" : "de notation"} enregistrée.</p>
    </div> : <div className={styles.list}>
      {rows.map(row => <article key={row.id} className={row.status === "REVOKED" ? styles.revoked : ""}>
        <div className={styles.top}>
          <strong>{sanctionLabels[row.ruleId]}</strong>
          {money ? <span>{sanctionLabels[row.status]} · {row.status === "APPLIED" && "−"}{sanctionPenalty(row)}</span>
            : <span>{row.status === "REVOKED" ? "Annulée" : `−${sanctionPenalty(row)}`}</span>}
        </div>
        <Link href={`/professionnel/interventions?demande=${row.requestId}`}>{row.request.title}</Link>
        <small>Incident : {formatDate(row.incidentAt)} · Application : {row.appliedAt ? formatDate(row.appliedAt) : "—"}</small>
        <p>{row.decisionReason || row.reason}</p>
        {row.appealStatus !== "NONE" && <details>
          <summary>{sanctionLabels[row.appealStatus]}</summary>
          <p>{row.appealText}</p>
          {row.appealResolution && <p>Réponse Admin : {row.appealResolution}</p>}
        </details>}
        {row.status === "APPLIED" && row.appealStatus === "NONE" && <AdminAction
          label="Contester cette sanction" endpoint={`/api/professionnel/sanctions/${row.id}/appeal`}
          description="Expliquez les faits et les justificatifs à examiner. La sanction reste active jusqu’à la décision Admin."
          fields={[{ name: "reason", label: "Votre contestation", type: "textarea", min: 10, max: 3000 }]}
        />}
      </article>)}
    </div>}
  </section>;
}
