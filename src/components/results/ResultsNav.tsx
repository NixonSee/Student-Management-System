import Link from "next/link";
import { statusLabels } from "@/lib/results/dashboard";
import type { OfferingStatus } from "@/lib/results/readiness";
import { Icon } from "@/components/ui";

const tones = { BLOCKED: "b-bad", READY: "b-info", DRAFT: "b-warn", PUBLISHED: "b-ok" } as const;

export function StatusBadge({ status }: { status: OfferingStatus }) {
  return <span className={`badge ${tones[status]}`}>{statusLabels[status]}</span>;
}

export function PartialBadge() {
  return <span className="badge b-warn">Partially published</span>;
}

type Crumb = { href: string; label: string };

export function Breadcrumbs({ back, code, middle }: { back?: string; code?: string; middle?: Crumb }) {
  const chevron = <Icon name="chevronRight" size={14}/>;
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      <Link href="/admin">Admin Home</Link>{chevron}
      {back ? <><Link href={back}>Examination Results</Link>{chevron}</> : null}
      {middle ? <><Link href={middle.href}>{middle.label}</Link>{chevron}</> : null}
      <span aria-current="page">{code ?? "Examination Results"}</span>
    </nav>
  );
}

// Semester Review tabs. Server-rendered links keep the tab in the URL and browser history.
export function ReviewTabs({ current, progress, students }: { current: "progress" | "students"; progress: string; students: string }) {
  const tabs = [["progress", progress, "Module Progress", "layers"], ["students", students, "Student Results", "users"]] as const;
  return (
    <nav className="tabs" aria-label="Semester Review sections">
      {tabs.map(([tab, href, label, icon]) => (
        <Link key={tab} href={href} prefetch={false} scroll={false} aria-current={tab === current ? "page" : undefined}>
          <Icon name={icon} size={17}/>{label}
        </Link>
      ))}
    </nav>
  );
}
