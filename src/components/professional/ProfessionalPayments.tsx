import { professionalFinanceData } from "@/app/lib/professional-finance-data";
import { buildProfessionalFinance, financePeriod } from "@/lib/professional-finance";
import ProfessionalFinanceDashboard from "./ProfessionalFinanceDashboard";
import styles from "./ProfessionalPayments.module.css";
import ProfessionalSanctions from "./ProfessionalSanctions";

export default async function ProfessionalPayments({ professionalId, period: rawPeriod }: { professionalId: number; period?: string }) {
  const now = new Date();
  const period = financePeriod(rawPeriod, now);
  const { invoices, sanctions } = await professionalFinanceData(professionalId);
  const finance = buildProfessionalFinance(invoices, period.start, sanctions);
  finance.balanceMillimes = buildProfessionalFinance(invoices, null, sanctions).netMillimes;
  return <div className={styles.dashboard}><ProfessionalFinanceDashboard finance={finance} period={period.key} updatedAt={now.toISOString()} /><ProfessionalSanctions professionalId={professionalId} kind="money"/></div>;
}
