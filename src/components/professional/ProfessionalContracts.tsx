import Link from "next/link";
import {
  ArrowDown, ArrowLeft, CalendarDays, Check, ClipboardCheck, ClipboardX, Clock3,
  Download, FileCheck2, FileText, History, Info, Percent, UserRoundX,
} from "lucide-react";
import { prisma } from "@/app/lib/prisma";
import { requiredContract } from "@/app/lib/contract-access";
import { commissionLabel } from "@/lib/payment-allocation";
import { sanctionLabels, sanctionPenalty, validateSanctionRules } from "@/lib/sanctions";
import { contractChangeNotice, contractDate, contractTerms } from "@/lib/professional-contracts";
import ContractSignatureForm from "./ContractSignatureForm";
import styles from "./ProfessionalContracts.module.css";

const penaltyIcons = { LATE: Clock3, NO_SHOW: UserRoundX, UNPERFORMED: ClipboardX };

export default async function ProfessionalContracts({ professionalId, standalone = false }: { professionalId: number; standalone?: boolean }) {
  const now = new Date();
  const [current, latest, signatures] = await Promise.all([
    requiredContract(professionalId, prisma, now),
    prisma.contractVersion.findFirst({ orderBy: { id: "desc" } }),
    prisma.contractSignature.findMany({
      where: { professionalId }, orderBy: { versionId: "desc" },
      select: { id: true, versionId: true, signedAt: true, version: { select: { effectiveAt: true } } },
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
            <span>Entrée en vigueur le <time dateTime={candidate.effectiveAt.toISOString()}>{contractDate(candidate.effectiveAt)}</time> (Tunis)</span>
          </p>}
          {mandatory && <p className={styles.heroIntro}>Signez la version en vigueur pour accéder à votre espace HomeFix TN.</p>}
          {standalone && !mandatory && <Link className={styles.heroLink} href="/professionnel/contrats">
            <ArrowLeft size={16} aria-hidden="true"/>Retour à mon espace
          </Link>}
        </div>
        <div className={styles.heroArtwork} aria-hidden="true"><FileCheck2 strokeWidth={1.25}/></div>
      </header>

      {!current && <p className={styles.unavailable} role="alert">Le contrat est indisponible. Contactez l’assistance HomeFix.</p>}

      {candidate && terms && <div className={styles.contractGrid}>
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
      </div>}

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
        </li>)}</ul> : <p className={styles.emptyHistory}>Aucun contrat signé pour le moment.</p>}
      </section>
    </section>
  );
}
