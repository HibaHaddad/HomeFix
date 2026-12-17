const labels: Record<string, string> = {
  USER_UPDATE: "Informations du compte modifiées", USER_SUSPEND: "Compte suspendu", USER_REACTIVATE: "Compte réactivé",
  PROFESSIONAL_APPROVED: "Profil professionnel approuvé", PROFESSIONAL_REJECTED: "Profil professionnel refusé",
  REVIEW_HIDE: "Avis masqué", REVIEW_PUBLISH: "Avis republié", REVIEW_DISMISS: "Signalement classé",
  COMPLAINT_STATUS: "Statut de réclamation modifié", COMPLAINT_PRIORITY: "Priorité de réclamation modifiée", COMPLAINT_RESPONSE: "Réponse à une réclamation",
  REPORT_INFORMATION: "Informations complémentaires demandées", REPORT_CLOSED: "Signalement clôturé",
  CONTRACT_PUBLISHED: "Version du contrat professionnel publiée",
  CONVERSATION_READ: "Conversation consultée", DOCUMENT_READ: "Document consulté", NOTIFICATIONS_READ: "Notifications marquées comme lues",
  SETTINGS_UPDATE: "Paramètres modifiés", CATEGORY_CREATE: "Catégorie ajoutée", CATEGORY_UPDATE: "Catégorie modifiée", CATEGORY_ACTIVATE: "Catégorie activée", CATEGORY_DEACTIVATE: "Catégorie désactivée", CATEGORY_DELETE: "Catégorie supprimée",
  REFUND_REQUEST: "Remboursement demandé", REFUND_SUCCEEDED: "Remboursement confirmé", REFUND_PENDING: "Remboursement en attente", REFUND_FAILED: "Échec du remboursement",
  SANCTION_APPLY: "Sanction appliquée", SANCTION_REJECT: "Sanction refusée", SANCTION_REVOKE: "Sanction annulée", SANCTION_ACCEPT_APPEAL: "Contestation acceptée", SANCTION_UPHOLD_APPEAL: "Sanction maintenue", SANCTION_RULES_UPDATE: "Règles de sanction modifiées",
};
export const actionLabel = (value: string) => labels[value] ?? value.replaceAll("_", " ").toLocaleLowerCase("fr-FR");

export const categories = {
  consultation: "Consultations",
  decision: "Décisions",
  configuration: "Configuration",
  gestion: "Gestion",
};

export function category(action: string) {
  if (action.endsWith("_READ")) return "consultation";
  if (action.startsWith("SANCTION_") || action === "USER_SUSPEND") return "decision";
  if (action.startsWith("SETTINGS_") || action.startsWith("CATEGORY_")) return "configuration";
  return "gestion";
}
export function targetLabel(target: string) {
  if (target.startsWith("settings:DASHBOARD_PREFERENCES")) return "Préférences du tableau de bord";
  const kinds: Record<string, string> = { contract: "Contrat professionnel", user: "Compte utilisateur", review: "Avis client", complaint: "Réclamation", conversation: "Conversation", settings: "Paramètres Admin", category: "Catégorie de service", payment: "Paiement", sanction: "Dossier de sanction", sanctions: "Règles de sanction" };
  return kinds[target.split(":")[0]] ?? "Dossier enregistré";
}
