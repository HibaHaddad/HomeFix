"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowDown, ArrowUpRight, CalendarDays, Camera, Check, ChevronRight, CircleCheck, Clock3, FileCheck2, MapPin, Menu, MessageCircle, MoreHorizontal, Play, Send, ShieldCheck, Sparkles, Star, Wrench, X } from "lucide-react";
import gsap from "gsap";
import HomeFeaturedProfessionals from "@/components/HomeFeaturedProfessionals";
import HomeServices from "@/components/HomeServices";
import "./homepage.css";

const navigation = [
  { href: "#services", label: "Services" },
  { href: "#how", label: "Comment ça marche" },
  { href: "#trust", label: "Professionnels en tête" },
];

const steps = [
  { title: "Décrivez le problème", copy: "Expliquez ce qui se passe et ajoutez une photo si elle peut aider.", icon: MessageCircle },
  { title: "Trouvez le bon pro", copy: "Comparez les profils, les avis et les disponibilités près de chez vous.", icon: ShieldCheck },
  { title: "Discutez & convenez", copy: "Échangez dans le chat et mettez-vous d’accord sur le devis.", icon: FileCheck2 },
  { title: "Suivez l’intervention", copy: "Choisissez un créneau et gardez le suivi de votre demande.", icon: CalendarDays },
];

const features = [
  { id: "profiles", icon: ShieldCheck, label: "Profils vérifiés", title: "Le bon professionnel, en toute confiance.", copy: "Parcourez des profils détaillés, vérifiés et notés. Consultez les spécialités, les disponibilités et les avis avant de faire votre choix." },
  { id: "chat", icon: MessageCircle, label: "Chat & localisation", title: "Tout se précise dans la conversation.", copy: "Échangez photos et détails, partagez votre position exacte seulement avec les participants autorisés à votre chat." },
  { id: "quote", icon: FileCheck2, label: "Devis & accord", title: "Un prix discuté, un accord clair.", copy: "Comparez les propositions et échangez simplement sur le prix. Chaque montant est confirmé avec vous avant l’intervention." },
  { id: "tracking", icon: CalendarDays, label: "Suivi & rappels", title: "Gardez le fil, du début à la fin.", copy: "Suivez les étapes de votre demande et retrouvez vos rendez-vous, interventions et rappels d’entretien au même endroit." },
];

function Brand() {
  return (
    <Link className="hf-brand" href="/" aria-label="HomeFix TN, accueil">
      <span className="hf-brand-mark" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14.7 6.3a5 5 0 0 0-6.4 6.4L3 18l3 3 5.3-5.3A5 5 0 0 0 20 9l-4 4-3-3 3.7-3.7Z" /></svg></span>
      <span>homefix<span className="hf-brand-domain">.tn</span></span>
    </Link>
  );
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 12);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <header className="hf-header" data-scrolled={scrolled} onKeyDown={event => {
      if (event.key === "Escape" && menuOpen) {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    }}>
      <nav className="hf-shell hf-nav" aria-label="Navigation principale">
        <Brand />
        <Link href="/register" className="hf-button hf-button-small hf-nav-mobile-cta">Trouver un pro <ArrowUpRight size={15} aria-hidden="true" /></Link>
        <button ref={menuButton} className="hf-menu-toggle" type="button" aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={menuOpen} aria-controls="home-nav" onClick={() => setMenuOpen(open => !open)}>
          {menuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
        <div id="home-nav" className="hf-nav-content" data-open={menuOpen}>
          <div className="hf-nav-links">{navigation.map(item => <a key={item.href} href={item.href} onClick={() => setMenuOpen(false)}>{item.label}</a>)}</div>
          <div className="hf-nav-actions">
            <Link href="/login">Connexion</Link>
            <Link href="/register" className="hf-button hf-button-small">Trouver un pro <ArrowUpRight size={16} aria-hidden="true" /></Link>
          </div>
        </div>
      </nav>
    </header>
  );
}

