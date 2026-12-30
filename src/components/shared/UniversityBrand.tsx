import styles from "./university.module.css";

export default function UniversityBrand() {
  return (
    <div className={styles.brand}>
      <svg className={styles.crest} aria-hidden="true" viewBox="0 0 48 54" fill="currentColor">
        <path d="M24 1 46 7v17c0 14-9 23-22 29C11 47 2 38 2 24V7Z" />
        <path fill="white" d="m24 8 11 20-5.6 1L24 18l-5.4 11-5.6-1Z" />
        <path fill="white" d="M9 30c5.5 0 10 1.2 14 3.6v4.6A35 35 0 0 0 11 34Zm30 0c-5.5 0-10 1.2-14 3.6v4.6A35 35 0 0 1 37 34Z" />
        <path d="M15 38q5 1 9 4 4-3 9-4" stroke="white" strokeWidth="2" fill="none" />
      </svg>
      <div>
        <p className={styles.brandName}>ABC University</p>
        <p className={styles.brandCaption}>Student Management System</p>
      </div>
    </div>
  );
}
