"use client";
import Link from "next/link";
import { ArrowUpRight, Plus, ClipboardList, CalendarDays, FileText, ChevronRight } from "lucide-react";
import type { WorkspaceData } from "@/app/lib/client-workspace";
import { dateLabel, money, statusLabels } from "@/lib/client-domain";
import dynamic from "next/dynamic";
import Reservations from "./Reservations";
import HomeManager from "./HomeManager";
import WorkspaceForm from "./WorkspaceForm";
import ClientChat from "./ClientChat";
import { ClientPayments } from "./ClientBilling";
import ClientInterventions from "./ClientInterventions";
import NotificationsCenter from "@/components/notifications/NotificationsCenter";
import ClientProfile from "./ClientProfile";
import AssistantChat from "./AssistantChat";
import ClientFavorites from "./ClientFavorites";
const RequestTracking = dynamic(() => import("./RequestTracking"), {
  loading: () => <div className="cx-loading" role="status"><span/><span/><span/><p>Chargement de vos demandes…</p></div>,
});

type RequestItem = WorkspaceData["requests"][number];
export const sections: Record<string, { title: string; description: string; eyebrow: string }> = {
  demandes: { title: "Mes demandes", description: "Une idée, un imprévu, un projet : tout commence ici.", eyebrow: "VOS PROJETS, BIEN ENTOURÉS" },
  messagerie: { title: "Messagerie", description: "Un échange simple, pour avancer en confiance.", eyebrow: "GARDONS LE CONTACT" },
  devis: { title: "Mes devis", description: "Un prix clair. Un accord qui vous ressemble.", eyebrow: "DÉCIDER EN TOUTE CONFIANCE" },
  reservations: { title: "Mes réservations", description: "Le bon professionnel, au bon moment.", eyebrow: "VOTRE AGENDA MAISON" },
  interventions: { title: "Mes interventions", description: "Suivez chaque étape, du premier contact au dernier détail.", eyebrow: "CHAQUE ÉTAPE COMPTE" },
  paiements: { title: "Paiements & factures", description: "Vos montants convenus et documents, au même endroit.", eyebrow: "L’ESPRIT TRANQUILLE" },
  logement: { title: "Mon logement", description: "Prenez soin de votre maison, une attention à la fois.", eyebrow: "BIEN CHEZ VOUS, DURABLEMENT" },
  favoris: { title: "Mes favoris", description: "Les professionnels que vous souhaitez retrouver.", eyebrow: "VOTRE CARNET DE CONFIANCE" },
  assistant: { title: "Assistant IA", description: "Des réponses utiles, les bons réflexes et le professionnel adapté.", eyebrow: "UN COUP DE POUCE INTELLIGENT" },
  notifications: { title: "Mes notifications", description: "Les nouvelles de vos projets et les rappels de votre maison.", eyebrow: "NE MANQUEZ RIEN" },
  profil: { title: "Mon profil", description: "Vos informations, pour des échanges plus simples.", eyebrow: "FAISONS CONNAISSANCE" },
  reclamations: { title: "Aide & réclamations", description: "Un problème ? Gardons une trace et trouvons une solution.", eyebrow: "NOUS SOMMES À VOS CÔTÉS" },
};
function Badge({ status }: { status: string }) { return <span className={`cx-badge status-${status.toLowerCase()}`}><i/>{statusLabels[status] || status}</span>; }
function Empty({ icon: Icon = ClipboardList, title, detail, href, label }: { icon?: typeof ClipboardList; title: string; detail: string; href?: string; label?: string }) { return <div className="cx-empty"><span><Icon size={30}/></span><h2>{title}</h2><p>{detail}</p>{href && <Link className="cx-btn" href={href}>{label || "Trouver un professionnel"}<ArrowUpRight size={15}/></Link>}</div>; }
function Quotes({ requests, now }: { requests: RequestItem[]; now: number }) {
  const quotes = requests.flatMap((r) => r.quotes.map((q) => ({ r, q })));
  if (!quotes.length) return <Empty icon={FileText} title="Les bons accords commencent par un devis." detail="Les propositions de vos professionnels apparaîtront ici. Vous pourrez les consulter, négocier et décider." href="/dashboard/professionnels"/>;
  return <div className="cx-card-grid">{quotes.map(({ r, q }) => <article className="cx-panel" id={`devis-${q.id}`} key={q.id}><div className="cx-panel-title"><span className="cx-eyebrow">Prix proposé</span><Badge status={+new Date(q.validUntil) <= now && q.status === "PENDING" ? "Expiré" : q.status}/></div><h2>{r.title}</h2><p>{r.professional?.businessName || r.professional?.name}</p><strong className="cx-price">{money(q.amountMillimes)}</strong><p className="cx-pre-wrap">{q.details}</p><small>Valable jusqu’au {dateLabel(q.validUntil)}</small>{q.counterAmountMillimes && <p className="cx-feedback">Votre contre-proposition : {money(q.counterAmountMillimes)}. En attente d’un nouveau devis du professionnel.</p>}{q.status === "PENDING" && +new Date(q.validUntil) > now && <><div className="cx-actions"><WorkspaceForm action="quote.accept" values={{ requestId: r.id, quoteId: q.id }} label="Accepter" confirm={`Accepter ce devis de ${money(q.amountMillimes)} ? Un acompte de 50 % sera prévu.`}/><WorkspaceForm action="quote.reject" values={{ requestId: r.id, quoteId: q.id }} label="Refuser" className="secondary" confirm="Refuser ce devis ?"/></div><details className="cx-details"><summary>Négocier le prix</summary><WorkspaceForm action="quote.counter" values={{ requestId: r.id, quoteId: q.id }} label="Envoyer la contre-proposition"><label>Votre proposition en TND<input name="amount" required type="number" min="1" max="1000000" step="0.001"/></label></WorkspaceForm></details></>}{q.status === "ACCEPTED" && <Link href="/dashboard/reservations" className="cx-btn">Proposer un rendez-vous <CalendarDays size={15}/></Link>}</article>)}</div>;
}
export default function ClientWorkspace({ section, data, selected, now }: { section: string; data: WorkspaceData; selected?: number; now: number }) {
  const info = sections[section];
  const requests = data.requests.filter((r) => r.kind !== "MESSAGE");
  return <>{section === "demandes" ? <RequestTracking requests={requests} categories={data.categories} info={info}/> :
    section === "favoris" ? <ClientFavorites favorites={data.favorites} info={info}/> :
    section === "logement" ? <HomeManager equipment={data.equipment} categories={data.categories} requests={requests} now={now} info={info}/> :
    section === "reservations" ? <Reservations requests={requests} now={now} info={info}/> :
    section === "notifications" ? <NotificationsCenter info={info} reminders={data.equipment.flatMap((eq) => eq.reminders.filter((r) => !r.completedAt && +new Date(r.dueAt) <= Date.now() + 7 * 86400000).map((r) => ({ id: r.id, title: r.title, equipmentName: eq.name, dueAt: r.dueAt })))}/> :
    section === "profil" ? <ClientProfile profile={data.profile} info={info}/> :
    <header className="cx-heading"><div><span className="cx-eyebrow"><i/>{info.eyebrow}</span><h1>{info.title}</h1><p>{info.description}</p></div>{!["messagerie", "assistant", "notifications", "interventions", "paiements", "avis", "logement", "favoris", "profil", "reclamations"].includes(section) && <Link className="cx-btn secondary" href="/dashboard/professionnels"><Plus size={16}/> Trouver un professionnel</Link>}</header>}
    {section === "messagerie" && <ClientChat requests={[...data.conversations, ...requests]} selected={selected} address={data.profile.address || ""}/>}
    {section === "devis" && <Quotes requests={requests} now={now}/>}
    {section === "interventions" && <ClientInterventions requests={data.confirmedInterventions} selected={selected}/>}
    {section === "paiements" && <ClientPayments requests={data.requests}/>}
    {section === "assistant" && <AssistantChat/>}
    {["demandes", "messagerie", "devis", "reservations", "interventions", "paiements", "avis"].includes(section) && <div className="cx-actions cx-history-nav"><Link className="cx-text-btn" href={`/dashboard/${section}`}>Revenir aux plus récentes</Link>{data.olderCursor && <Link className="cx-btn secondary" href={`/dashboard/${section}?before=${data.olderCursor}`}>Afficher les demandes plus anciennes <ChevronRight size={15}/></Link>}</div>}
  </>;
}