function Hero() {
  return (
    <section className="hf-shell hf-hero" aria-labelledby="home-title">
      <div className="hf-hero-layout">
        <div className="hf-hero-copy">
          <p className="hf-kicker"><span />Les bons pros, tout près de vous</p>
          <h1 id="home-title">Un souci à la maison&nbsp;? <em>On s’en occupe.</em></h1>
          <p className="hf-hero-lede">Plomberie, électricité, climatisation… Trouvez un professionnel de confiance près de chez vous, simplement.</p>
          <div className="hf-hero-actions">
            <Link href="/register" className="hf-button">Trouver mon professionnel <ArrowUpRight size={18} aria-hidden="true" /></Link>
            <a href="#how" className="hf-text-link hf-how-link"><span><Play size={13} aria-hidden="true" /></span> Comment ça marche</a>
          </div>
          <div className="hf-hero-proof">
            <span className="hf-proof-icon"><ShieldCheck size={23} aria-hidden="true" /></span>
            <div><strong>Des pros évalués par leurs clients</strong><p>Votre maison entre de bonnes mains</p></div>
          </div>
        </div>
        <div className="hf-hero-visual">
          <div className="hf-hero-photo">
            <Image src="/accueil/plombier.webp" alt="Un plombier répare un robinet de cuisine avec une clé à molette" fill sizes="(max-width: 800px) 95vw, 55vw" loading="eager" fetchPriority="high" />
            <div className="hf-photo-caption">
              <span><MapPin size={20} aria-hidden="true" /></span>
              <div><strong>Un service près de vous</strong><small>Disponible dans votre quartier</small></div>
            </div>
          </div>
          <aside className="hf-hero-preview" aria-label="Aperçu d’une intervention de plomberie avec HomeFix">
            <span className="hf-preview-label">Aperçu</span>
            <div className="hf-hero-profile">
              <span className="hf-preview-avatar" aria-hidden="true">YB</span>
              <span><strong>Yassine B.</strong><small><Check size={12} aria-hidden="true" /> Profil vérifié</small></span>
              <span className="hf-preview-rating"><Star size={13} aria-hidden="true" /> 4,9</span>
            </div>
            <div className="hf-hero-preview-details">
              <span><CalendarDays size={15} aria-hidden="true" /><span><small>Prochain créneau</small><strong>Demain · 10 h 30</strong></span></span>
              <span><FileCheck2 size={15} aria-hidden="true" /><span><small>Proposition reçue</small><strong>À partir de 45 DT</strong></span></span>
            </div>
          </aside>
        </div>
      </div>
      <div className="hf-hero-bottom">
        <a href="#services"><ArrowDown size={16} aria-hidden="true" /> Une solution pour chaque petit tracas</a>
        <span><MapPin size={16} aria-hidden="true" /> Partout en Tunisie</span>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section className="hf-section hf-how" id="how" aria-labelledby="home-how-title">
      <div className="hf-shell">
        <div className="hf-centered" data-reveal>
          <p className="hf-kicker"><span />Simple comme bonjour</p>
          <h2 id="home-how-title">De votre souci <em>à la solution.</em></h2>
          <p>Quatre étapes pour retrouver l’esprit tranquille.</p>
        </div>
        <ol className="hf-steps">
          {steps.map(({ title, copy, icon: Icon }, index) => (
            <li key={title} data-reveal={index}>
              <div className="hf-step-marker"><Icon size={24} strokeWidth={1.65} aria-hidden="true" /><span aria-hidden="true">0{index + 1}</span></div>
              <h3>{title}</h3>
              <p>{copy}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function InterventionTracking() {
  const [activeIndex, setActiveIndex] = useState(0);
  const feature = features[activeIndex];
  const ActiveIcon = feature.icon;

  function navigateTabs(event: KeyboardEvent<HTMLButtonElement>) {
    let nextIndex: number;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowUp": nextIndex = (activeIndex - 1 + features.length) % features.length; break;
      case "ArrowRight":
      case "ArrowDown": nextIndex = (activeIndex + 1) % features.length; break;
      case "Home": nextIndex = 0; break;
      case "End": nextIndex = features.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setActiveIndex(nextIndex);
    document.getElementById("home-tab-" + features[nextIndex].id)?.focus();
  }

  return (
    <section className="hf-section hf-tracking" id="features" aria-labelledby="home-tracking-title">
      <div className="hf-shell hf-tracking-layout">
        <div data-reveal>
          <p className="hf-kicker"><span />Un suivi vraiment simple</p>
          <h2 id="home-tracking-title">Chaque détail compte. <em>Tout est au même endroit.</em></h2>
          <p className="hf-section-lede">De la première photo au rendez-vous confirmé, HomeFix vous accompagne à chaque étape.</p>
          <div className="hf-feature-tabs" role="tablist" aria-label="Fonctionnalités HomeFix">
            {features.map(({ id, label, icon: Icon }, index) => (
              <button key={id} type="button" role="tab" id={"home-tab-" + id} aria-controls={"home-panel-" + id} aria-selected={index === activeIndex} tabIndex={index === activeIndex ? 0 : -1} onClick={() => setActiveIndex(index)} onKeyDown={navigateTabs}>
                <Icon size={18} aria-hidden="true" />{label}<ChevronRight className="hf-tab-arrow" size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
          {features.map(({ id, title, copy }, index) => (
            <div key={id} id={"home-panel-" + id} className="hf-feature-panel" role="tabpanel" aria-labelledby={"home-tab-" + id} tabIndex={0} hidden={index !== activeIndex}>
              <h3>{title}</h3><p>{copy}</p>
            </div>
          ))}
          <Link href="/register" className="hf-text-link">Découvrir HomeFix <ArrowUpRight size={17} aria-hidden="true" /></Link>
        </div>
        <div className="hf-dashboard-stage" data-reveal="1">
          <div className="hf-dashboard-photo" aria-hidden="true"><Image src="/accueil/salon.jpg" alt="" fill sizes="(max-width: 800px) 92vw, 48vw" /></div>
          <div className="hf-dashboard" data-feature={feature.id} aria-label="Aperçu de l’espace client">
            <div className="hf-dash-top"><span><Wrench size={15} aria-hidden="true" /> homefix.tn</span><span className="hf-preview-label">Aperçu</span><MoreHorizontal size={20} aria-hidden="true" /></div>
            <div className="hf-dash-greeting"><div><small>Espace client</small><h3>Bonjour, Amira</h3></div><span className="hf-preview-avatar" aria-hidden="true">A</span></div>
            <div className="hf-dash-request">
              <div className="hf-dash-row"><span className="hf-request-status"><span />En cours</span><small>Demande · 12 juin</small></div>
              <h4>Fuite sous l’évier</h4><p>Plomberie · La Marsa</p>
              <div className="hf-progress" aria-hidden="true"><span /><span /><span /><span /></div>
              <div className="hf-dash-row hf-progress-labels"><span>Demande envoyée</span><strong>Pro en route</strong></div>
            </div>
            <div className="hf-dash-professional">
              <span className="hf-preview-avatar" aria-hidden="true">YB</span>
              <div><strong>Yassine Ben Ali <CircleCheck size={13} aria-label="Profil vérifié" /></strong><small>Plombier · ★ 4,9</small></div>
              <button type="button" aria-label="Ouvrir la conversation" onClick={() => setActiveIndex(1)}><MessageCircle size={18} aria-hidden="true" /></button>
            </div>
            <div className="hf-dash-chat">
              <span className="hf-dash-icon"><Camera size={17} aria-hidden="true" /></span>
              <div><small>Yassine · à l’instant</small><strong>Bien reçu, je regarde ça 👍</strong></div>
              <span className="hf-dash-unread">1</span>
            </div>
            <div className="hf-dash-privacy"><ShieldCheck size={15} aria-hidden="true" /> Votre adresse exacte reste privée</div>
          </div>
          <span key={feature.id} className="hf-dash-feature" aria-hidden="true"><ActiveIcon size={18} />{feature.label}</span>
          <div className="hf-dash-reminder"><span><Clock3 size={20} aria-hidden="true" /></span><div>Rendez-vous confirmé<strong>Demain à 10 h 30</strong></div></div>
        </div>
      </div>
    </section>
  );
}

function AssistantPreview() {
  return (
    <section className="hf-section hf-assistant" aria-labelledby="home-assistant-title">
      <div className="hf-shell hf-assistant-layout">
        <div data-reveal>
          <p className="hf-kicker"><Sparkles size={16} aria-hidden="true" /> Un petit coup de pouce</p>
          <h2 id="home-assistant-title">Pas sûr de <em>ce qu’il vous faut&nbsp;?</em></h2>
          <p className="hf-section-lede">Décrivez ce que vous observez. Notre assistant vous aide à mieux formuler votre demande et à trouver la bonne catégorie.</p>
          <Link href="/register" className="hf-button hf-button-peach">Essayer l’assistant <ArrowUpRight size={18} aria-hidden="true" /></Link>
        </div>
        <div className="hf-assistant-chat" aria-label="Aperçu de l’assistant HomeFix" data-reveal="1">
          <div className="hf-chat-header">
            <span className="hf-chat-symbol"><Sparkles size={20} aria-hidden="true" /></span>
            <div><strong>Assistant HomeFix</strong><small><span />À votre écoute</small></div>
            <span className="hf-preview-label">Aperçu</span>
          </div>
          <div className="hf-chat-user" data-reveal="1">J’ai de l’eau qui coule sous l’évier, surtout quand j’ouvre le robinet.</div>
          <div className="hf-chat-answer" data-reveal="2">
            <p>Il pourrait s’agir d’un joint ou d’un raccord à vérifier. Je vous suggère la catégorie <b>Plomberie</b>.</p>
            <div className="hf-chat-suggestion">
              <span className="hf-dash-icon"><Wrench size={17} aria-hidden="true" /></span>
              <div><small>Catégorie suggérée</small><strong>Plomberie</strong></div>
              <Check size={16} aria-hidden="true" />
            </div>
            <small>Cette suggestion est indicative. Le professionnel confirmera le diagnostic.</small>
          </div>
          <Link className="hf-chat-input" href="/register">Décrivez votre souci… <span><Send size={16} aria-hidden="true" /></span></Link>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="hf-footer">
      <div className="hf-shell">
        <div className="hf-footer-main">
          <div><Brand /><p>Les bons pros pour une maison<br />qui va mieux. Partout en Tunisie.</p></div>
          <nav aria-label="Découvrir HomeFix" className="hf-footer-links">
            <h2>Découvrir</h2>
            <a href="#services">Nos services</a><a href="#how">Comment ça marche</a><a href="#trust">Professionnels en tête</a>
          </nav>
          <nav aria-label="Rejoindre HomeFix" className="hf-footer-links">
            <h2>Rejoindre HomeFix</h2>
            <Link href="/register">Trouver un professionnel</Link><Link href="/register">Devenir partenaire</Link><Link href="/login">Connexion</Link>
          </nav>
          <p className="hf-footer-note"><span aria-hidden="true">🇹🇳</span> Imaginé pour les maisons<br /> et les familles de Tunisie.</p>
        </div>
        <div className="hf-footer-bottom">
          <span>© 2025 HomeFix TN. Tous droits réservés.</span><span>Fait avec soin en Tunisie <span aria-hidden="true">✳</span></span><a href="#top">Retour en haut <ArrowUpRight size={15} aria-hidden="true" /></a>
        </div>
      </div>
    </footer>
  );
}

export default function Home() {
  const page = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = page.current;
    if (!root || !("IntersectionObserver" in window)) return;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const context = gsap.context(() => {}, root);
      const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer.unobserve(entry.target);
          if (entry.target.contains(document.activeElement)) continue;
          const delay = Math.min(3, Number((entry.target as HTMLElement).dataset.reveal || 0)) * 0.075;
          context.add(() => {
            gsap.fromTo(entry.target, { opacity: 0, y: 15 }, { opacity: 1, y: 0, duration: 0.6, delay, ease: "power2.out", clearProps: "opacity,transform" });
          });
        }
      }, { rootMargin: "0px 0px 32px", threshold: 0.08 });
      const observe = (element: Element) => {
        if (element.getBoundingClientRect().top >= window.innerHeight - 30) observer.observe(element);
      };
      root.querySelectorAll("[data-reveal]").forEach(observe);
      const mutation = new MutationObserver(records => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (!(node instanceof Element)) continue;
            if (node.matches("[data-reveal]")) observe(node);
            node.querySelectorAll("[data-reveal]").forEach(observe);
          }
        }
      });
      mutation.observe(root, { childList: true, subtree: true });
      return () => { observer.disconnect(); mutation.disconnect(); context.revert(); };
    });
    return () => media.revert();
  }, []);

  return (
    <div className="home-page" id="top" ref={page}>
      <Header />
      <main>
        <Hero />
        <HomeServices />
        <HowItWorks />
        <InterventionTracking />
        <AssistantPreview />
        <HomeFeaturedProfessionals />
      </main>
      <Footer />
    </div>
  );
}
