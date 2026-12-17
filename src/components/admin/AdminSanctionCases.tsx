"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, CheckCircle2, ChevronRight, CircleAlert, ClipboardCheck, FileSearch, History, MessageSquareWarning, Scale, Star, Wallet, X } from "lucide-react";
import type { SanctionCase } from "@/app/admin/sanctions/page";
import { sanctionLabels, sanctionPenalty } from "@/lib/sanctions";
import { statusLabels } from "@/lib/client-domain";
import AdminReviewAvatar from "./AdminReviewAvatar";
import AdminAction, { type AdminField } from "./AdminAction";
import { adminDate } from "./AdminWorkspace";

type Evidence = {
  booking?: { startsAt: string; endsAt: string; status: string; reason: string | null };
  actualStart?: string | null;
  delayMinutes?: number | null;
  caveat?: string;
  requestStatus?: string;
  complaints?: { id: number; subject: string; message: string; status: string; date: string }[];
  events?: { status: string; date: string; description: string }[];
};
const decisions = {
  APPLY: ["Valider la sanction", "Sanction appliquée", "La pénalité sera appliquée au professionnel."],
  REJECT: ["Refuser", "Sanction refusée", "Le dossier sera classé sans appliquer la pénalité."],
  REVOKE: ["Annuler la sanction", "Sanction annulée", "La pénalité sera retirée. L’historique sera conservé."],
  ACCEPT_APPEAL: ["Accepter la contestation", "Contestation acceptée", "La sanction sera annulée et la pénalité retirée."],
  UPHOLD_APPEAL: ["Maintenir la sanction", "Sanction maintenue", "La contestation sera rejetée. La pénalité restera en vigueur, sans nouvelle déduction."],
};
type Decision = keyof typeof decisions;
function actions(row: SanctionCase): Decision[] {
  if (row.status === "PENDING") return ["REJECT","APPLY"];
  if (row.status !== "APPLIED") return [];
  return row.appealStatus === "OPEN" ? ["ACCEPT_APPEAL","UPHOLD_APPEAL"] : ["REVOKE"];
}

function Professional({ row }: { row: SanctionCase }) {
  const pro = row.professional;
  const name = pro.businessName || pro.name;
  return <span className="sn-pro">
    <AdminReviewAvatar userId={pro.id} name={name} hasPhoto={!!pro.profilePhotoMime} professional className="sn-avatar"/>
    <span><b>{name}</b>{pro.businessName && pro.name !== name && <small>{pro.name}</small>}</span>
  </span>;
}

function Penalty({ row }: { row: SanctionCase }) {
  const Icon = row.amountMillimes ? Wallet : Star;
  const state = row.status === "APPLIED" ? "Appliquée" : row.status === "PENDING" ? "Proposée" : "Sans effet";
  return <span className={row.amountMillimes ? "sn-amount sn-red" : "sn-amount sn-copper"}>
    <b><Icon size={14}/>{sanctionPenalty(row)}</b><small>{state} · {row.amountMillimes ? "Solde" : "Note"}</small>
  </span>;
}

function Status({ row }: { row: SanctionCase }) {
  return <span className="sn-status">
    <span className={`sn-badge sn-${row.status.toLowerCase()}`}>{sanctionLabels[row.status]}</span>
    {row.appealStatus !== "NONE" && <small>{row.appealStatus === "OPEN" ? "Contestation ouverte" : sanctionLabels[row.appealStatus]}</small>}
  </span>;
}

