"use client";
import { Flag } from "lucide-react";
import styles from "./ProfessionalReviews.module.css";
import AdminAction from "@/components/admin/AdminAction";
export default function ReportReview({ id }: { id: number }) {
  return <div className={styles.report}><Flag size={14} aria-hidden="true"/><AdminAction label="Signaler cet avis" endpoint={`/api/reviews/${id}/report`} description="Expliquez le problème. L’équipe HomeFix examinera votre signalement. Aucune sanction ne sera appliquée automatiquement." fields={[{ name: "reason", label: "Motif du signalement", type: "textarea", min: 10 }]}/></div>;
}
