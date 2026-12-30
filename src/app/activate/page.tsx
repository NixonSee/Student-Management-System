import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import UniversityBrand from "@/components/shared/UniversityBrand";
import { getCurrentUser } from "@/lib/auth/server";
import { roleHome } from "@/lib/auth/roles";
import ActivationForm from "./ActivationForm";
import styles from "./activate.module.css";

export const metadata: Metadata = { title: "Student activation | ABC University" };

export default async function ActivatePage() {
  const user = await getCurrentUser();
  if (user) redirect(roleHome(user.role));
  return (
    <main className={styles.page}>
      <section>
        <UniversityBrand />
        <h1 className={styles.heading}>Activate your account</h1>
        <p>Use the university email and one-time code provided by your administrator.</p>
        <ActivationForm />
        <Link href="/login">Back to sign in</Link>
      </section>
    </main>
  );
}
