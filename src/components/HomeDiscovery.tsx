"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarCheck, ChevronDown, CreditCard, MapPin, Menu, Search, ShieldCheck, X } from "lucide-react";
import { tunisianGovernorates } from "@/lib/directory-filters";
import { normalizeCategoryName, type PublicServiceCategory } from "@/lib/service-categories";
import HomeServices from "./HomeServices";
import HomeFeaturedProfessionals from "./HomeFeaturedProfessionals";
import HomeBrand from "./HomeBrand";
import styles from "@/app/HomePage.module.css";

const navigation = [
  { href: "#services", label: "Services" },
  { href: "#how", label: "Comment ça marche" },
  { href: "#trust", label: "Professionnels" },
  { href: "#about", label: "À propos" },
];

const featureTabs = [
  { title: "Profils vérifiés", text: "Consultez les profils, les avis et les disponibilités des professionnels." },
  { title: "Chat et localisation", text: "Échangez des photos et partagez votre adresse exacte avec les seuls participants à la conversation." },
  { title: "Devis et accord", text: "Consultez le devis et confirmez le montant avant de vous engager." },
  { title: "Suivi et rappels", text: "Retrouvez vos rendez-vous, le suivi des interventions et vos rappels d’entretien dans votre espace." },
];

const categoryOrder = ["plomberie", "electricite", "climatisation", "serrurerie", "peinture"];
const assurances = [
  { icon: ShieldCheck, label: "Professionnels vérifiés" },
  { icon: CreditCard, label: "Paiement sécurisé" },
  { icon: CalendarCheck, label: "Suivi en temps réel" },
];

export type HomeSearch = { service: string; location: string };

export function directoryUrl(search?: HomeSearch | null) {
  const query = new URLSearchParams();
  if (search?.service) query.set("q", search.service);
  if (search?.location) query.set("location", search.location);
  return "/dashboard/professionnels" + (query.size ? "?" + query : "");
}

export function HomeHeader() {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  return (
    <header className={styles.header} onKeyDown={event => {
      if (event.key === "Escape" && open) {
        setOpen(false);
        toggle.current?.focus();
      }
    }}>
      <nav className={`${styles.shell} ${styles.nav}`} aria-label="Navigation principale">
        <HomeBrand />
        <button ref={toggle} type="button" className={styles.menuToggle} aria-label={open ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={open} aria-controls="home-nav" onClick={() => setOpen(!open)}>
          {open ? <X size={23} aria-hidden="true" /> : <Menu size={23} aria-hidden="true" />}
        </button>
        <div id="home-nav" className={styles.navContent} data-open={open}>
          <div className={styles.navLinks}>
            {navigation.map(({ href, label }) => <a key={href} href={href} onClick={() => setOpen(false)}>{label}</a>)}
          </div>
          <div className={styles.actions}>
            <Link className={styles.secondary} href="/login" prefetch={false} onClick={() => setOpen(false)}>Connexion</Link>
            <Link className={styles.primary} href="/register" prefetch={false} onClick={() => setOpen(false)}>Trouver un pro <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        </div>
      </nav>
    </header>
  );
}

export function HomeTracking() {
  const [active, setActive] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    const last = featureTabs.length - 1;
    const previous = active === 0 ? last : active - 1;
    const following = active === last ? 0 : active + 1;
    const destinations: Record<string, number> = {
      ArrowLeft: previous,
      ArrowUp: previous,
      ArrowRight: following,
      ArrowDown: following,
      Home: 0,
      End: last,
    };
    if (!Object.hasOwn(destinations, event.key)) return;
    event.preventDefault();
    const next = destinations[event.key];
    setActive(next);
    buttons.current[next]?.focus();
  }

  return (
    <details className={styles.tracking} id="features">
      <summary>Découvrir le suivi HomeFix <ChevronDown size={16} aria-hidden="true" /></summary>
      <div role="tablist" aria-label="Fonctionnalités HomeFix" className={styles.featureTabs}>
        {featureTabs.map(({ title }, index) => <button key={title} ref={element => { buttons.current[index] = element; }} type="button" role="tab" id={`home-feature-${index}`} aria-controls={`home-feature-panel-${index}`} aria-selected={index === active} tabIndex={index === active ? 0 : -1} onClick={() => setActive(index)} onKeyDown={navigate}>{title}</button>)}
      </div>
      {featureTabs.map(({ title, text }, index) => <p key={title} className={styles.featurePanel} id={`home-feature-panel-${index}`} role="tabpanel" aria-labelledby={`home-feature-${index}`} tabIndex={0} hidden={index !== active}>{text}</p>)}
    </details>
  );
}

