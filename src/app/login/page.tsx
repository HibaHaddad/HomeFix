import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import AuthForm from "@/components/AuthForm";
import AuthLayout from "@/components/AuthLayout";

export default function LoginPage() {
  return (
    <AuthLayout
      variant="login"
      footer={<><span>Fait avec soin en Tunisie</span><span>Votre maison, bien entourée · Des professionnels de confiance</span></>}
    >
      <div className="auth-intro">
        <p className="hf-kicker"><span />Votre espace HomeFix</p>
        <h1 id="auth-title">Ravi de vous <em>revoir&nbsp;!</em></h1>
        <p>Connectez-vous pour retrouver vos demandes, vos rendez-vous et vos professionnels préférés.</p>
      </div>
      <AuthForm mode="login" />
      <p className="auth-switch">Vous n’avez pas encore de compte ? <Link href="/register">Créer un compte <ArrowUpRight size={15} aria-hidden="true" /></Link></p>
    </AuthLayout>
  );
}
