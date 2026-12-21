import Link from "next/link";
import {
  ArrowDown, ArrowLeft, CalendarDays, Check, ClipboardCheck, ClipboardX, Clock3,
  Download, FileCheck2, FileText, FolderOpen, History, Info, PenLine, Percent, Route, UserRoundX,
} from "lucide-react";
import { prisma } from "@/app/lib/prisma";
import { requiredContract } from "@/app/lib/contract-access";
import { commissionLabel } from "@/lib/payment-allocation";
import { sanctionLabels, sanctionPenalty, validateSanctionRules } from "@/lib/sanctions";
import { contractChangeNotice, contractDate, contractTerms } from "@/lib/professional-contracts";
import HomeFixBrand from "../HomeFixBrand";
import ContractHistory from "./ContractHistory";
import ContractSignatureForm from "./ContractSignatureForm";
import styles from "./ProfessionalContracts.module.css";

const penaltyIcons = { LATE: Clock3, NO_SHOW: UserRoundX, UNPERFORMED: ClipboardX };

type ContractView = { professionalId: number } & ({ standalone: true } | { standalone?: false; professionalName: string });

const tunisDate = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "long", timeStyle: "short", hourCycle: "h23", timeZone: "Africa/Tunis",
});

function DashboardTime({ date }: { date: Date }) {
  return <time dateTime={date.toISOString()}>{tunisDate.format(date)}</time>;
}

function ContractTime({ date }: { date: Date }) {
  return <time dateTime={date.toISOString()}>{contractDate(date)}</time>;
}

