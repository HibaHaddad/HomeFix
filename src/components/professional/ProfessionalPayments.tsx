import { Suspense } from "react";
import { LoaderCircle } from "lucide-react";
import { professionalFinanceData } from "@/app/lib/professional-finance-data";
import { buildProfessionalFinance, financePeriod } from "@/lib/professional-finance";
import ProfessionalFinanceDashboard, { FinanceError } from "./ProfessionalFinanceDashboard";
import styles from "./ProfessionalPayments.module.css";
import ProfessionalSanctions from "./ProfessionalSanctions";

type Props = { professionalId: number; period?: string };

export default function ProfessionalPayments(props: Props) {
  return <div className={styles.dashboard}>
    <Suspense fallback={<div className={styles.notice} role="status"><LoaderCircle className={styles.spinning} size={18}/>Chargement des paiements et revenus…</div>}>
      <FinanceSummary {...props}/>
      <ProfessionalSanctions professionalId={props.professionalId} kind="money"/>
    </Suspense>
  </div>;
}

async function FinanceSummary({ professionalId, period: rawPeriod }: Props) {
  const now = new Date();
  const period = financePeriod(rawPeriod, now);
  const data = await professionalFinanceData(professionalId).catch(() => null);
  if (!data) return <FinanceError/>;
  const { invoices, sanctions } = data;
  const finance = buildProfessionalFinance(invoices, period.start, sanctions);
  finance.balanceMillimes = buildProfessionalFinance(invoices, null, sanctions).netMillimes;
  return <ProfessionalFinanceDashboard finance={finance} period={period.key} updatedAt={now.toISOString()}/>;
}
