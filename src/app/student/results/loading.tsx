import styles from "../student.module.css";

export default function Loading() {
  return <main className={styles.profile}><p role="status">Loading examination results…</p></main>;
}
