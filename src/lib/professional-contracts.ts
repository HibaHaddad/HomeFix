import { commissionLabel } from "./payment-allocation";
import { sanctionLabels, sanctionPenalty, type SanctionRuleInput } from "./sanctions";

export const contractGatePath = "/contrat-professionnel";
export const contractConsent = "J’ai lu et j’accepte les conditions de cette version du contrat HomeFix TN.";
export const contractChangeNotice = "HomeFix publie toute modification dans une nouvelle version et vous en informe. Les nouvelles conditions s’appliquent aux nouvelles demandes d’intervention après signature et à partir de la date d’effet. Les demandes déjà créées conservent leurs conditions.";
export const contractDate = (value: Date | string) => new Intl.DateTimeFormat("fr-TN", {
  dateStyle: "long", timeStyle: "short", timeZone: "Africa/Tunis",
}).format(new Date(value));

export type ContractDrawing = [number, number][][];
export function validateContractDrawing(value: unknown): ContractDrawing {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) throw new Error("Dessinez votre signature.");
  let points = 0, length = 0;
  const drawing = value.map(stroke => {
    if (!Array.isArray(stroke) || !stroke.length) throw new Error("Signature invalide.");
    points += stroke.length;
    if (points > 2500) throw new Error("Signature trop longue. Effacez le tracé et signez à nouveau.");
    return stroke.map((point, index) => {
      if (!Array.isArray(point) || point.length !== 2 || point.some(n => typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 1)) throw new Error("Signature invalide.");
      if (index > 0) length += Math.hypot(point[0] - stroke[index - 1][0], point[1] - stroke[index - 1][1]);
      return [point[0], point[1]] as [number, number];
    });
  });
  if (length < 0.06) throw new Error("Dessinez une signature avant de valider.");
  return drawing;
}

export function contractTerms(commissionBps: number, rules: SanctionRuleInput[]) {
  return {
    commission: `HomeFix TN perçoit ${commissionLabel(commissionBps)} sur le montant de l’intervention.`,
    penalties: rules.map(rule => `${sanctionLabels[rule.id]} · ${rule.enabled ? `${rule.thresholdMinutes} min · ${sanctionPenalty(rule)}` : "Règle inactive"}`),
    review: "Les pénalités sont examinées et décidées par l’administration. Pour le retard, le seuil se mesure à partir de l’heure prévue de début. Pour les autres règles, le délai court à partir de la fin prévue.",
  };
}
