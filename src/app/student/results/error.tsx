"use client";

import styles from "../student.module.css";

export default function ResultsError() {
  return (
    <main className={styles.profile}>
      <h1>Examination Results</h1>
      <p role="alert">We couldn’t load your results. Please refresh the page or try again later.</p>
    </main>
  );
}
