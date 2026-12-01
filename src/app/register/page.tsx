import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import AuthForm from "@/components/AuthForm";
import AuthLayout from "@/components/AuthLayout";
import { activeServiceCategories } from "@/app/lib/service-categories";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const categories = await activeServiceCategories();

  return (
    <AuthLayout
      variant="register"
      accountLink={<p className="auth-switch">Déjà membre ? <Link href="/login">Se connecter <ArrowUpRight size={15} aria-hidden="true" /></Link></p>}
      footer={<><span>Fait avec soin en Tunisie</span><span>Vos informations restent protégées</span></>}
      intro={(
        <div className="auth-intro">
          <p className="hf-kicker"><span />Bienvenue chez HomeFix</p>
          <h1 id="auth-title">Un coup de main <em>commence ici.</em></h1>
          <p>Créez votre compte et retrouvez les bons services pour votre maison, en toute confiance.</p>
        </div>
      )}
    >
      <section className="register-card" aria-labelledby="register-heading">
        <div className="register-card-heading"><h2 id="register-heading">Créer votre compte</h2><p>Quelques étapes simples pour commencer.</p></div>
        <AuthForm mode="register" categories={categories} />
      </section>
    </AuthLayout>
  );
}
