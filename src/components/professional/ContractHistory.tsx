"use client";

import { Children, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import styles from "./ProfessionalContracts.module.css";

const pageSize = 5;

export default function ContractHistory({ children }: { children: ReactNode }) {
  const rows = Children.toArray(children);
  const list = useRef<HTMLUListElement>(null);
  const [requested, setRequested] = useState(1);
  const pages = Math.ceil(rows.length / pageSize);
  const page = Math.min(requested, pages);
  const first = Math.max(1, Math.min(page - 2, pages - 4));

  function navigate(next: number) {
    setRequested(next);
    if (list.current && list.current.getBoundingClientRect().top < 84) {
      list.current.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
  }

  return <>
    <ul ref={list} className={styles.documents} aria-label={`Contrats signés, page ${page} sur ${pages}`}>
      {rows.slice((page - 1) * pageSize, page * pageSize)}
    </ul>
    {pages > 1 && <nav className={styles.pages} aria-label="Pages de l’historique des contrats">
      <button type="button" aria-label="Page précédente" disabled={page === 1} onClick={() => navigate(page - 1)}><ChevronLeft size={16}/></button>
      {Array.from({ length: Math.min(5, pages) }, (_, index) => first + index).map(number =>
        <button key={number} type="button" aria-current={page === number ? "page" : undefined}
          aria-label={`Page ${number} sur ${pages}`} onClick={() => navigate(number)}>{number}</button>)}
      <button type="button" aria-label="Page suivante" disabled={page === pages} onClick={() => navigate(page + 1)}><ChevronRight size={16}/></button>
    </nav>}
  </>;
}
