import type { Metadata } from "next";
import PortalIcon from "@/components/shared/PortalIcon";
import AdminNav from "./AdminNav";
import styles from "./admin.module.css";
import { logoutAction } from "@/lib/auth/actions";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Admin Portal | ABC University" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireRole("ADMIN");
  return (
    <div className={styles.admin}>
      <AdminNav>
        <div className={styles.account}>
          <span className={styles.initial} aria-hidden="true">{admin.name[0]}</span>
          <span>{admin.name}</span>
          <form action={logoutAction}>
            <button type="submit" title="Sign out" aria-label="Sign out">
              <PortalIcon name="logout" />
            </button>
          </form>
        </div>
      </AdminNav>
      <main className={styles.content}>{children}</main>
    </div>
  );
}