function HomeHero({ categories, onSearch }: { categories?: PublicServiceCategory[]; onSearch: (search: HomeSearch) => Promise<void> }) {
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await onSearch({ service: String(data.get("q") ?? ""), location: String(data.get("location") ?? "") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.hero} aria-labelledby="home-title">
      <div className={`${styles.shell} ${styles.heroInner}`}>
        <div className={styles.heroCopy}>
          <p className={styles.heroLabel}><MapPin size={15} strokeWidth={1.75} aria-hidden="true" /> Services à domicile en Tunisie</p>
          <h1 id="home-title">Un souci à la maison&nbsp;? <em>On s’en occupe.</em></h1>
          <p className={styles.lede}>Trouvez rapidement un professionnel qualifié et vérifié près de chez vous. Simple, sûr et en toute confiance.</p>
          <form className={styles.search} action="/dashboard/professionnels" role="search" aria-label="Rechercher un professionnel" onSubmit={submit}>
            <label className={styles.searchField}>
              <Search size={18} aria-hidden="true" />
              <select name="q" aria-label="Type de service">
                <option value="">Type de service</option>
                {categories?.map(category => <option key={category.id} value={category.name}>{category.name}</option>)}
              </select>
              <ChevronDown size={14} aria-hidden="true" />
            </label>
            <label className={styles.searchField}>
              <MapPin size={18} aria-hidden="true" />
              <select name="location" aria-label="Votre gouvernorat">
                <option value="">Votre région</option>
                {tunisianGovernorates.map(name => <option key={name}>{name}</option>)}
              </select>
              <ChevronDown size={14} aria-hidden="true" />
            </label>
            <button type="submit" className={styles.primary} disabled={busy}>{busy ? "Recherche…" : "Rechercher"} <ArrowRight size={16} aria-hidden="true" /></button>
          </form>
          <ul className={styles.assurances}>
            {assurances.map(({ icon: Icon, label }) => <li key={label}><Icon size={22} strokeWidth={1.8} aria-hidden="true" />{label}</li>)}
          </ul>
        </div>
        <div className={styles.heroVisual}>
          <div className={styles.heroPhoto}>
            <Image src="/accueil/professionnel-navy.webp" alt="Portrait d’illustration d’un artisan en tenue bleu nuit, dans un intérieur tunisien" fill sizes="(max-width: 640px) 75vw, (max-width: 850px) 63vw, 36vw" preload />
          </div>
          <div className={`${styles.floatCard} ${styles.floatTop}`}><span><ShieldCheck size={21} strokeWidth={1.8} aria-hidden="true" /></span><div><strong>Profils vérifiés</strong><small>Sur HomeFix TN</small></div></div>
          <div className={`${styles.floatCard} ${styles.floatBottom}`}><span><CalendarCheck size={21} strokeWidth={1.8} aria-hidden="true" /></span><div><strong>Rendez-vous à domicile</strong><small>Convenez d’un créneau avec votre pro</small></div></div>
        </div>
      </div>
    </section>
  );
}

