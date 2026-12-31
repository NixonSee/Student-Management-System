import type { Metadata } from "next";
import type { ReactNode } from "react";
import ui from "@/components/shared/portal-theme.module.css";
import { requireRole } from "@/lib/auth/server";
import styles from "../admin.module.css";

export const metadata: Metadata = { title: "Examination Results | ABC University" };

export default async function ResultsLayout({ children }: { children: ReactNode }) {
  await requireRole("ADMIN");
  return (
    <div className={`${styles.results} ${ui.portalTheme}`}>
      <div className={ui.content}>{children}</div>
    </div>
  );
}
