"use client";
import { useEffect, useState } from "react";
import { CalendarDays, Paperclip } from "lucide-react";
import type { WorkspaceData } from "@/app/lib/client-workspace";
import { dateLabel, money, statusLabels } from "@/lib/client-domain";
import { reservationStatus } from "@/lib/reservation-status";
import { progressBlock, quoteDecision, quoteLabel } from "@/lib/intervention-rules";
import WorkspaceForm from "./WorkspaceForm";
import SlotPicker from "./SlotPicker";
import FinishIntervention from "./FinishIntervention";
export type Intervention = WorkspaceData["requests"][number];
export default function ConversationInterventions({ requests, professional = false, onChange }: { requests: Intervention[]; professional?: boolean; onChange?: () => void }) {
  return <div className="flow-interventions">{requests.filter((r) => r.kind !== "MESSAGE").map((r) => <InterventionCard key={r.id} r={r} professional={professional} onChange={onChange}/>)}</div>;
}
export function InterventionCard({ r, professional, onChange, separateProgress = false, bodyOnly = false }: { r: Intervention; bodyOnly?: boolean; separateProgress?: boolean; professional: boolean; onChange?: () => void }) {
  const [slotId, setSlotId] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  const shared = { professional, onSuccess: onChange, values: { requestId: r.id } };
  const bookingStatus = r.booking ? reservationStatus(r.status, r.booking, now) : null;
  const status = bookingStatus === "EXPIRED" ? "EXPIRED" : r.status;
  const closed = ["EXPIRED", "CANCELLED", "REJECTED", "COMPLETED", "EN_ROUTE", "IN_PROGRESS"].includes(status);
  const body = <div className="flow-intervention-body"><p className="cx-pre-wrap">{r.message}</p>{!bodyOnly && <p className="flow-note">{r.address}</p>}{bodyOnly && r.booking?.reason && <p className="flow-note">{r.booking.reason}</p>}{!bodyOnly && r.booking && <div className="flow-booking"><CalendarDays size={17}/><div><strong>{dateLabel(r.booking.startsAt)} → {dateLabel(r.booking.endsAt)}</strong><small>{statusLabels[bookingStatus || r.booking.status] || r.booking.status}</small>{r.booking.reason && <p>{r.booking.reason}</p>}</div></div>}
    {r.attachments.length > 0 && <div className="cx-attachments">{r.attachments.map((a) => <a key={a.id} href={`/api/client/fichiers/${a.id}`}><Paperclip size={13}/>{a.name}</a>)}</div>}
    {!closed && professional && <><div className="cx-actions">{r.booking?.status === "PROPOSED" && (r.status === "PRICE_ACCEPTED" || r.quotes.some(q => quoteDecision(r.status, r.booking, q, now))) && <WorkspaceForm {...shared} action="booking.confirm" label="Confirmer le créneau" />}{["PROPOSED", "ACCEPTED"].includes(r.booking?.status || "") && !r.quotes.some((q) => q.status === "ACCEPTED") && !r.quotes.some(q => quoteDecision(r.status, r.booking, q, now)) && <WorkspaceForm {...shared} action="booking.confirm" label="Valider et envoyer le prix" success="Créneau et prix envoyés au client pour confirmation."><label>Prix de l’intervention (TND)<input name="amount" type="number" min="1" max="1000000" step="0.001" required placeholder="Ex. 80"/></label></WorkspaceForm>}</div><details className="cx-details"><summary>{r.booking ? "Proposer un autre créneau" : "Proposer un créneau"}</summary><SlotPicker professionalId={r.professionalId} value={slotId} onChange={(s) => setSlotId(s?.id ?? null)}/>{slotId && <WorkspaceForm {...shared} action="booking.counter" values={{ requestId: r.id, slotId }} label="Proposer ce créneau"/>}</details>{(r.booking ? r.booking.status !== "CONFIRMED" : ["SENT", "QUOTED"].includes(r.status)) && <details className="cx-details"><summary>Refuser la demande</summary><WorkspaceForm {...shared} action="booking.reject" label="Refuser la demande" confirm="Refuser cette demande d’intervention ?"><label>Motif<input name="reason" minLength={5} maxLength={500} required/></label></WorkspaceForm></details>}</>}
    {!closed && !professional && <>{r.booking?.status === "COUNTER_PROPOSED" && <WorkspaceForm {...shared} action="booking.accept" label="Accepter ce nouveau créneau"/>}<details className="cx-details"><summary>Proposer une autre disponibilité</summary><SlotPicker professionalId={r.professionalId} value={slotId} onChange={(s) => setSlotId(s?.id ?? null)}/>{slotId && <WorkspaceForm {...shared} action="booking.propose" values={{ requestId: r.id, slotId }} label="Envoyer ce créneau"/>}</details>{r.booking && !["CANCELLED", "REJECTED"].includes(r.booking.status) && <details className="cx-details"><summary>Annuler le créneau</summary><WorkspaceForm {...shared} action="booking.cancel" label="Annuler le créneau" confirm="Annuler ce créneau ?"><label>Motif<input name="reason" minLength={5} maxLength={500} required/></label></WorkspaceForm></details>}</>}
    {r.quotes.map((q) => <section className="flow-quote" key={q.id}><div className="cx-panel-title"><strong>{money(q.amountMillimes)}</strong><span className="cx-badge">{statusLabels[q.status] || q.status}</span></div><p className="cx-pre-wrap">{q.details}</p><small>Valable jusqu’au {dateLabel(q.validUntil)}</small>{q.counterAmountMillimes && <p>Contre-proposition du client : {money(q.counterAmountMillimes)}</p>}{!professional && !closed && quoteDecision(r.status, r.booking, q, now) && <><div className="cx-actions"><WorkspaceForm {...shared} action="quote.accept" values={{ requestId: r.id, quoteId: q.id }} label={r.booking?.status === "ACCEPTED" ? "Confirmer le prix et le créneau" : "Accepter le prix seul"} confirm={`Accepter le prix de ${money(q.amountMillimes)}${r.booking?.status === "ACCEPTED" ? " et confirmer le créneau" : " sans confirmer le créneau"} ?`}/><WorkspaceForm {...shared} action="quote.reject" values={{ requestId: r.id, quoteId: q.id }} label="Refuser" className="secondary"/></div><details className="cx-details"><summary>Négocier ce prix</summary><WorkspaceForm {...shared} action="quote.counter" values={{ requestId: r.id, quoteId: q.id }} label="Envoyer mon prix"><label>Votre proposition en TND<input type="number" name="amount" min="1" max="1000000" step="0.001" required/></label></WorkspaceForm></details></>}</section>)}
    {professional && !closed && ["SENT", "QUOTED"].includes(r.status) && <details className="cx-details"><summary>{r.quotes.length ? "Envoyer un devis révisé" : "Proposer un devis"}</summary><WorkspaceForm {...shared} action="quote.propose" label="Envoyer le devis"><div className="cx-fields"><label>Montant en TND<input type="number" name="amount" min="1" max="1000000" step="0.001" required/></label><label>Valable jusqu’au<input name="validUntil" type="date" required/></label></div><label>Détail du prix<textarea name="details" minLength={5} maxLength={3000} required rows={3}/></label></WorkspaceForm></details>}
    {professional && !separateProgress && <ProfessionalProgress r={r} onChange={onChange}/>}
    {!professional && r.status === "COMPLETED" && <FinishIntervention requestId={r.id} confirmed={Boolean(r.clientConfirmedAt)} paid={r.quotes.some((q) => q.status === "ACCEPTED" && q.invoice?.status === "PAID")} testPaid={r.quotes.some((q) => q.invoice?.testPaid)}/>}
    {professional && r.status === "COMPLETED" && !r.quotes.some((q) => q.invoice?.status === "PAID" && q.invoice.testPaid) && <p className="hf-paid">{r.quotes.some((q) => q.invoice?.status === "PAID") ? "Paiement reçu · Payé" : r.clientConfirmedAt ? "Fin validée par le client · Paiement en attente" : "En attente de validation du client"}</p>}
  </div>;
  return bodyOnly ? body : <details className="flow-intervention-card" open={!closed}><summary><span>Intervention</span><strong>{r.title}</strong><span className={`cx-badge status-${status.toLowerCase()}`}>{quoteLabel(status, r.quotes[0]) ?? statusLabels[status] ?? status}</span></summary>{body}</details>;
}

export function ProfessionalProgress({ r, onChange }: { r: Intervention; onChange?: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);
  if (!["BOOKED", "EN_ROUTE", "IN_PROGRESS"].includes(r.status)) return null;
  const blocked = progressBlock(r.booking, now);
  if (blocked) return <p className="flow-note" role="status">{blocked}</p>;
  return <WorkspaceForm professional onSuccess={onChange} action="intervention.status" values={{ requestId: r.id, status: ({ BOOKED: "EN_ROUTE", EN_ROUTE: "IN_PROGRESS", IN_PROGRESS: "COMPLETED" } as Record<string, string>)[r.status] }} label={r.status === "BOOKED" ? "Je suis en route" : r.status === "EN_ROUTE" ? "Commencer l’intervention" : "Terminer l’intervention"}/>;
}
