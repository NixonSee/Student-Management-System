import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { roleHome } from "@/lib/auth/roles";
import LoginForm from "./LoginForm";
import styles from "./login.module.css";

export const metadata: Metadata = { title: "Sign in | ABC University" };

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(roleHome(user.role));
  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="login-title">
        <div className={styles.brand}>
          <span className={styles.brandMark}>ABC</span>
          <div>
            <p className={styles.brandName}>ABC University</p>
            <p className={styles.brandCaption}>Student Management System</p>
          </div>
        </div>
        <h1 className={styles.title} id="login-title">Sign in</h1>
        <p className={styles.description}>Use your university account to access your workspace.</p>
        <LoginForm />
      </section>
    </main>
  );
}
