import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { roleHome } from "@/lib/auth/roles";
import PortalIcon from "@/components/shared/PortalIcon";
import UniversityBrand from "@/components/shared/UniversityBrand";
import LoginForm from "./LoginForm";
import styles from "./login.module.css";

export const metadata: Metadata = { title: "Sign in | ABC University" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ activated?: string }> }) {
  const user = await getCurrentUser();
  if (user) redirect(roleHome(user.role));
  return (
    <main className={styles.page}>
      <div className={styles.campus}>
        <Image src="/campus.webp" alt="" fill sizes="(max-width: 760px) 100vw, 50vw"
          loading="eager" fetchPriority="high" />
      </div>
      <section className={styles.panel} aria-labelledby="login-title">
        <UniversityBrand />
        <h1 className={styles.title} id="login-title">Welcome back</h1>
        <p className={styles.description}>Sign in with your university account.</p>
        {(await searchParams).activated === "1" &&
          <p className={styles.success} role="status">Account activated. Sign in with your new password.</p>}
        <LoginForm />
        <p className={styles.activation}>New student? <Link href="/activate">Activate your account</Link></p>
        <details className={styles.help}>
          <summary>Need help signing in? <PortalIcon name="chevron" size={16} /></summary>
          <p>
            Use the email address your university registered for you.
            If you need an account or have forgotten your password, contact your
            university administrator.
          </p>
        </details>
      </section>
    </main>
  );
}
