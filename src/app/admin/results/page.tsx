import type { CSSProperties } from "react";
import Link from "next/link";
import { Empty, Icon, Progress, Tile, type IconName, type TileTone } from "@/components/ui";
import CohortFilters from "@/components/results/CohortFilters";
import { FilterSelect, PageSize } from "@/components/results/DashboardFilters";
import { Breadcrumbs, PartialBadge, StatusBadge } from "@/components/results/ResultsNav";
import type { CohortBoard } from "@/lib/results/cohort-dashboard";
import { cohortForm, cohortsHref } from "@/lib/results/cohort-links";
import type { SearchParams } from "@/lib/results/dashboard";
import { getSemesterResultsPage } from "@/lib/results/server";

// Partial publication stays a secondary filter on the Published card rather than a card of its own.
const cards: readonly (readonly ["total" | "READY" | "BLOCKED" | "PUBLISHED", "" | "READY" | "BLOCKED" | "PUBLISHED", string, string, IconName, TileTone])[] = [
  ["total", "", "Total semesters", "Programme, intake and semester", "layers", "feature"],
  ["READY", "READY", "Ready to publish", "All remaining modules ready", "checkCircle", "sky"],
  ["BLOCKED", "BLOCKED", "Requires attention", "Blocked by outstanding work", "alert", "peach"],
  ["PUBLISHED", "PUBLISHED", "Published", "All module groups published", "lock", "sage"],
];

const issueLabels: Record<string, string> = {
  MIXED_INTAKE: "Mixed intakes", MIXED_PROGRAMME: "Mixed programmes", INVALID_COHORT_VALUE: "Missing details",
};

function Semester({ semester, period }: Pick<CohortBoard["rows"][number], "semester" | "period">) {
  return <><b>{semester}</b>{!period && <small>Unmapped label</small>}</>;
}

function Pagination({ filters, range }: Pick<CohortBoard, "filters" | "range">) {
  const { total, page, pages, offset, end, numbers } = range;
  const link = (target: number, text: string, label?: string, icon?: IconName) => target < 1 || target > pages
    ? <span aria-disabled="true" aria-label={label}>{icon ? <Icon name={icon} size={16}/> : text}</span>
    : <Link href={cohortsHref({ ...filters, page: target })} scroll={false} prefetch={false} aria-label={label}
        aria-current={target === page ? "page" : undefined}>{icon ? <Icon name={icon} size={16}/> : text}</Link>;
  return (
    <div className="pager">
      <p role="status">{total ? `Showing ${offset + 1}–${end} of ${total}` : "0 matching"} semester results</p>
      <PageSize size={filters.size} form={cohortForm}/>
      <nav aria-label="Semester result pages" className="pg">
        {link(page - 1, "Previous", "Previous page", "chevronLeft")}
        {numbers.map((number) => <span key={number} style={{ display: "contents" }}>{link(number, String(number))}</span>)}
        {link(page + 1, "Next", "Next page", "chevronRight")}
      </nav>
    </div>
  );
}