export function HomeDiscovery({ children }: { children: ReactNode }) {
  const [categories, setCategories] = useState<PublicServiceCategory[]>();
  const [unavailable, setUnavailable] = useState(false);
  const [search, setSearch] = useState<HomeSearch | null>(null);
  const [resetVersion, setResetVersion] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const rank = (name: string) => {
      const index = categoryOrder.indexOf(normalizeCategoryName(name));
      return index === -1 ? categoryOrder.length : index;
    };
    async function load() {
      try {
        const response = await fetch("/api/categories", { signal: controller.signal });
        if (!response.ok) throw new Error();
        const result: { categories: PublicServiceCategory[] } = await response.json();
        if (!controller.signal.aborted) setCategories([...result.categories].sort((a, b) => rank(a.name) - rank(b.name)));
      } catch {
        if (!controller.signal.aborted) setUnavailable(true);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const page = root.current?.closest("#top");
    if (!page || !("IntersectionObserver" in window) || !("animate" in Element.prototype)) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const activeAnimations = new Map<Element, Animation>();
    const revealed = new WeakSet<Element>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const { target } = entry;
        observer.unobserve(target);
        revealed.add(target);
        if (motion.matches || target.contains(document.activeElement)) continue;
        const index = Number.parseInt(target.getAttribute("data-home-reveal") ?? "", 10) || 0;
        const animation = target.animate([
          { opacity: .5, translate: "0 19px" },
          { opacity: 1, translate: "0 0" },
        ], { duration: 560, delay: Math.min(index, 4) * 55, easing: "cubic-bezier(.2,.72,.25,1)", fill: "backwards" });
        activeAnimations.set(target, animation);
        animation.onfinish = animation.oncancel = () => { activeAnimations.delete(target); };
      }
    }, { rootMargin: "0px 0px -18px", threshold: .06 });
    const selector = "[data-home-reveal]";
    function observe(element: Element) {
      if (!revealed.has(element) && element.getBoundingClientRect().top >= window.innerHeight - 18) observer.observe(element);
    }
    const updates = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.removedNodes) {
          if (!(node instanceof Element)) continue;
          observer.unobserve(node);
          node.querySelectorAll(selector).forEach(element => observer.unobserve(element));
        }
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches(selector)) observe(node);
          node.querySelectorAll(selector).forEach(observe);
        }
      }
    });
    function cancelAnimations() {
      activeAnimations.forEach(animation => animation.cancel());
      activeAnimations.clear();
    }
    function onMotionChange() {
      if (motion.matches) cancelAnimations();
    }
    function onFocus(event: Event) {
      if (event.target instanceof Element) {
        for (const [element, animation] of activeAnimations) {
          if (element.contains(event.target)) animation.cancel();
        }
      }
    }
    page.querySelectorAll(selector).forEach(observe);
    updates.observe(page, { childList: true, subtree: true });
    page.addEventListener("focusin", onFocus);
    motion.addEventListener("change", onMotionChange);
    return () => {
      observer.disconnect();
      updates.disconnect();
      page.removeEventListener("focusin", onFocus);
      motion.removeEventListener("change", onMotionChange);
      cancelAnimations();
    };
  }, []);

  async function searchProfessionals(filters: HomeSearch) {
    const session = await fetch("/api/auth/me", { cache: "no-store" }).catch(() => null);
    if (session?.ok) {
      window.location.assign(directoryUrl(filters));
      return;
    }
    setSearch(filters);
    const results = document.getElementById("featured-title");
    results?.focus({ preventScroll: true });
    document.getElementById("trust")?.scrollIntoView();
  }

  return (
    <div ref={root}>
      <HomeHero key={resetVersion} categories={categories} onSearch={searchProfessionals} />
      <HomeServices categories={categories} unavailable={unavailable} />
      {children}
      <HomeFeaturedProfessionals search={search} directoryHref={directoryUrl(search)} onReset={() => { setSearch(null); setResetVersion(version => version + 1); }} />
    </div>
  );
}
