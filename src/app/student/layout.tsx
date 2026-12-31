import type { ReactNode } from "react";
import PortalIcon from "@/components/shared/PortalIcon";
import UniversityBrand from "@/components/shared/UniversityBrand";
import { logoutAction } from "@/lib/auth/actions";
import { requireRole } from "@/lib/auth/server";
import ui from "../admin/admin.module.css";
import styles from "./student.module.css";
import StudentNav from "./StudentNav";

export default async function StudentLayout({ children }: { children: ReactNode }) {
  await requireRole("STUDENT");
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <UniversityBrand />
        <StudentNav />
        <form action={logoutAction}>
          <button type="submit" className={ui.secondaryButton}><PortalIcon name="logout" size={18} /> Sign out</button>
        </form>
      </header>
      {children}
    </div>
  );
}
