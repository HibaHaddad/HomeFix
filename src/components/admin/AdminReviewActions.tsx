"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, CheckCheck, Eye, EyeOff, MoreHorizontal, RotateCw } from "lucide-react";
import AdminAction from "./AdminAction";

type Props = {
  inline?: boolean;
  onSuccess: () => void;
  reviewId: number;
  published: boolean;
  hidden: boolean;
  hasReports: boolean;
  requestId: number | null;
  analysisPending: boolean;
  moderationPending: boolean;
};

export default function AdminReviewActions({ inline, onSuccess, reviewId, published, hidden, hasReports, requestId, analysisPending, moderationPending }: Props) {
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  useEffect(() => {
    if (inline || !open) return;
    function closeOnScroll() {
      const popover = menu.current;
      if (popover?.matches(":popover-open") && !popover.querySelector("dialog[open]")) popover.hidePopover();
    }
    window.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("resize", closeOnScroll);
    return () => { window.removeEventListener("scroll", closeOnScroll, true); window.removeEventListener("resize", closeOnScroll); };
  }, [inline, open]);
  function finish() {
    if (menu.current?.matches(":popover-open")) menu.current.hidePopover();
    onSuccess();
  }
  const endpoint = `/api/admin/avis/${reviewId}/moderation`;
  function decision(action: "HIDE" | "PUBLISH" | "DISMISS_REPORTS" | "RETRY_ANALYSIS", label: string, description: string) {
    const danger = action === "HIDE";
    const Icon = { HIDE: EyeOff, PUBLISH: Eye, DISMISS_REPORTS: CheckCheck, RETRY_ANALYSIS: RotateCw }[action];
    const reason = action === "DISMISS_REPORTS" ? "Motif du classement" : "Motif de la décision";
    return <div className={`ar-menu-action${danger ? " ar-menu-danger" : ""}`}>
      <Icon size={16} />
      <AdminAction onSuccess={finish} label={label} endpoint={endpoint} danger={danger} payload={{ action }}
        description={`Avis n° ${reviewId} · ${description}`}
        fields={action === "RETRY_ANALYSIS" ? [] : [{ name: "reason", label: reason, type: "textarea" }]} />
    </div>;
  }
  const actions = <>
    {published
      ? decision("HIDE", "Masquer l’avis", "L’avis ne sera plus visible. Les signalements ouverts seront résolus.")
      : decision("PUBLISH", hidden ? "Republier l’avis" : "Publier l’avis", "L’avis deviendra public. Les signalements ouverts seront résolus.")}
    {hasReports && decision("DISMISS_REPORTS", "Classer les signalements",
      "Tous les signalements ouverts de cet avis seront classés. La publication restera inchangée.")}
    {analysisPending && decision("RETRY_ANALYSIS", "Relancer l’analyse V4",
      "L’analyse pourra publier l’avis. En cas de forte suspicion, une décision humaine restera nécessaire.")}
    {moderationPending && decision("HIDE", "Masquer le commentaire",
      "Le commentaire restera privé et la note sera conservée. Les signalements ouverts seront résolus.")}
    {requestId && <Link className="ar-menu-link" href={`/admin/demandes/${requestId}`}><ArrowUpRight size={16} />Voir l’intervention</Link>}
  </>;
  if (inline) return <div className="ar-inline">{actions}</div>;
  return <div className="ar-actions">
    <button type="button" className="ar-menu-trigger" popoverTarget={menuId} aria-expanded={open} aria-label={`Actions de modération de l’avis n°${reviewId}`} onClick={event => {
      const rect = event.currentTarget.getBoundingClientRect();
      const height = 61 + (hasReports ? 45 : 0) + (requestId ? 45 : 0) + (analysisPending ? 45 : 0) + (moderationPending ? 45 : 0);
      setPosition({ top: window.innerHeight - rect.bottom > height + 12 ? rect.bottom + 7 : Math.max(8, rect.top - height - 7), left: Math.max(8, Math.min(window.innerWidth - 242, rect.right - 230)) });
    }}><MoreHorizontal size={18}/></button>
    <div ref={menu} id={menuId} popover="auto" role="group" aria-label="Actions de modération" className="ar-action-popover" style={position} onToggle={event => setOpen((event.nativeEvent as ToggleEvent).newState === "open")}>
      {actions}
    </div>
  </div>;
}
