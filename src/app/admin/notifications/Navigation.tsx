"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import styles from "@/components/notifications/NotificationsCenter.module.css";

const path = "/admin/notifications";

export function Filters({ unread, onlyUnread }: { unread: number; onlyUnread: boolean }) {
  const router = useRouter();
  return <div className={styles.filters} role="group" aria-label="Filtrer les notifications">
    <button type="button" aria-pressed={!onlyUnread} onClick={() => router.push(path)}>Toutes</button>
    <button type="button" aria-pressed={onlyUnread} onClick={() => router.push(path + "?unread=1")}>
      Non lues <span aria-live="polite">{unread}</span>
    </button>
  </div>;
}

export function Pagination({ page, pages, onlyUnread }: { page: number; pages: number; onlyUnread: boolean }) {
  const router = useRouter();
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  function go(target: number) {
    router.push(path + "?page=" + target + (onlyUnread ? "&unread=1" : ""));
  }
  return <nav className={styles.pages} aria-label="Pagination des notifications">
    <button type="button" aria-label="Page précédente" disabled={page === 1} onClick={() => go(page - 1)}><ChevronLeft size={17}/></button>
    {Array.from({ length: Math.min(pages, 5) }, (_, index) => start + index).map(n =>
      <button type="button" key={n} aria-label={`Page ${n} sur ${pages}`} aria-current={n === page ? "page" : undefined} onClick={() => go(n)}>{n}</button>)}
    <button type="button" aria-label="Page suivante" disabled={page === pages} onClick={() => go(page + 1)}><ChevronRight size={17}/></button>
  </nav>;
}