function SemesterTable({ rows }: Pick<CohortBoard, "rows">) {
  return (
    <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Semester results">
      <table className="tbl compact">
        <thead><tr>
          <th scope="col">Programme</th><th scope="col">Intake</th><th scope="col">Semester</th><th scope="col" className="r">Students</th>
          <th scope="col">Module Progress</th><th scope="col">Status</th><th scope="col" className="r">Action</th>
        </tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td className="wrap" style={{ minWidth: 150 }}><b>{row.programme}</b></td>
              <td>{row.intake}</td>
              <td><Semester semester={row.semester} period={row.period}/></td>
              <td className="r"><b>{row.students}</b><small>{row.enrolments} enrolments</small></td>
              <td style={{ minWidth: 160 }}>
                <div className="prog-head"><span>{row.progress.done} / {row.progress.total}</span><small>ready or published</small></div>
                <Progress value={row.progress.done} max={Math.max(row.progress.total, 1)} tone={row.progress.total && row.progress.done === row.progress.total ? "ok" : "warn"}
                  label={`${row.progress.done} of ${row.progress.total} module groups ready or published`}/>
              </td>
              <td>
                <div style={{ display: "grid", gap: 4, justifyItems: "start" }}>
                  <StatusBadge status={row.status}/>{row.partiallyPublished && <PartialBadge/>}
                  {row.issueCount > 0 && <small style={{ color: "var(--bad)", fontWeight: 600 }}>{row.issueCount} issue{row.issueCount === 1 ? "" : "s"}</small>}
                </div>
              </td>
              <td className="r"><Link href={row.action.href} prefetch={false} className="link action-link"
                aria-label={`${row.action.label}: ${row.programme}, intake ${row.intake}, semester ${row.semester}`}>
                {row.action.label}<Icon name="chevronRight" size={16}/></Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RegistrationIssues({ issues }: { issues: CohortBoard["registrationIssues"] }) {
  if (!issues.length) return null;
  return (
    <section className="panel" aria-labelledby="registration-issues" style={{ marginTop: 18 }}>
      <div className="panel-h">
        <div><h2 id="registration-issues">Registration issues</h2>
          <p>Each module group below blocks publication for every semester result it affects.
            Correct the course registration, then review the semester results again.</p></div>
      </div>
      <ul className="checklist">
        {issues.map((issue) => (
          <li key={issue.offeringId + issue.code}>
            <span className="bad"><Icon name="alert" size={20}/></span>
            <div>
              <Link href={issue.href} className="link">{issue.moduleCode} {issue.moduleName} · Group {issue.groupNumber}</Link>
              <small style={{ color: "var(--bad)" }}>{issue.message}</small>
              <small>Affected semester results:{" "}
                {issue.cohorts.map((cohort, index) => <span key={cohort.href}>{index ? ", " : ""}
                  <Link href={cohort.href} className="link" style={{ fontSize: 13 }}>{cohort.label}</Link></span>)}</small>
            </div>
            <span className="badge b-bad">{issueLabels[issue.code]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function OutsideGroups({ invalid, unassigned }: Pick<CohortBoard, "invalid" | "unassigned">) {
  if (!invalid.length && !unassigned.length) return null;
  const list = (title: string, items: CohortBoard["invalid"]) => items.length > 0 && (
    <li>
      <span className="wait"><Icon name="info" size={20}/></span>
      <div>
        {title}
        {items.map((item) => <small key={item.id}><Link href={item.href} className="link" style={{ fontSize: 13 }}>{item.label}</Link>
          {item.semester ? ` · ${item.semester}` : ""}{item.messages.map((message) =>
            <span key={message} style={{ color: "var(--bad)" }}> {message}</span>)}</small>)}
      </div>
      <span className="state">{items.length}</span>
    </li>
  );
  return (
    <section className="panel" aria-labelledby="outside-groups" style={{ marginTop: 18 }}>
      <div className="panel-h">
        <div><h2 id="outside-groups">Module groups outside semester results</h2>
          <p>These module groups cannot be matched to a programme, intake and semester.</p></div>
      </div>
      <ul className="checklist">
        {list("Missing programme, intake or semester", invalid)}
        {list("No enrolled students", unassigned)}
      </ul>
    </section>
  );
}

export default async function SemesterResultsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const board = await getSemesterResultsPage(await searchParams);
  const { filters, options, counts, rows, range } = board;
  return (
    <>
      <Breadcrumbs/>
      <header className="ph">
        <div><h1>Examination Results</h1>
          <p>Monitor results by programme, intake and semester across every teaching group.</p></div>
        <div className="acts">
          <FilterSelect form={cohortForm} name="semester" value={filters.semester} label="Academic semester"
            options={[{ value: "all", label: "All semesters" }, ...options.semesters.map((term) => ({ value: term, label: term }))]}/>
        </div>
      </header>
      <nav className="tiles" style={{ "--n": 4 } as CSSProperties} aria-label="Filter by semester result status">
        {cards.map(([key, status, label, caption, icon, tone]) => (
          <Tile key={key} tone={tone} label={label} value={counts[key]} sub={caption} icon={icon}
            href={cohortsHref({ ...filters, status, page: 1 })} current={filters.status === status}
            extra={key === "PUBLISHED" && (counts.PARTIAL > 0 || filters.status === "PARTIAL") ? (
              <Link href={cohortsHref({ ...filters, status: "PARTIAL", page: 1 })} scroll={false} prefetch={false}
                className="tile-badge" aria-current={filters.status === "PARTIAL" ? "true" : undefined}>
                {counts.PARTIAL} partially published<Icon name="chevronRight" size={14}/>
              </Link>
            ) : undefined}/>
        ))}
      </nav>
      <section className="panel clip" aria-label="Semester results">
        <CohortFilters key={cohortsHref(filters)} filters={filters} options={options}/>
        {rows.length ? <SemesterTable rows={rows}/> :
          <div className="tbl-wrap" role="status">
            <Empty title="No semester results" icon="layers">{options.semesters.length
              ? "No semester results match these filters. Try another semester or reset the filters."
              : "There are no semester results to review yet."}</Empty>
          </div>}
        <Pagination filters={filters} range={range}/>
      </section>
      <RegistrationIssues issues={board.registrationIssues}/>
      <OutsideGroups invalid={board.invalid} unassigned={board.unassigned}/>
    </>
  );
}
