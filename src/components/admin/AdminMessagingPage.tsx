import { MessageCircleMore, MessagesSquare, ShieldCheck } from "lucide-react";
import type { adminMessagingData } from "@/app/lib/admin-messaging";
import AdminMessaging from "./AdminMessaging";

export default function AdminMessagingPage({ model, openThread = false }: {
  model: Awaited<ReturnType<typeof adminMessagingData>>;
  openThread?: boolean;
}) {
  const serialize = (row: NonNullable<typeof model.selected>) => ({ ...row, updatedAt: row.updatedAt.toISOString() });
  return <div className="admin-content am-workspace">
    <header className="am-hero">
      <div>
        <span>Gestion de la plateforme</span>
        <h1>Messagerie</h1>
        <p>Échanges entre clients et professionnels</p>
      </div>
      <strong><ShieldCheck size={17}/>Consultation sécurisée</strong>
      <div className="am-art" aria-hidden="true">
        <MessagesSquare size={60} strokeWidth={1.3}/>
        <MessageCircleMore size={32} strokeWidth={1.6}/>
      </div>
    </header>
    <AdminMessaging key={`${model.selected?.id ?? "empty"}:${model.filters.q}:${model.data.page}`}
      rows={model.data.rows.map(serialize)} selected={model.selected ? serialize(model.selected) : null}
      q={model.filters.q} total={model.data.total} page={model.data.page} openThread={openThread}/>
  </div>;
}