function CaseDrawer({ row, close, done }: { row: SanctionCase; close: () => void; done: (text: string) => void }) {
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => { drawer.current?.showModal(); }, []);
  const evidence = (row.evidence ?? {}) as Evidence;
  const booking = evidence.booking;
  const available = actions(row);
  const name = row.professional.businessName || row.professional.name;
  const reason: AdminField = { name: "reason", label: "Motif détaillé de la décision (10 à 2 000 caractères)", type: "textarea", min: 10, max: 2000 };
  const reviewed: AdminField = { name: "reviewed", label: "Examen des preuves", type: "select", options: [
    { value: "", label: "Sélectionnez une confirmation" },
    { value: "YES", label: "J’ai vérifié les preuves et les justificatifs" },
  ] };
  return <dialog ref={drawer} className="sn-drawer" aria-labelledby="sn-title"
    onClose={e => { if (e.target === e.currentTarget) close(); }}
    onClick={e => { if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) drawer.current?.close(); }}>
    <header><Scale size={20}/><h2 id="sn-title">Dossier de sanction</h2>
      <button className="sn-btn" aria-label="Fermer le dossier" onClick={() => drawer.current?.close()}><X size={18}/></button>
    </header>
    <div className="sn-body">
      <section>
        <div className="sn-between"><Link href={`/admin/utilisateurs/${row.professional.id}`}><Professional row={row}/></Link><Status row={row}/></div>
        <h3>{sanctionLabels[row.ruleId]}</h3><p>{row.reason}</p>
        <div className="sn-between"><Penalty row={row}/><small>Incident du {adminDate(row.incidentAt)}</small></div>
      </section>
      {row.appealStatus !== "NONE" && <section className="sn-appeal">
        <h3>Contestation · {sanctionLabels[row.appealStatus]}</h3>
        {row.appealAt && <small>{adminDate(row.appealAt)}</small>}
        {row.appealText && <p>{row.appealText}</p>}
        {row.appealResolution && <p><b>Réponse</b><br/>{row.appealResolution}</p>}
      </section>}
      <section>
        <h3>Intervention et justificatifs</h3>
        <Link href={`/admin/demandes/${row.requestId}`}>INT-{row.requestId} · {row.request.title} <ArrowUpRight size={14}/></Link>
        {evidence.requestStatus && <p>{statusLabels[evidence.requestStatus] ?? evidence.requestStatus}</p>}
        {booking && <>
          <p><b>Rendez-vous · {statusLabels[booking.status] ?? booking.status}</b><br/>{adminDate(booking.startsAt)} → {adminDate(booking.endsAt)}</p>
          {booking.reason && <p><b>Motif enregistré</b><br/>{booking.reason}</p>}
        </>}
        <p>{evidence.actualStart ? `Début enregistré le ${adminDate(evidence.actualStart)}` : "Aucun début enregistré"}
          {evidence.delayMinutes != null && ` · Écart de ${evidence.delayMinutes} min`}</p>
        {evidence.events?.map((event, i) => <p key={i}><small>{adminDate(event.date)} · {statusLabels[event.status] ?? event.status}</small><br/>{event.description}</p>)}
        {evidence.complaints?.map(c => <div className="sn-proof" key={c.id}>
          <Link href={`/admin/reclamations/${c.id}`}>Réclamation · {c.subject} <ArrowUpRight size={13}/></Link>
          <small>{adminDate(c.date)} · {statusLabels[c.status] ?? c.status}</small><p>{c.message}</p>
        </div>)}
        {evidence.caveat && <p className="sn-warning"><CircleAlert size={16}/>{evidence.caveat}</p>}
      </section>
      <section><h3>Historique du dossier</h3>
        {row.decisionReason && <p><b>Motif de décision</b><br/>{row.decisionReason}</p>}
        <ol>
          <li>Ouverture du dossier<small>{adminDate(row.createdAt)}</small></li>
          {row.history.map(event => <li key={event.id}>
            <b>{event.action === "APPEAL" ? "Contestation déposée" : decisions[event.action as Decision]?.[1] ?? event.action}</b>
            <small>{adminDate(event.createdAt)} · {event.actorName}</small><p>{event.reason}</p>
          </li>)}
        </ol>
      </section>
    </div>
    {!!available.length && <footer key={available.join("-")}>{available.map(action => {
      const [label, outcome, effect] = decisions[action];
      const summary = [name, row.request.title, sanctionLabels[row.ruleId], sanctionPenalty(row)].join(" · ");
      const caution = action === "APPLY" ? " Une absence de suivi ne prouve pas à elle seule une faute." : "";
      return <AdminAction key={action} label={label} endpoint={`/api/admin/sanctions/${row.id}`} payload={{ action }}
        danger={action === "APPLY" || action === "UPHOLD_APPEAL"}
        description={`${summary}\n${effect}${caution}`}
        fields={action === "APPLY" ? [reviewed, reason] : [reason]}
        onSuccess={() => { drawer.current?.close(); done(`${outcome} · ${name} · INT-${row.requestId}`); }}/>;
    })}</footer>}
  </dialog>;
}

export default function AdminSanctionCases({ rows, tab, filtered }: { rows: SanctionCase[]; tab: string; filtered: boolean }) {
  const [id, setId] = useState("");
  const [feedback, setFeedback] = useState("");
  const selected = rows.find(row => row.id === id);
  const Icon = filtered ? FileSearch : tab === "appeals" ? MessageSquareWarning : tab === "history" ? History : ClipboardCheck;
  return <>
    {feedback && <div className="sn-feedback" role="status"><CheckCircle2 size={17}/>{feedback}
      <button aria-label="Masquer la confirmation" className="sn-btn" onClick={() => setFeedback("")}><X size={14}/></button></div>}
    {!rows.length ? <div className="sn-empty">
      <i><Icon size={33} strokeWidth={1.5}/></i>
      <h2>{filtered ? "Aucun dossier correspondant" : tab === "pending" ? "Aucun incident à examiner" : tab === "appeals" ? "Aucune contestation" : "Aucune décision enregistrée"}</h2>
      {filtered ? <Link className="sn-btn" href={`?tab=${tab}`} prefetch={false}>Effacer les filtres</Link>
        : <p>{tab === "pending" ? "Les incidents détectés apparaîtront ici pour validation." : tab === "appeals" ? "Les contestations déposées par les professionnels apparaîtront ici." : "Les décisions prises sur les incidents apparaîtront ici."}</p>}
    </div> : <ul className="sn-list">{rows.map(row =>
      <li key={row.id}>
        <button className="sn-case" aria-haspopup="dialog" onClick={() => { setFeedback(""); setId(row.id); }}>
          <Professional row={row}/>
          <span className="sn-context"><b>{sanctionLabels[row.ruleId]}</b>
            <small>{tab === "appeals" && row.appealText ? row.appealText : row.reason}</small>
            <span>INT-{row.requestId} · {row.request.title}</span>
          </span>
          <Penalty row={row}/>
          <span className="sn-date">{tab === "appeals" && row.appealAt ? "Contestation" : "Incident"}<small>{adminDate(tab === "appeals" && row.appealAt ? row.appealAt : row.incidentAt)}</small></span>
          <Status row={row}/><ChevronRight size={17}/>
        </button>
      </li>)}</ul>}
    {selected && <CaseDrawer key={selected.id} row={selected} close={() => setId("")}
      done={text => { setId(""); setFeedback(text); }}/>}
  </>;
}
