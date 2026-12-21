import { homeFixMarkPath } from "@/lib/homefix-mark";
import Link from "next/link";
import styles from "./HomeFixBrand.module.css";

export function HomeFixMark() {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={homeFixMarkPath} /></svg>;
}

/** The home page wordmark and symbol, shared by every application surface. */
export default function HomeFixBrand({ subtitle, inverse = false, className = "" }: { subtitle?: string; inverse?: boolean; className?: string }) {
  return <Link href="/" aria-label="HomeFix, accueil" data-homefix-brand className={`${styles.brand} ${inverse ? styles.inverse : ""} ${className}`}>
    <span className={styles.mark} data-brand-mark><HomeFixMark/></span>
    <span className={styles.copy} data-brand-copy><span className={styles.name}>homefix</span>{subtitle && <small className={styles.subtitle}>{subtitle}</small>}</span>
  </Link>;
}
