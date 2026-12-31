import { logoutAction } from "@/lib/auth/actions";
import type { ReactNode } from "react";
import styles from "@/app/login/login.module.css";

export default function RoleLanding({ title, name, children }: { title: "Admin page" | "Student page"; name: string; children?: ReactNode }) {
  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="role-title">
        <div className={styles.brand}>
          <span className={styles.brandMark}>ABC</span>
          <div>
            <p className={styles.brandName}>ABC University</p>
            <p className={styles.brandCaption}>Student Management System</p>
          </div>
        </div>
        <h1 className={styles.title} id="role-title">{title}</h1>
        <p className={styles.description}>Welcome, {name}.</p>
        {children}
        <form action={logoutAction}>
          <button type="submit" className={styles.submit}>Sign out</button>
        </form>
      </section>
    </main>
  );
}
