"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Check, CheckCheck, ChevronDown, FileText, LoaderCircle, Search, MapPin, Paperclip, Send, MessageSquare, X } from "lucide-react";
import type { WorkspaceData } from "@/app/lib/client-workspace";
import type { ChatMessage } from "@/lib/chat-types";
import { chatCommand, getChatSocket, retainChatSocket, uploadChatAttachment } from "@/lib/chat-socket";
import { dateLabel } from "@/lib/client-domain";
import { formatBookingChatText } from "@/lib/booking-message";
import { formatInterventionStatusMessage } from "@/lib/intervention-status-message";
import InterventionComposer from "./InterventionComposer";
import ConversationInterventions from "./ConversationInterventions";
import ChatBookingOffer from "./ChatBookingOffer";

import { tunisDay, tunisTime } from "@/lib/availability";
import styles from "./RealtimeChat.module.css";

type Thread = WorkspaceData["requests"][number] & { client?: { name: string } };
const merge = (old: ChatMessage[], next: ChatMessage[]) => Array.from(new Map([...old, ...next].map((m) => [m.id, m])).values()).sort((a, b) => a.id - b.id);
const dayLabel = new Intl.DateTimeFormat("fr-TN", { dateStyle: "long", timeZone: "Africa/Tunis" });
const shortDay = new Intl.DateTimeFormat("fr-TN", { day: "numeric", month: "short", timeZone: "Africa/Tunis" });
const messageText = (m: Pick<ChatMessage, "text">) => formatBookingChatText(formatInterventionStatusMessage(m.text).replace(/^Intervention\s*#\d+\s*[\u00b7?]\s*/, "").replace("Le rendez-vous sera confirm\u00e9 apr\u00e8s accord sur le devis.", "").trim());
const searchable = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr");

function Avatar({ thread, name, professional, photo }: { photo?: string; thread: Thread; name: string; professional: boolean }) {
  return <span className={styles.avatar} aria-hidden="true">
    {professional ? name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase() : name.trim()[0]?.toUpperCase()}
    {professional && photo && <span style={{ backgroundImage: `url(${photo})` }}/>}
    {!professional && thread.professional.profilePhotoMime && <span style={{ backgroundImage: `url(/api/client/professionnels/${thread.professionalId}/photo)` }}/>}
  </span>;
}

type Preview = Pick<ChatMessage, "id" | "text" | "createdAt" | "senderId" | "readAt">;
type PreviewMessage = Preview & {
  requestId: number; latitude: number | null; attachments: { name: string }[]; quote: { id: number } | null;
};
function remember(previous: Record<number, Preview>, m: PreviewMessage) {
  const last = previous[m.requestId];
  if (last && last.id > m.id) return previous;
  const text = messageText(m) || m.attachments[0]?.name || (m.quote ? "Devis" : m.latitude !== null ? "Position partagée" : "Message");
  return { ...previous, [m.requestId]: { id: m.id, senderId: m.senderId, createdAt: m.createdAt, text,
    readAt: m.readAt || (last?.id === m.id ? last.readAt : null) } };
}

export default function RealtimeChat({ requests, selected, professional = false, address = "", photos, initialMessages }: { photos?: Record<number, string>; initialMessages?: PreviewMessage[]; requests: Thread[]; selected?: number; professional?: boolean; address?: string }) {
  const conversations = Array.from(new Map(requests.filter((r) => r.kind === "MESSAGE" || !r.conversationId).map((r) => [r.id, r])).values());
  const selectedThread = requests.find((r) => r.id === selected)?.conversationId ?? selected;
  const [activeId, setActiveId] = useState(selectedThread || conversations[0]?.id);
  const [query, setQuery] = useState("");
  const [previews, setPreviews] = useState<Record<number, Preview>>(() => initialMessages?.reduce<Record<number, Preview>>(remember, {}) ?? {});
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [interventions, setInterventions] = useState<WorkspaceData["requests"]>([]);
  const [actorId, setActorId] = useState(0);
  const [text, setText] = useState(""); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(""); const [loading, setLoading] = useState(false);
  const [connected, setConnected] = useState(false); const [online, setOnline] = useState(false); const [typing, setTyping] = useState(false);
  const [file, setFile] = useState<File | null>(null); const [preview, setPreview] = useState("");
  const [mobileOpen, setMobileOpen] = useState(Boolean(selected));
  const viewport = useRef<HTMLDivElement>(null);
  const activeRef = useRef(activeId); activeRef.current = activeId;
  const liveMessages = useRef(messages); liveMessages.current = messages;
  const typingAt = useRef(0); const pending = useRef<{ signature: string; nonce: string } | null>(null);
  const firstScroll = useRef(true);
  const active = conversations.find((r) => r.id === activeId);
  const name = (r: Thread) => professional ? r.client?.name || "Client HomeFix" : r.professional.businessName || r.professional.name;
  useEffect(() => { if (selectedThread) { setActiveId(selectedThread); setMobileOpen(true); } }, [selectedThread]);
  useEffect(() => { if (!file) { setPreview(""); return; } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
  const reload = useCallback(async () => {
    if (!activeId) return;
    try {
      let cursor = 0; const all: ChatMessage[] = [];
      while (true) {
        const response = await fetch(`/api/client/conversations/${activeId}?after=${cursor}`, { cache: "no-store" });
        const data = await response.json(); if (!response.ok) throw new Error(data.error);
        if (activeRef.current !== activeId) return;
        all.push(...data.messages); setActorId(data.actorId);
        if (!cursor) setInterventions(data.interventions || []);
        if (data.messages.length < 100) break;
        cursor = data.messages[data.messages.length - 1].id;
      }
      const latest = all.at(-1);
      if (latest) setPreviews(old => remember(old, latest));
      // Keep messages that arrived while the history was being fetched.
      setMessages((old) => merge(old, all)); setError("");
    } catch (e) { if (activeRef.current === activeId) setError(e instanceof Error ? e.message : "Historique indisponible."); }
    finally { if (activeRef.current === activeId) setLoading(false); }
  }, [activeId]);
  useEffect(() => {
    firstScroll.current = true;
    setMessages([]); setInterventions([]); setText(""); setFile(null); setLoading(Boolean(activeId)); setTyping(false); setOnline(false);
    if (!activeId) return;
    const socket = getChatSocket(); let disposed = false; let typingTimer: ReturnType<typeof setTimeout>;
    const open = async () => {
      setConnected(true);
      try {
        const result = await chatCommand<{ online: boolean; actorId: number }>("chat:open", { requestId: activeId });
        if (disposed) return; setOnline(result.online); setActorId(result.actorId); await reload();
      } catch (e) { if (!disposed) setError(e instanceof Error ? e.message : "Conversation indisponible."); }
    };
    const receive = (m: ChatMessage) => { setPreviews(old => remember(old, m)); if (m.requestId === activeId) { setMessages((old) => merge(old, [m])); if (m.quote) void reload(); } };
    const updated = (m: ChatMessage) => { receive(m); if (m.requestId === activeId) void reload(); };
    const receipts = (data: { requestId: number; messages: Pick<ChatMessage, "id" | "deliveredAt" | "readAt">[] }) => {
      setPreviews(old => {
        const last = old[data.requestId];
        const readAt = last && data.messages.find(m => m.id === last.id)?.readAt;
        return readAt ? { ...old, [data.requestId]: { ...last, readAt } } : old;
      });
      if (data.requestId === activeId) setMessages((old) => old.map((m) => ({ ...m, ...data.messages.find((r) => r.id === m.id) })));
    };
    const presence = (data: { online: boolean }) => setOnline(data.online);
    const writing = (data: { requestId: number; typing: boolean }) => { if (data.requestId !== activeId) return; setTyping(data.typing); clearTimeout(typingTimer); typingTimer = setTimeout(() => setTyping(false), 3000); };
    const workflowUpdated = () => { void reload(); };
    const disconnect = () => { setConnected(false); setOnline(false); setTyping(false); };
    socket.on("connect", open); socket.on("disconnect", disconnect); socket.on("chat:message", receive); socket.on("chat:message-updated", updated); socket.on("intervention:updated", workflowUpdated); socket.on("chat:receipts", receipts); socket.on("chat:presence", presence); socket.on("chat:typing", writing);
    const release = retainChatSocket(socket);
    if (socket.connected) void open(); else void reload();
    return () => { release(); disposed = true; clearTimeout(typingTimer); socket.off("connect", open); socket.off("disconnect", disconnect); socket.off("chat:message", receive); socket.off("chat:message-updated", updated); socket.off("intervention:updated", workflowUpdated); socket.off("chat:receipts", receipts); socket.off("chat:presence", presence); socket.off("chat:typing", writing); if (socket.connected) { void chatCommand("chat:typing", { requestId: activeId, typing: false }).catch(() => {}); void chatCommand("chat:close", {}).catch(() => {}); } };
  }, [activeId, reload]);
  useEffect(() => {
    if (!activeId || !actorId || !connected) return;
    const acknowledge = () => {
      const incoming = liveMessages.current.filter((m) => m.senderId !== actorId);
      const delivered = incoming.filter((m) => !m.deliveredAt).map((m) => m.id);
      for (let i = 0; i < delivered.length; i += 200) void chatCommand("chat:delivered", { requestId: activeId, ids: delivered.slice(i, i + 200) }).catch(() => {});
      if (document.visibilityState !== "visible" || !document.hasFocus() || !viewport.current?.getClientRects().length) return;
      const unread = incoming.filter((m) => !m.readAt).map((m) => m.id);
      for (let i = 0; i < unread.length; i += 200) void chatCommand("chat:read", { requestId: activeId, ids: unread.slice(i, i + 200) }).catch(() => {});
    };
    acknowledge(); document.addEventListener("visibilitychange", acknowledge); window.addEventListener("focus", acknowledge);
    return () => { document.removeEventListener("visibilitychange", acknowledge); window.removeEventListener("focus", acknowledge); };
  }, [activeId, actorId, connected, messages, mobileOpen]);
  useEffect(() => { const box = viewport.current; if (messages.length && (firstScroll.current || !box || box.scrollHeight - box.scrollTop - box.clientHeight < 350 || messages.at(-1)?.senderId === actorId)) { box?.scrollTo({ top: box.scrollHeight, behavior: firstScroll.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }); firstScroll.current = false; } }, [messages.length, loading, actorId]);
  async function send(gps?: { latitude: number; longitude: number }) {
    if (!activeId || busy) return;
    setBusy(true); setError(""); const requestId = activeId;
    try {
      const value = gps ? "Position exacte de l’intervention" : text.trim();
      const signature = JSON.stringify({ requestId, value, gps, file: file ? [file.name, file.size, file.lastModified] : null });
      if (pending.current?.signature !== signature) pending.current = { signature, nonce: crypto.randomUUID() };
      if (file && !gps) {
        const form = new FormData(); form.set("requestId", String(requestId)); form.set("file", file); form.set("chat", "true"); form.set("nonce", pending.current.nonce); form.set("text", value);
        const response = await uploadChatAttachment(form); const result = await response.json(); if (!response.ok) throw new Error(result.error);
        if (activeRef.current === requestId) { setFile(null); setText(""); }
      } else {
        const message = await chatCommand<ChatMessage>("chat:send", { requestId, nonce: pending.current.nonce, text: value, ...gps });
        setPreviews(old => remember(old, message));
        if (activeRef.current === requestId) { setMessages((old) => merge(old, [message])); if (!gps) setText(""); }
      }
      pending.current = null;
      void chatCommand("chat:typing", { requestId, typing: false }).catch(() => {});
    } catch (e) { setError(e instanceof Error ? e.message : "Envoi non confirmé. Réessayez : aucun doublon ne sera créé."); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    if (mobileOpen && viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [mobileOpen]);

  if (!conversations.length) return <section className={styles.empty}>
    <MessageSquare size={32}/><h2>Le premier échange commence ici.</h2>
    <p>{professional ? "Vos échanges avec les clients apparaîtront ici." : "Contactez un professionnel pour démarrer une conversation privée."}</p>
    {!professional && <Link href="/dashboard/professionnels" className="cx-btn">Trouver un professionnel</Link>}
  </section>;

  const search = searchable(query.trim());
  const today = tunisDay(new Date());
  const visible = conversations.filter(r => searchable([name(r), r.title, r.message, previews[r.id]?.text,
    professional ? "" : r.professional.specialty].join(" ")).includes(search));

  if (professional) visible.sort((a, b) =>
    Date.parse(previews[b.id]?.createdAt ?? b.createdAt) - Date.parse(previews[a.id]?.createdAt ?? a.createdAt));
  return <div className={styles.workspace} data-professional={professional || undefined} data-open={mobileOpen}>
    <aside className={styles.inbox}>
      <div className={styles.listTitle}>{professional ? <h1><MessageSquare size={19}/>Messagerie</h1> : <h2>Conversations</h2>}<span>{visible.length}</span></div>
      <label className={styles.search}><Search size={16}/>
        <input type="search" aria-label="Rechercher une conversation" placeholder="Rechercher…" value={query} onChange={e => setQuery(e.target.value)}/>
      </label>
      <div className={styles.threads}>
        {!visible.length && <div className={styles.notice}>Aucune conversation trouvée.
          <button onClick={() => setQuery("")}>Effacer la recherche</button>
        </div>}
        {visible.map(r => {
          const last = previews[r.id];
          const unread = last && !last.readAt && last.senderId === (professional ? r.clientId : r.professionalId);
          const initial = r.kind !== "MESSAGE" && r.message;
          const date = last?.createdAt || (initial || professional ? r.createdAt : null);
          return <button key={r.id} data-online={professional && connected && r.id === activeId ? online : undefined} aria-current={r.id === activeId} onClick={() => { setActiveId(r.id); setMobileOpen(true); }}>
            <Avatar photo={photos?.[r.clientId]} thread={r} name={name(r)} professional={professional}/>
            <span className={styles.summary}>
              <strong>{name(r)}</strong>
              {date && <time dateTime={date} title={dateLabel(date)}>{tunisDay(date) === today ? tunisTime(date) : shortDay.format(new Date(date))}</time>}
              <small>{last ? (last.senderId === (professional ? r.professionalId : actorId) ? "Vous · " : "") + last.text : initial || (!professional && r.professional.specialty) || "Conversation privée"}</small>
              {unread && <span className={styles.unread} role="img" aria-label="Message non lu"/>}
            </span>
          </button>;
        })}
      </div>
    </aside>
    <section className={styles.main}>
      <header className={styles.head}>
        <button className={styles.back} onClick={() => setMobileOpen(false)} aria-label="Retour aux conversations"><ArrowLeft size={20}/></button>
        {active && <Avatar photo={photos?.[active.clientId]} thread={active} name={name(active)} professional={professional}/>}
        <div><h2>{active ? name(active) : "Conversation"}</h2>
          <p><i data-online={connected && online}/>{connected ? online ? "En ligne" : "Hors ligne" : "Reconnexion en cours…"}</p>
        </div>
        {!professional && active && <Link href={`/dashboard/professionnels/${active.professionalId}`} aria-label="Voir le profil"><span>Voir le profil</span><ArrowUpRight size={17}/></Link>}
      </header>
      <div className={styles.tools} key={professional ? activeId : undefined}>
        {!professional && active && <InterventionComposer key={activeId} professionalId={active.professionalId} conversationId={activeId} address={address} onCreated={() => void reload()}/>}
        <details className={styles.projects}>
          <summary><FileText size={15}/>Interventions et devis ({interventions.length})<ChevronDown size={14}/></summary>
          {interventions.length ? <ConversationInterventions requests={interventions} professional={professional} onChange={() => void reload()}/> :
            <p>{loading ? "Chargement…" : "Aucune intervention liée à cette conversation."}</p>}
        </details>
      </div>
      <div key={professional ? "messages-" + activeId : undefined} ref={viewport} className={styles.messages} aria-live="polite" aria-busy={loading}>
        {active?.message && <div className={styles.context}><small>Demande initiale</small><p>{active.message}</p></div>}
        {loading && <div role="status" className={styles.notice}><LoaderCircle className="cx-spin" size={20}/>Chargement de la conversation…</div>}
        {!loading && !messages.length && !error && <div className={styles.notice}><MessageSquare size={26}/>
          {professional ? "Échangez avec votre client ou envoyez une photo." : "Présentez votre problème, ajoutez une photo et échangez directement."}
        </div>}
        {messages.map((m, index) => {
          const mine = m.senderId === actorId;
          const day = tunisDay(m.createdAt);
          const receipt = m.readAt ? "Lu" : m.deliveredAt ? "Délivré" : "Envoyé";
          const body = messageText(m);
          return <div className={styles.row} key={m.id}>
            {(!index || tunisDay(messages[index - 1].createdAt) !== day) &&
              <time className={styles.day} dateTime={day}>{day === today ? "Aujourd’hui" : dayLabel.format(new Date(m.createdAt))}</time>}
            <article className={styles.bubble} data-mine={mine}>
              {body && <p>{body}</p>}
              {m.quote && <ChatBookingOffer quote={m.quote} professional={professional} onChange={() => void reload()}/>}
              {m.latitude !== null && m.longitude !== null && <div className={styles.location}>
                <iframe title="Position partagée" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" src={`https://www.openstreetmap.org/export/embed.html?bbox=${m.longitude - .003},${m.latitude - .002},${m.longitude + .003},${m.latitude + .002}&layer=mapnik&marker=${m.latitude},${m.longitude}`}/>
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${m.latitude},${m.longitude}`)}`} target="_blank" rel="noreferrer">
                  <MapPin size={17}/><span>Ouvrir la carte<strong>{m.latitude.toFixed(6)}, {m.longitude.toFixed(6)}</strong></span><ArrowUpRight size={16}/>
                </a>
              </div>}
              {m.attachments.map(f => <a className={styles.attachment} key={f.id} href={`/api/client/fichiers/${f.id}`} target="_blank" rel="noreferrer">
                {f.mime.startsWith("image/") ? <img src={`/api/client/fichiers/${f.id}`} alt={f.name} loading="lazy"/> : <Paperclip size={16}/>}
                <span>{f.name}{professional && <small>{Math.ceil(f.size / 1024)} Ko <ArrowUpRight size={13}/></small>}</span>
              </a>)}
              <small className={styles.stamp}>
                <time dateTime={m.createdAt} title={dateLabel(m.createdAt)}>{tunisTime(m.createdAt)}</time>
                {mine && <span data-read={Boolean(m.readAt)} title={receipt} aria-label={receipt} role="img">
                  {m.deliveredAt || m.readAt ? <CheckCheck size={15}/> : <Check size={15}/>}
                </span>}
              </small>
            </article>
          </div>;
        })}
      </div>
      <div className={styles.typing} role="status">{typing && <><i/><i/><i/>En train d’écrire…</>}</div>
      {error && <p className="cx-feedback is-error" role="alert">{error}</p>}
      {file && <div className="rt-preview">{preview && <img src={preview} alt="Aperçu de la photo à envoyer"/>}
        <span>{file.name}<small>{(file.size / 1024 / 1024).toFixed(1)} Mo</small></span>
        <button type="button" aria-label="Retirer la photo" disabled={busy} onClick={() => setFile(null)}><X size={18}/></button>
      </div>}
      <form aria-busy={professional ? busy : undefined} className={styles.compose} onSubmit={(e) => { e.preventDefault(); if (text.trim() || file) void send(); }}><label className={styles.fileButton} title="Ajouter une photo"><Paperclip size={19}/><input type="file" aria-label="Ajouter une photo" accept="image/jpeg,image/png,image/webp" disabled={busy || !connected} onChange={(e) => { const chosen = e.target.files?.[0]; e.target.value = ""; if (!chosen) return; if (chosen.size > 8 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(chosen.type)) { setError("Choisissez une photo JPEG, PNG ou WebP de 8 Mo maximum."); return; } setFile(chosen); setError(""); }}/></label>
        {!professional && <button type="button" aria-label="Partager ma position exacte" title="Partager volontairement ma position" disabled={busy || !connected} onClick={() => { if (!navigator.geolocation) { setError("Géolocalisation indisponible."); return; } if (!window.confirm("Partager votre position GPS exacte avec ce professionnel ? La carte utilisera OpenStreetMap pour l’afficher.")) return; setBusy(true); navigator.geolocation.getCurrentPosition((position) => { setBusy(false); void send({ latitude: position.coords.latitude, longitude: position.coords.longitude }); }, () => { setBusy(false); setError("Position inaccessible. Vérifiez l’autorisation GPS du navigateur."); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }); }}><MapPin size={19}/></button>}
        <input aria-label="Votre message" placeholder="Écrivez votre message…" maxLength={3000} value={text} disabled={busy} onChange={(e) => { setText(e.target.value); if (activeId && connected && Date.now() - typingAt.current > 1000) { typingAt.current = Date.now(); void chatCommand("chat:typing", { requestId: activeId, typing: Boolean(e.target.value) }).catch(() => {}); } }}/><button className={styles.send} disabled={busy || !connected || (!text.trim() && !file)} type="submit" aria-label="Envoyer le message">{busy ? <LoaderCircle size={18} className="cx-spin"/> : <Send size={18}/>}</button></form>
    </section></div>;
}
