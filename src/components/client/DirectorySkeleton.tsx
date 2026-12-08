import styles from "./Marketplace.module.css";

export default function DirectorySkeleton({ count = 6 }: { count?: number }) {
  return <div className={styles.cards} role="status" aria-label="Recherche des professionnels en cours">
    {Array.from({ length: count }, (_, index) => <div className={styles.skeleton} aria-hidden="true" key={index}>
      <span/><span/><span/><span/><span/>
    </div>)}
  </div>;
}