export default async function ProfessionalContracts(props: ContractView) {
  const { professionalId } = props;
  const now = new Date();
  const [current, latest, signatures] = await Promise.all([
    requiredContract(professionalId, prisma, now),
    prisma.contractVersion.findFirst({ orderBy: { id: "desc" } }),
    prisma.contractSignature.findMany({
      where: { professionalId }, orderBy: { versionId: "desc" },
      select: { id: true, versionId: true, signedAt: true, version: { select: { id: true, effectiveAt: true, publishedAt: true } } },
    }),
  ]);
  const mandatory = current && !current.signed;
  const candidate = mandatory
    ? (latest?.id === current.id ? latest : await prisma.contractVersion.findUnique({ where: { id: current.id } }))
    : current?.signed && latest && latest.effectiveAt > now && !signatures.some(signature => signature.versionId === latest.id) ? latest : null;
  const rules = candidate ? validateSanctionRules(candidate.penaltyRules) : [];
  const terms = candidate && contractTerms(candidate.commissionBps, rules);
  const lastSignature = signatures[0];
  const signedVersion = !candidate && current?.signed ? lastSignature : undefined;

  const contractDetails = candidate && terms && (
    <div className={styles.contractGrid}>
        <article className={styles.terms}>
          <section className={styles.panel} aria-labelledby="contract-commission">
            <div className={styles.sectionHeading}>
              <span className={styles.iconTile}><Percent size={19} aria-hidden="true"/></span>
              <h2 id="contract-commission">Commission HomeFix TN</h2>
            </div>
            <div className={styles.commissionSummary}>
              <strong>{commissionLabel(candidate.commissionBps)}</strong>
              <p>{terms.commission}</p>
            </div>
            <div className={styles.shareTrack} aria-hidden="true">
              <span style={{ width: `${(10000 - candidate.commissionBps) / 100}%` }}/>
            </div>
            <div className={styles.shareLegend}>
              <span><i aria-hidden="true"/>Professionnel <strong>{commissionLabel(10000 - candidate.commissionBps)}</strong></span>
              <span><i aria-hidden="true"/>HomeFix <strong>{commissionLabel(candidate.commissionBps)}</strong></span>
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="contract-penalties">
            <div className={styles.sectionHeading}>
              <span className={`${styles.iconTile} ${styles.peachIcon}`}><Clock3 size={19} aria-hidden="true"/></span>
              <h2 id="contract-penalties">Pénalités</h2>
            </div>
            <ul className={styles.penalties}>
              {rules.map(rule => {
                const Icon = penaltyIcons[rule.id as keyof typeof penaltyIcons];
                return (
                  <li key={rule.id}>
                    <Icon size={18} aria-hidden="true"/>
                    <h3>{sanctionLabels[rule.id]}</h3>
                    {rule.enabled ? <>
                      <strong>{sanctionPenalty(rule)}</strong>
                      <span>Seuil · {rule.thresholdMinutes} min</span>
                    </> : <span>Règle inactive</span>}
                  </li>
                );
              })}
            </ul>
            <p className={styles.review}><Info size={16} aria-hidden="true"/><span>{terms.review}</span></p>
          </section>

          <div className={styles.panel}>
            <section aria-labelledby="contract-obligations">
              <div className={styles.sectionHeading}>
                <span className={styles.iconTile}><ClipboardCheck size={19} aria-hidden="true"/></span>
                <h2 id="contract-obligations">Obligations professionnelles</h2>
              </div>
              <p className={styles.clauses}>{candidate.clauses}</p>
            </section>
            <section className={styles.conditions} aria-labelledby="contract-updates">
              <div className={styles.sectionHeading}>
                <span className={styles.iconTile}><History size={19} aria-hidden="true"/></span>
                <h2 id="contract-updates">Évolution des conditions</h2>
              </div>
              <p>{contractChangeNotice}</p>
            </section>
          </div>
        </article>

        <ContractSignatureForm key={candidate.id} versionId={candidate.id} required={Boolean(mandatory)}/>
    </div>
  );

  if (!props.standalone) {
    const activeSignature = signatures.find(signature => signature.versionId === current?.id);
    const walletVersion = activeSignature?.version ?? candidate;
    const trackedVersion = candidate ?? (current?.signed && latest && latest.effectiveAt > now ? latest : walletVersion);
    const trackedSignature = signatures.find(signature => signature.versionId === trackedVersion?.id);
    const published = trackedVersion && trackedVersion.publishedAt <= now;
    const effective = trackedVersion && trackedVersion.effectiveAt <= now;

    return (
      <section className={`${styles.workspace} ${styles.dashboard}`} aria-labelledby="contract-title">
        <header className={styles.dashboardHeader}>
          <h1 id="contract-title">Mes contrats</h1>
          <p>Suivez vos engagements avec HomeFix TN et retrouvez vos contrats signés.</p>
        </header>

        {walletVersion && trackedVersion ? <div className={styles.summaryGrid}>
          <article className={styles.wallet} aria-labelledby="wallet-title">
            <div className={styles.walletTop}>
              <HomeFixBrand inverse />
              <span className={styles.walletStatus} data-status={activeSignature ? "active" : "pending"}>
                {activeSignature ? <Check size={15} aria-hidden="true"/> : <PenLine size={15} aria-hidden="true"/>}
                {activeSignature ? "En vigueur" : "À signer"}
              </span>
            </div>
            <div className={styles.walletIdentity}>
              <h2 id="wallet-title">Contrat de collaboration</h2>
              <p>{props.professionalName}</p>
            </div>
            <dl className={styles.walletFacts}>
              <div><dt>Version</dt><dd>V{walletVersion.id}</dd></div>
              <div><dt>Signature</dt><dd>{activeSignature ? <DashboardTime date={activeSignature.signedAt}/> : "À signer"}</dd></div>
              <div><dt>Entrée en vigueur</dt><dd><DashboardTime date={walletVersion.effectiveAt}/></dd></div>
            </dl>
            {activeSignature ? <a className={`${styles.primary} ${styles.walletAction}`} href={`/api/professionnel/contrats/${activeSignature.id}/pdf`}>
              <Download size={17} aria-hidden="true"/>Télécharger mon contrat
            </a> : <a className={`${styles.primary} ${styles.walletAction}`} href="#version-a-signer">
              <PenLine size={17} aria-hidden="true"/>Consulter et signer
            </a>}
          </article>

          <section className={styles.panel} aria-labelledby="contract-progress-title">
            <div className={styles.dashboardSectionHeading}>
              <span className={styles.dashboardIcon}><Route size={19} aria-hidden="true"/></span>
              <div><h2 id="contract-progress-title">Suivi contractuel</h2><p>Version {trackedVersion.id} · Heure de Tunis</p></div>
            </div>
            <ol className={styles.timeline}>
              <li data-state={published ? "done" : "pending"}>
                <span className={styles.stepIcon}>{published ? <FileCheck2 size={16} aria-hidden="true"/> : <Clock3 size={16} aria-hidden="true"/>}</span>
                <div><strong>Publication du contrat</strong><p><DashboardTime date={trackedVersion.publishedAt}/></p></div>
                <span className={styles.stepStatus}>{published ? "Publiée" : "Prévue"}</span>
              </li>
              <li data-state={trackedSignature ? "done" : "current"}>
                <span className={styles.stepIcon}>{trackedSignature ? <Check size={15} aria-hidden="true"/> : <PenLine size={15} aria-hidden="true"/>}</span>
                <div><strong>Signature du professionnel</strong><p>{trackedSignature ? <DashboardTime date={trackedSignature.signedAt}/> : "Votre signature est attendue"}</p></div>
                <span className={styles.stepStatus}>{trackedSignature ? "Signé" : "À signer"}</span>
              </li>
              <li data-state={effective ? (trackedSignature ? "done" : "effective") : "pending"}>
                <span className={styles.stepIcon}>{effective && trackedSignature ? <Check size={15} aria-hidden="true"/> : <CalendarDays size={15} aria-hidden="true"/>}</span>
                <div><strong>Entrée en vigueur</strong><p><DashboardTime date={trackedVersion.effectiveAt}/></p></div>
                <span className={styles.stepStatus}>{effective ? "Effective" : "Prévue"}</span>
              </li>
            </ol>
          </section>
        </div> : <p className={styles.unavailable} role="alert">Le contrat est indisponible. Contactez l’assistance HomeFix.</p>}

        {candidate && <section id="version-a-signer" className={styles.signingSection} aria-labelledby="signing-version-title">
          <header className={`${styles.panel} ${styles.signingNotice}`}>
            <span className={styles.dashboardIcon}><PenLine size={19} aria-hidden="true"/></span>
            <div>
              <h2 id="signing-version-title">{mandatory ? "Contrat à signer" : "Nouvelle version disponible"}</h2>
              <p>Version {candidate.id} · {mandatory ? "En vigueur depuis le " : "Prendra effet le "}<DashboardTime date={candidate.effectiveAt}/> (Tunis)</p>
            </div>
          </header>
          {contractDetails}
        </section>}

        <section id="historique-contrats" className={`${styles.panel} ${styles.documentPanel}`} aria-labelledby="contract-history-title">
          <div className={styles.dashboardSectionHeading}>
            <span className={styles.dashboardIcon}><History size={19} aria-hidden="true"/></span>
            <div><h2 id="contract-history-title">Historique des contrats</h2><p>Versions signées, de la plus récente à la plus ancienne.</p></div>
          </div>
          {signatures.length ? <ContractHistory key={signatures[0].id}>{signatures.map(signature => {
            const inForce = signature.versionId === current?.id;
            const upcoming = signature.version.effectiveAt > now;
            return <li key={signature.id} className={styles.documentRow} data-active={inForce} data-upcoming={upcoming}>
              <div className={styles.documentIdentity}>
                <span className={styles.documentIcon}><FileText size={19} aria-hidden="true"/></span>
                <div>
                  <strong>Version {signature.versionId}</strong>
                  <span className={styles.documentStatus}>{inForce ? "En vigueur" : upcoming ? "Signée à l’avance" : "Ancienne version"}</span>
                </div>
              </div>
              <dl className={styles.documentDates}>
                <div><dt>Signature</dt><dd><DashboardTime date={signature.signedAt}/></dd></div>
                <div><dt>Date d’effet</dt><dd><DashboardTime date={signature.version.effectiveAt}/></dd></div>
              </dl>
              <div className={styles.downloads}>
                <a className={`${styles.secondary} ${styles.documentDownload}`} href={`/api/professionnel/contrats/${signature.id}/pdf`} aria-label={`Télécharger le PDF de la version ${signature.versionId}`}>
                  <Download size={16} aria-hidden="true"/>Télécharger le PDF
                </a>
                <a href={`/api/professionnel/contrats/${signature.id}/pdf?original=1`}>Original signé</a>
              </div>
            </li>;
          })}</ContractHistory> : <div className={styles.documentEmpty}>
            <span className={styles.dashboardIcon}><FolderOpen size={20} aria-hidden="true"/></span>
            <div><h3>Aucun contrat signé</h3><p>Vos documents apparaîtront ici après la signature.</p></div>
          </div>}
        </section>
      </section>
    );
  }

  return (
    <section className={styles.workspace} aria-labelledby="contract-title">
      <header className={styles.hero}>
        <div className={styles.heroContent}>
          {candidate && <div className={styles.heroMeta}>
            <span className={styles.versionBadge}>Version {candidate.id}</span>
            <span className={styles.signatureStatus}>{mandatory ? "Signature requise" : "Signature anticipée"}</span>
          </div>}
          <h1 id="contract-title">{candidate ? "Contrat de collaboration" : "Mes contrats"}</h1>
          {candidate && <p className={styles.effectiveDate}>
            <CalendarDays size={17} aria-hidden="true"/>
            <span>Entrée en vigueur le <ContractTime date={candidate.effectiveAt}/> (Tunis)</span>
          </p>}
          {mandatory && <p className={styles.heroIntro}>Signez la version en vigueur pour accéder à votre espace HomeFix TN.</p>}
          {!mandatory && <Link className={styles.heroLink} href="/professionnel/contrats">
            <ArrowLeft size={16} aria-hidden="true"/>Retour à mon espace
          </Link>}
        </div>
        <div className={styles.heroArtwork} aria-hidden="true"><FileCheck2 strokeWidth={1.25}/></div>
      </header>

      {!current && <p className={styles.unavailable} role="alert">Le contrat est indisponible. Contactez l’assistance HomeFix.</p>}

      {contractDetails}

      {signedVersion && <section className={styles.confirmation} aria-labelledby="contract-confirmation">
        <span className={styles.confirmationIcon}><Check size={25} aria-hidden="true"/></span>
        <div>
          <h2 id="contract-confirmation">Votre contrat est signé</h2>
          <p>Version {signedVersion.versionId} signée le <time dateTime={signedVersion.signedAt.toISOString()}>{contractDate(signedVersion.signedAt)}</time> (Tunis).</p>
          <div className={styles.actions}>
            <a href={`/api/professionnel/contrats/${signedVersion.id}/pdf`} className={styles.primary}><Download size={17} aria-hidden="true"/>Télécharger le PDF</a>
            <a href="#historique-contrats" className={styles.secondary}>Voir l’historique<ArrowDown size={16} aria-hidden="true"/></a>
          </div>
        </div>
      </section>}

      <section id="historique-contrats" className={`${styles.panel} ${styles.history}`} aria-labelledby="contract-history-title">
        <div className={styles.sectionHeading}>
          <span className={styles.iconTile}><History size={19} aria-hidden="true"/></span>
          <h2 id="contract-history-title">Historique des contrats</h2>
        </div>
        {signatures.length ? <ul className={styles.records}>{signatures.map(signature => <li key={signature.id}>
          <div className={styles.recordInfo}>
            <span className={styles.recordIcon}><FileText size={18} aria-hidden="true"/></span>
            <div>
              <div className={styles.recordTitle}>
                <strong>Version {signature.versionId}</strong>
                {signature.versionId === current?.id && <span>En vigueur</span>}
              </div>
              <small>Signée le {contractDate(signature.signedAt)} · Effet le {contractDate(signature.version.effectiveAt)}</small>
            </div>
          </div>
          <a href={`/api/professionnel/contrats/${signature.id}/pdf`} className={styles.secondary}><Download size={16} aria-hidden="true"/>Télécharger le PDF</a>
          <a href={`/api/professionnel/contrats/${signature.id}/pdf?original=1`} className={styles.secondary}>Original signé</a>
        </li>)}</ul> : <p className={styles.emptyHistory}>Aucun contrat signé pour le moment.</p>}
      </section>
    </section>
  );
}
