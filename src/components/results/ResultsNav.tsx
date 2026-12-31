import Link from "next/link";
import { statusLabels } from "@/lib/results/dashboard";
import type { OfferingStatus } from "@/lib/results/readiness";
import ui from "@/components/shared/portal-theme.module.css";
import styles from "./results.module.css";

export function StatusBadge({ status }: { status: OfferingStatus }) {
  const tones = { BLOCKED: styles.blocked, READY: ui.submitted, DRAFT: ui.draft, PUBLISHED: ui.released };
  return <span className={`${ui.badge} ${tones[status]}`}>{statusLabels[status]}</span>;
}

export function Breadcrumbs({ back, code }: { back?: string; code?: string }) {
  return (
    <nav className={styles.crumbs} aria-label="Breadcrumb">
      <Link href="/admin">Admin Home</Link><span aria-hidden="true">/</span>
      {back ? <><Link href={back}>Examination Results</Link><span aria-hidden="true">/</span></> : null}
      <span aria-current="page">{code ?? "Examination Results"}</span>
    </nav>
  );
}
