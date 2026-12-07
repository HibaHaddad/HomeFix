import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, ShieldCheck } from "lucide-react";
import AuthForm from "@/components/AuthForm";
import HomeBrand from "@/components/HomeBrand";
import { manrope, playfair } from "../homefix-fonts";
import styles from "./LoginPage.module.css";

export default function LoginPage() {
  return (
    <div className={`${styles.page} ${manrope.variable} ${playfair.variable}`}>
      <header className={`${styles.shell} ${styles.header}`}>
        <HomeBrand />
        <Link className={styles.back} href="/">
          <ArrowLeft size={16} aria-hidden="true" /> Retour à l’accueil
        </Link>
      </header>
      <main className={`${styles.shell} ${styles.viewport} ${styles.grid}`}>
        <section className={styles.panel} aria-labelledby="auth-title">
          <div className={styles.intro}>
            <p className={styles.kicker}>Votre espace HomeFix</p>
            <h1 id="auth-title">Ravi de vous <em>revoir&nbsp;!</em></h1>
            <p className={styles.description}>Retrouvez vos demandes, vos rendez-vous et vos professionnels préférés dans votre espace.</p>
          </div>
          <AuthForm mode="login" />
          <p className={styles.account}>Vous n’avez pas encore de compte&nbsp;? <Link href="/register" prefetch={false}>Créer un compte <ArrowUpRight size={15} aria-hidden="true" /></Link></p>
        </section>
        <figure className={styles.scene}>
          <div className={styles.photo}>
            <Image src="/accueil/villa-mediter-bleue.webp" alt="" fill sizes="(max-width: 720px) 1px, (max-width: 1440px) 49vw, 690px" />
          </div>
          <div className={styles.assurance}>
            <span className={styles.assuranceIcon}><ShieldCheck size={24} strokeWidth={1.65} aria-hidden="true" /></span>
            <div><strong>Professionnels vérifiés</strong><small>Consultez leurs profils sur HomeFix</small></div>
          </div>
          <figcaption className={styles.caption}>Votre maison mérite <em>le meilleur.</em></figcaption>
        </figure>
      </main>
      <footer className={`${styles.shell} ${styles.footer}`}>
        <span>© {new Date().getFullYear()} HomeFix TN</span>
        <span>Fait avec soin en Tunisie</span>
      </footer>
    </div>
  );
}
