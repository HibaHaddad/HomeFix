import Link from "next/link";
import { House, Wrench } from "lucide-react";
import styles from "@/app/HomePage.module.css";

export default function HomeBrand() {
  return (
    <Link className={styles.brand} href="/" aria-label="HomeFix TN, accueil">
      <span className={styles.brandMark} aria-hidden="true"><House size={31} strokeWidth={1.65} /><Wrench size={10} strokeWidth={2} /></span>
      <span>HomeFix<small> TN</small></span>
    </Link>
  );
}
