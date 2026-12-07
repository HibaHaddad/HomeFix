import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Bot, CalendarDays, CreditCard, FileCheck2, Search, Sparkles, Wrench } from "lucide-react";
import HomeBrand from "@/components/HomeBrand";
import { HomeDiscovery, HomeHeader, HomeTracking } from "@/components/HomeDiscovery";
import { manrope, playfair } from "./homefix-fonts";
import styles from "./HomePage.module.css";

const steps = [
  { title: "Décrivez votre besoin", copy: "Choisissez le service et indiquez où vous avez besoin d’aide.", icon: Search },
  { title: "Trouvez le bon pro", copy: "Comparez les profils, échangez par chat et validez le devis.", icon: FileCheck2 },
  { title: "Planifiez l’intervention", copy: "Convenez ensemble d’un créneau adapté à votre emploi du temps.", icon: CalendarDays },
  { title: "Payez en toute sécurité", copy: "Réglez en ligne et suivez votre intervention depuis votre espace.", icon: CreditCard },
];

function AssistantPreview() {
  return (
    <section className={`${styles.assistant} ${styles.wide}`} aria-labelledby="home-assistant-title">
      <div className={styles.assistantCopy} data-home-reveal>
        <p className={styles.kicker}><Sparkles size={15} aria-hidden="true" /> Votre assistant intelligent</p>
        <h2 id="home-assistant-title">Besoin d’un conseil&nbsp;? <span>Demandez à l’assistant HomeFix.</span></h2>
        <p className={styles.lede}>Décrivez votre problème. L’assistant HomeFix, propulsé par Google Gemini, vous aide à trouver le bon service et à préparer votre demande.</p>
        <Link href="/dashboard/assistant" prefetch={false} className={styles.primary}>Essayer l’assistant <ArrowRight size={17} aria-hidden="true" /></Link>
      </div>
      <div className={styles.assistantScene} role="group" aria-label="Aperçu de conversation avec l’assistant HomeFix" data-home-reveal="1">
        <span className={styles.assistantMascot} aria-hidden="true"><Sparkles size={19} /><Bot size={45} strokeWidth={1.45} /></span>
        <div className={styles.laptop}>
          <div className={styles.chat}>
            <div className={styles.chatHeader}><span><Wrench size={13} aria-hidden="true" /></span><strong>Assistant HomeFix</strong><small>Aperçu</small></div>
            <p className={styles.chatGreeting}>Comment puis-je vous aider aujourd’hui&nbsp;?</p>
            <p className={styles.chatQuestion}>Ma climatisation ne refroidit plus, que faire&nbsp;?</p>
            <p className={styles.chatAnswer}>Je peux vous aider à préciser le problème et vous orienter vers un professionnel de la climatisation.</p>
            <ul className={styles.chatTags} aria-label="Exemples de suggestions"><li>Conseils</li><li>Trouver un pro</li><li>Préparer un devis</li></ul>
          </div>
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section className={`${styles.shell} ${styles.how}`} id="how" aria-labelledby="home-how-title">
      <div data-home-reveal>
        <p className={styles.kicker}>Comment ça marche&nbsp;?</p>
        <h2 id="home-how-title">De votre <em>souci à la solution,</em><br />en 4 étapes simples.</h2>
      </div>
      <ol className={styles.steps}>
        {steps.map(({ title, copy, icon: Icon }, index) => (
          <li key={title} data-home-reveal={index}>
            <span className={styles.stepIcon}><Icon size={25} strokeWidth={1.65} aria-hidden="true" /></span>
            {index < steps.length - 1 && <span className={styles.stepLine} aria-hidden="true"><ArrowRight size={15} /></span>}
            <h3>{index + 1}. {title}</h3>
            <p>{copy}</p>
          </li>
        ))}
      </ol>
      <HomeTracking />
    </section>
  );
}

function FinalCall() {
  return (
    <section id="about" className={styles.finalCall} aria-labelledby="home-final-title">
      <div className={styles.finalPhoto} aria-hidden="true">
        <Image src="/accueil/villa-mediter-bleue.webp" alt="" fill sizes="(max-width: 700px) 100vw, 68vw" />
      </div>
      <div className={`${styles.shell} ${styles.finalInner}`} data-home-reveal>
        <h2 id="home-final-title">Prêt à retrouver<br /><em>votre tranquillité&nbsp;?</em></h2>
        <p className={styles.lede}>Rejoignez HomeFix TN et confiez vos travaux à des professionnels qualifiés.</p>
        <div className={styles.actions}>
          <Link href="/register" prefetch={false} className={styles.primary}>Créer un compte <ArrowRight size={17} aria-hidden="true" /></Link>
          <a href="#services" className={styles.secondary}>Découvrir les services</a>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.shell}>
        <div className={styles.footerMain} data-home-reveal>
          <div><HomeBrand /><p>Des professionnels pour votre maison,<br />partout en Tunisie.</p></div>
          <nav aria-label="Découvrir HomeFix" className={styles.footerLinks}>
            <h2>Découvrir</h2>
            <a href="#services">Nos services</a>
            <a href="#how">Comment ça marche</a>
            <a href="#trust">Professionnels</a>
          </nav>
          <nav aria-label="Rejoindre HomeFix" className={styles.footerLinks}>
            <h2>Rejoindre HomeFix</h2>
            <Link href="/register" prefetch={false}>Trouver un professionnel</Link>
            <Link href="/register" prefetch={false}>Devenir partenaire</Link>
            <Link href="/login" prefetch={false}>Connexion</Link>
          </nav>
          <div className={styles.footerNote}>
            <p><span aria-hidden="true">🇹🇳</span> Pensé pour la Tunisie</p>
            <a href="mailto:support@homefix.tn?subject=Conditions%20d’utilisation">Conditions d’utilisation</a>
          </div>
        </div>
        <div className={styles.footerBottom}>
          <span>© {new Date().getFullYear()} HomeFix TN. Tous droits réservés.</span>
          <a href="#top">Retour en haut <ArrowUpRight size={15} aria-hidden="true" /></a>
        </div>
      </div>
    </footer>
  );
}

export default function Home() {
  return (
    <div className={`${styles.home} ${manrope.variable} ${playfair.variable}`} id="top">
      <a className={styles.skip} href="#home-content">Aller au contenu</a>
      <HomeHeader />
      <main id="home-content" tabIndex={-1}>
        <HomeDiscovery>
          <AssistantPreview />
          <HowItWorks />
        </HomeDiscovery>
        <FinalCall />
      </main>
      <Footer />
    </div>
  );
}
