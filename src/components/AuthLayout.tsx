import type { ReactNode } from "react";
import Image from "next/image";
import HomeFixBrand from "@/components/HomeFixBrand";
import "@/app/homepage.css";
import "@/app/auth-theme.css";

export default function AuthLayout({ variant, children, intro, accountLink, footer }: {
  variant: "login" | "register";
  children: ReactNode;
  intro?: ReactNode;
  accountLink?: ReactNode;
  footer: ReactNode;
}) {
  return (
    <main className={`home-page auth-page auth-${variant}`}>
      <div className="hf-shell auth-shell">
        <header className="auth-header">
          <HomeFixBrand className="auth-brand" />
          {accountLink}
        </header>
        <div className="auth-grid">
          {intro}
          <section className="auth-main" aria-labelledby="auth-title">{children}</section>
          <div className="auth-photo">
            <Image src="/accueil/salon.jpg" alt="" fill sizes="(max-width: 760px) 92vw, 50vw" loading="eager" />
          </div>
        </div>
        <footer className="auth-footer">{footer}</footer>
      </div>
    </main>
  );
}
