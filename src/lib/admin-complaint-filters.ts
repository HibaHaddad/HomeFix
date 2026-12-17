import { professionalTopics, reportReasons, supportTopics } from "./support-complaints";

// Les anciens dossiers peuvent ne pas avoir l’en-tête ajouté par validateSupportComplaint.
export function supportMessage(message: string) {
  const header = /^(Demande d’aide|Réclamation) · ([^\r\n]+)\r?\n\r?\n/.exec(message);
  if (!header || ![...Object.values(supportTopics), ...Object.values(professionalTopics)].includes(header[2])) {
    return { body: message };
  }
  return { type: header[1], category: header[2], body: message.slice(header[0].length) };
}

export const complaintStatuses = { OPEN: "En attente", IN_PROGRESS: "En cours de traitement", RESOLVED: "Résolue", CLOSED: "Clôturée" };
// Groupe de consultation uniquement. Les transitions utilisent toujours complaintStatuses.
export const resolvedFilter = "RESOLVED_OR_CLOSED";

export function complaintInboxHref(filters: AdminComplaintFilters, page = 1) {
  const params = new URLSearchParams();
  for (const key of ["q", "status", "priority", "role", "from", "to", "sort", "reason", "professional"] as const) {
    if (!filters.view && (key === "reason" || key === "professional")) continue;
    const value = filters[key];
    if (!value || (key !== "q" && value === "ALL") || (key === "sort" && value === "newest")) continue;
    params.set(key, value);
  }
  if (page > 1) params.set("page", String(page));
  const path = filters.view ? "/admin/signalements" : "/admin/reclamations";
  return params.size ? `${path}?${params}` : path;
}
export const complaintPriorities = { LOW: "Basse", NORMAL: "Normale", HIGH: "Haute", URGENT: "Urgente" };
export const complaintRoles = { CLIENT: "Client", PROFESSIONAL: "Prestataire", ADMIN: "Administrateur" };
export type AdminComplaintFilters = { q: string; status: string; priority: string; role: string; from: string; to: string; sort: "newest" | "oldest"; page: number; view?: "signalements"; reason?: string; professional?: string };
function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? value : "";
}
export function parseAdminComplaintFilters(params: Record<string, string | string[] | undefined>, reports = false): AdminComplaintFilters {
  const first = (key: string) => { const value = params[key]; return Array.isArray(value) ? value[0] ?? "" : value ?? ""; };
  const choice = (key: string, options: object) => Object.keys(options).includes(first(key)) ? first(key) : "ALL";
  const page = /^\d+$/.test(first("page")) ? Number(first("page")) : 1;
  const from = validDate(first("from")), to = validDate(first("to"));
  const filters: AdminComplaintFilters = { q: first("q").trim().slice(0, 120), status: first("status").trim().slice(0, 80) || "ALL", priority: choice("priority", complaintPriorities), role: choice("role", complaintRoles), from, to: from && to && to < from ? from : to, sort: first("sort") === "oldest" ? "oldest" : "newest", page: Number.isSafeInteger(page) && page >= 1 && page <= 100000 ? page : 1 };
  if (reports) {
    filters.view = "signalements";
    filters.reason = choice("reason", reportReasons);
    const professional = first("professional");
    if (/^\d+$/.test(professional) && Number(professional) > 0 && Number(professional) <= 2147483647) filters.professional = professional;
  }
  return filters;
}
export function complaintDateRange(filters: Pick<AdminComplaintFilters, "from" | "to">) {
  // Inclusive local dates in Africa/Tunis, UTC+01:00.
  return { ...(filters.from ? { gte: new Date(`${filters.from}T00:00:00+01:00`) } : {}), ...(filters.to ? { lt: new Date(+new Date(`${filters.to}T00:00:00+01:00`) + 86400000) } : {}) };
}
