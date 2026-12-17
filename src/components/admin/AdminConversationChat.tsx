"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeftRight, ArrowUpRight, CalendarDays, FileText, FolderOpen, MessagesSquare, X, LockKeyhole, RefreshCw, Paperclip, MapPin, LoaderCircle } from "lucide-react";
import type { AdminConversationAccess, AdminConversationSummary } from "@/lib/admin-messaging";
import { formatBookingChatText, bookingRangeLabel } from "@/lib/booking-message";
import { formatInterventionStatusMessage } from "@/lib/intervention-status-message";
import { money, statusLabels } from "@/lib/client-domain";
import AdminReviewAvatar from "./AdminReviewAvatar";

const day = (value: string) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Tunis" }).format(new Date(value));
const clock = (value: string) => new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" }).format(new Date(value));
const readable = (value: string) => formatBookingChatText(formatInterventionStatusMessage(value).replace(/^Intervention\s*#\d+\s*[·?]\s*/, "").replace("Le rendez-vous sera confirmé après accord sur le devis.", "").trim());

async function fetchConversation(id: number, before?: number, signal?: AbortSignal): Promise<AdminConversationAccess> {
  const response = await fetch(`/api/admin/conversations/${id}/access`, { method: "POST", cache: "no-store", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(before ? { before } : {}) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "La consultation est indisponible.");
  return data;
}

export default function AdminConversationChat({ conversation, back, onPreview }: { conversation: AdminConversationSummary; back: ReactNode; onPreview: (id: number, preview: string) => void }) {
  const [result, setResult] = useState<AdminConversationAccess | null>(null);
  const [grants, setGrants] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const scrollRestore = useRef<number | null>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const { client, professional: pro } = conversation;
  const proName = pro.businessName || pro.name;

  useEffect(() => {
    if (!result) return;
    const last = result.messages.at(-1);
    const preview = last?.text ? readable(last.text) : last?.quote ? "Devis"
      : last?.attachments.length ? last.attachments[0].name
      : last && last.latitude !== null ? "Localisation partagée" : readable(result.initialMessage || "");
    onPreview(conversation.id, preview);
  }, [conversation.id, result, onPreview]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchConversation(conversation.id, undefined, controller.signal).then(access => {
      if (controller.signal.aborted) return;
      setGrants(Object.fromEntries(access.messages.map(message => [message.id, access.accessId])));
      setResult(access);
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "La consultation est indisponible.");
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false);
    });
    return () => controller.abort();
  }, [conversation.id]);

  useLayoutEffect(() => {
    if (!viewport.current || !result) return;
    viewport.current.scrollTop = scrollRestore.current === null ? viewport.current.scrollHeight : viewport.current.scrollHeight - scrollRestore.current;
    scrollRestore.current = null;
  }, [result]);

  async function consult(before?: number) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const access = await fetchConversation(conversation.id, before);
      const batchGrants = Object.fromEntries(access.messages.map(message => [message.id, access.accessId]));
      scrollRestore.current = before && viewport.current ? viewport.current.scrollHeight - viewport.current.scrollTop : null;
      setGrants(previous => before ? { ...previous, ...batchGrants } : batchGrants);
      setResult(previous => before && previous ? { ...access, initialMessage: previous.initialMessage, messages: [...access.messages, ...previous.messages] } : access);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "La consultation est indisponible."); }
    finally { setBusy(false); }
  }

  function avatar(professional: boolean) {
    const participant = professional ? pro : client;
    return <AdminReviewAvatar userId={participant.id} name={professional ? proName : client.name}
      hasPhoto={!!participant.profilePhotoMime} professional={professional}/>;
  }

  return <section className="am-thread" aria-label="Conversation en lecture seule">
    <header className="am-heading">
      {back}
      <div className="am-people">
        <div>{avatar(false)}<div><strong title={client.name}>{client.name}</strong><span>Client</span></div></div>
        <ArrowLeftRight size={16}/>
        <div>{avatar(true)}<div><strong title={proName}>{proName}</strong><span>Professionnel</span></div></div>
      </div>
      {result && <>
        <button title="Actualiser les échanges" aria-label="Actualiser les échanges" disabled={busy} onClick={() => void consult()}>
          <RefreshCw size={16} className={busy ? "am-spin" : ""}/>
        </button>
        <button className="am-folder" title="Interventions et devis" aria-label="Interventions et devis" aria-haspopup="dialog"
          onClick={() => panel.current?.showModal()}>
          <FolderOpen size={17}/><span>Dossier</span>{result.interventions.length}
        </button>
      </>}
    </header>
    {error && <p className="am-error" role="alert">{error}</p>}
    <div className="am-messages" ref={viewport} aria-busy={busy} tabIndex={0} role="region" aria-label="Historique des messages">
      {!result ? busy ? <div className="am-skeleton" role="status">
        <span className="sr-only">Chargement de la conversation</span><i/><i/><i/><i/>
      </div> : <div className="am-empty">
        <h2>Historique indisponible</h2><button onClick={() => void consult()}>Réessayer</button>
      </div> : <>
        {result.nextBefore && <button className="am-older" disabled={busy} onClick={() => void consult(result.nextBefore!)}>
          {busy && <LoaderCircle size={15} className="am-spin"/>}Charger les messages précédents
        </button>}
        {result.initialMessage && !result.nextBefore && <div className="am-initial">
          <span>Début de la conversation</span><p dir="auto">{readable(result.initialMessage)}</p>
        </div>}
        {!result.messages.length && !result.initialMessage && <div className="am-empty">
          <MessagesSquare size={32}/><h2>Aucun message pour le moment</h2><p>{conversation.title}</p>
        </div>}
        {result.messages.map((message, index) => {
          const professional = message.senderId === pro.id;
          const previous = result.messages[index - 1];
          const newDay = !previous || day(previous.createdAt) !== day(message.createdAt);
          const grouped = !newDay && previous.senderId === message.senderId &&
            Date.parse(message.createdAt) - Date.parse(previous.createdAt) < 300000;
          const { quote, latitude, longitude } = message;
          return <div key={message.id} className={grouped ? "am-grouped" : "am-row"}>
            {newDay && <div className="am-day">{day(message.createdAt)}</div>}
            <article className={professional ? "am-pro" : "am-client"}>
              {!grouped && avatar(professional)}
              <div className="am-bubble">
                {!grouped && <strong>{message.sender}</strong>}
                {message.text && <p dir="auto">{readable(message.text)}</p>}
                {quote && <div className="am-quote">
                  <FileText size={17}/><b>Devis · {money(quote.amountMillimes)}</b>
                  <span>{statusLabels[quote.status] ?? quote.status}</span>
                  {quote.request.booking && <span>{bookingRangeLabel(new Date(quote.request.booking.startsAt), new Date(quote.request.booking.endsAt))}</span>}
                </div>}
                {latitude !== null && longitude !== null && <a className="am-resource"
                  href={`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`}
                  target="_blank" rel="noreferrer"><MapPin size={18}/>Localisation partagée<ArrowUpRight size={15}/></a>}
                {message.attachments.map(file => {
                  const url = `/api/admin/conversations/${conversation.id}/attachments/${file.id}?access=${grants[message.id]}`;
                  const photo = ["image/jpeg", "image/png", "image/webp"].includes(file.mime);
                  return <a key={file.id} className="am-resource" href={url} target="_blank" rel="noreferrer">
                    {photo ? <Image src={url} alt={file.name} width={290} height={200} unoptimized/> : <Paperclip size={17}/>}
                    <span>{file.name}</span><small>{Math.max(1, Math.round(file.size / 1024))} Ko</small><ArrowUpRight size={14}/>
                  </a>;
                })}
                <time dateTime={message.createdAt}>{clock(message.createdAt)}</time>
              </div>
            </article>
          </div>;
        })}
      </>}
    </div>
    <footer className="am-note"><LockKeyhole size={13}/>Lecture seule · Consultation journalisée</footer>
    {result && <dialog className="am-panel" ref={panel} aria-labelledby="am-panel-title">
      <header>
        <FolderOpen size={19}/><h2 id="am-panel-title">Interventions et devis</h2>
        <button aria-label="Fermer le dossier" onClick={() => panel.current?.close()}><X size={18}/></button>
      </header>
      <p>{conversation.title}</p>
      {!result.interventions.length && <div className="am-empty"><FileText size={30}/>Aucune intervention associée</div>}
      {result.interventions.map(item => <article key={item.id}>
        <small>{item.category} · N° {item.id}</small>
        <Link href={`/admin/demandes/${item.id}`} prefetch={false}>{item.title}<ArrowUpRight size={16}/></Link>
        <span>{statusLabels[item.status] ?? item.status}</span>
        {item.booking && <p><CalendarDays size={15}/>{bookingRangeLabel(new Date(item.booking.startsAt), new Date(item.booking.endsAt))}</p>}
        {item.quotes.map(quote => <div key={quote.id}>
          <b>Devis n° {quote.id}</b><strong>{money(quote.amountMillimes)}</strong>
          <small>{statusLabels[quote.status] ?? quote.status}</small>
          {quote.details && <details><summary>Détails du devis</summary><p dir="auto">{quote.details}</p></details>}
        </div>)}
      </article>)}
    </dialog>}
  </section>;
}
