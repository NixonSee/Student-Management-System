import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/server";
import { logoutAction } from "@/lib/auth/actions";
import UniversityBrand from "@/components/shared/UniversityBrand";
import styles from "../admin/admin.module.css";

export const metadata: Metadata = { title: "Student | ABC University" };

export default async function StudentPage() {
  const user = await requireRole("STUDENT");
  return (
    <main className={styles.admin} style={{ display: "block" }}>
      <div className={styles.content}>
        <header className={styles.header}>
          <UniversityBrand />
          <form action={logoutAction}>
            <button className={styles.secondaryButton} type="submit">Sign out</button>
          </form>
        </header>
        <h1 className={styles.heading}>Welcome, {user.name}</h1>
      </div>
    </main>
  );
}
