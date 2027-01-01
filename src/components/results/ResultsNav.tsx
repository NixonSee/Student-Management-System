import Link from "next/link";
import { statusLabels } from "@/lib/results/dashboard";
import type { OfferingStatus } from "@/lib/results/readiness";
import ui from "@/components/shared/portal-theme.module.css";
import styles from "./results.module.css";

export function StatusBadge({ status }: { status: OfferingStatus }) {
  const tones = { BLOCKED: styles.blocked, READY: ui.submitted, DRAFT: ui.draft, PUBLISHED: ui.released };
  return <span className={`${ui.badge} ${tones[status]}`}>{statusLabels[status]}</span>;
}

export function PartialBadge() {
  return <span className={`${ui.badge} ${ui.draft}`}>Partially published</span>;
}

type Crumb = { href: string; label: string };

export function Breadcrumbs({ back, code, middle }: { back?: string; code?: string; middle?: Crumb }) {
  return (
    <nav className={styles.crumbs} aria-label="Breadcrumb">
      <Link href="/admin">Admin Home</Link><span aria-hidden="true">/</span>
      {back ? <><Link href={back}>Examination Results</Link><span aria-hidden="true">/</span></> : null}
      {middle ? <><Link href={middle.href}>{middle.label}</Link><span aria-hidden="true">/</span></> : null}
      <span aria-current="page">{code ?? "Examination Results"}</span>
    </nav>
  );
}

// Semester Review tabs. Server-rendered links keep the tab in the URL and browser history.
export function ReviewTabs({ current, progress, students }: { current: "progress" | "students"; progress: string; students: string }) {
  const tabs = [["progress", progress, "Module Progress"], ["students", students, "Student Results"]] as const;
  return (
    <nav className={`${styles.actions} ${styles.tabs}`} aria-label="Semester Review sections">
      {tabs.map(([tab, href, label]) => (
        <Link key={tab} href={href} prefetch={false} scroll={false} aria-current={tab === current ? "page" : undefined}
          className={tab === current ? ui.primaryButton : ui.secondaryButton}>{label}</Link>
      ))}
    </nav>
  );
}
