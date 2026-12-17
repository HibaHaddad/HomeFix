import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import s from "./AdminUsersList.module.css";

type Props = {
  label: string;
  page: number;
  pageSize: number;
  pageCount: number;
  matching: number;
  href: (page: number) => string;
};

export default function DirectoryPagination({ label, page, pageSize, pageCount, matching, href }: Props) {
  if (pageCount <= 1) return null;
  return <footer className={s.footer}>
    <span>{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, matching)} sur {matching.toLocaleString("fr-FR")}</span>
    <nav aria-label={label}>
      {page > 1 ? <Link href={href(page - 1)}><ArrowLeft size={15} />Précédent</Link>
        : <button disabled><ArrowLeft size={15} />Précédent</button>}
      <span aria-live="polite">Page {page} / {pageCount}</span>
      {page < pageCount ? <Link href={href(page + 1)}>Suivant<ArrowRight size={15} /></Link>
        : <button disabled>Suivant<ArrowRight size={15} /></button>}
    </nav>
  </footer>;
}
