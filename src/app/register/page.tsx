import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import AuthForm from "@/components/AuthForm";
import HomeBrand from "@/components/HomeBrand";
import { activeServiceCategories } from "@/app/lib/service-categories";
import { manrope, playfair } from "../homefix-fonts";
import login from "../login/LoginPage.module.css";
import styles from "./RegisterPage.module.css";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const categories = await activeServiceCategories();

  return (
    <div className={`${login.page} ${styles.root} ${manrope.variable} ${playfair.variable}`}>
      <header className={`${login.shell} ${login.header} ${styles.header}`}>
        <HomeBrand />
        <Link href="/" className={login.back}><ArrowLeft size={16} aria-hidden="true" /> Retour à l’accueil</Link>
        <p className={styles.member}>Déjà membre&nbsp;? <Link href="/login">Se connecter <ArrowUpRight size={15} aria-hidden="true" /></Link></p>
      </header>
      <main className={`${login.shell} ${login.viewport} ${styles.grid}`}>
        <AuthForm mode="register" categories={categories}>
          <div className={styles.intro}>
            <p className={login.kicker}>Bienvenue chez HomeFix</p>
            <h1 id="auth-title">Un coup de main <em>commence ici.</em></h1>
            <p className={styles.description}>Créez votre compte pour trouver un professionnel de confiance ou proposer vos services.</p>
          </div>
        </AuthForm>
      </main>
      <footer className={`${login.shell} ${login.footer} ${styles.footer}`}>
        <span>© {new Date().getFullYear()} HomeFix TN</span>
        <span>Fait avec soin en Tunisie</span>
      </footer>
    </div>
  );
}
