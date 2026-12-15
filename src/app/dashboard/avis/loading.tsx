import styles from "./ReviewCenter.module.css";

export default function Loading() {
  return <div className={styles.loading} role="status" aria-label="Chargement de vos avis">
    <span/><span/><span/>
  </div>;
}
