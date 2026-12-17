"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Search, MessagesSquare, UserRound, BriefcaseBusiness } from "lucide-react";
import type { AdminConversationSummary } from "@/lib/admin-messaging";
import AdminAutoFiltersForm from "./AdminAutoFiltersForm";
import AdminReviewAvatar from "./AdminReviewAvatar";
import AdminConversationChat from "./AdminConversationChat";

const date = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Africa/Tunis" });
const compact = () => window.matchMedia("(max-width: 1020px)");
function subscribe(listener: () => void) {
  const media = compact();
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

export default function AdminMessaging({ rows, selected, q, total, page, openThread }: {
  rows: AdminConversationSummary[];
  selected: AdminConversationSummary | null;
  q: string;
  total: number;
  page: number;
  openThread: boolean;
}) {
  const pathname = usePathname();
  const singlePane = useSyncExternalStore(subscribe, () => compact().matches, () => true);
  const listed = selected && !rows.some(row => row.id === selected.id) ? [selected, ...rows] : rows;
  const conversationId = Number(pathname.match(/^\/admin\/messagerie\/(\d+)\/?$/)?.[1]);
  const threadOpen = pathname ? !!conversationId : openThread;
  const active = listed.find(row => row.id === conversationId) ?? selected;
  const pages = Math.max(1, Math.ceil(total / 20));
  const query = (p: number) => new URLSearchParams({ ...(q ? { q } : {}), page: String(p) }).toString();

  // A preview can only come from an audited read in this mounted list.
  const [previews, setPreviews] = useState<Record<number, string>>({});
  const remember = useCallback((id: number, preview: string) => {
    setPreviews(previous => ({ ...previous, [id]: preview.slice(0, 120) }));
  }, []);

  return <div className={`am-chat${threadOpen ? " am-open" : ""}`}>
    <aside className="am-inbox" aria-label="Historique des conversations">
      <header><MessagesSquare size={18}/><h2>Conversations</h2><span>{total}</span></header>
      <AdminAutoFiltersForm action="/admin/messagerie" className="am-search">
        <Search size={17}/>
        <input aria-label="Rechercher une conversation" type="search" name="q" defaultValue={q} maxLength={100} placeholder="Rechercher un nom, un sujet…"/>
      </AdminAutoFiltersForm>
      <nav className="am-list" aria-label="Conversations">
        {listed.map(({ id, client, professional: pro, updatedAt, title }) => {
          const name = pro.businessName || pro.name;
          const href = `/admin/messagerie/${id}?${query(page)}`;
          return <Link key={id} prefetch={false} href={href}
            aria-current={active?.id === id && (threadOpen || !singlePane) ? "page" : undefined}
            onNavigate={event => {
              event.preventDefault();
              if (conversationId !== id) window.history.pushState(null, "", href);
            }}>
            <div className="am-pair">
              <AdminReviewAvatar userId={client.id} name={client.name} hasPhoto={!!client.profilePhotoMime}/>
              <AdminReviewAvatar userId={pro.id} name={name} hasPhoto={!!pro.profilePhotoMime} professional/>
            </div>
            <div className="am-summary">
              <strong><UserRound size={12} aria-label="Client"/><span>{client.name}</span></strong>
              <time dateTime={updatedAt}>{date.format(new Date(updatedAt))}</time>
              <strong><BriefcaseBusiness size={12} aria-label="Professionnel"/><span>{name}</span></strong>
              <small>{previews[id] || title}</small>
            </div>
          </Link>;
        })}
        {!listed.length && <div className="am-empty">
          <Search size={26}/><h2>{q ? "Aucun résultat" : "Aucune conversation"}</h2>
          {q ? <Link href="/admin/messagerie">Effacer la recherche</Link> : <p>Les nouveaux échanges apparaîtront ici.</p>}
        </div>}
      </nav>
      {pages > 1 && <footer>
        <span>Page {page} sur {pages}</span>
        {page > 1 && <Link aria-label="Page précédente" href={`/admin/messagerie?${query(page - 1)}`}><ChevronLeft size={18}/></Link>}
        {page < pages && <Link aria-label="Page suivante" href={`/admin/messagerie?${query(page + 1)}`}><ChevronRight size={18}/></Link>}
      </footer>}
    </aside>
    {active && (threadOpen || !singlePane)
      ? <AdminConversationChat key={active.id} conversation={active} onPreview={remember}
          back={<button className="am-back" aria-label="Retour aux conversations"
            onClick={() => window.history.replaceState(null, "", `/admin/messagerie?${query(page)}`)}><ArrowLeft size={18}/></button>}/>
      : <section className="am-thread"><div className="am-empty">
          <MessagesSquare size={34}/><h2>{active ? "Messagerie" : "Aucun échange à afficher"}</h2>
          <p>{q && !active ? "Essayez un autre nom ou sujet." : "Sélectionnez une conversation pour consulter son historique."}</p>
        </div></section>}
  </div>;
}
