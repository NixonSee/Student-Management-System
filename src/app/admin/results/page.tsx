import Link from "next/link";
import PortalMetric from "@/components/shared/PortalMetric";
import PortalIcon from "@/components/shared/PortalIcon";
import ui from "@/components/shared/portal-theme.module.css";
import CohortFilters from "@/components/results/CohortFilters";
import { FilterSelect, PageSize } from "@/components/results/DashboardFilters";
import { Breadcrumbs, PartialBadge, StatusBadge } from "@/components/results/ResultsNav";
import styles from "@/components/results/results.module.css";
import type { CohortBoard } from "@/lib/results/cohort-dashboard";
import { cohortForm, cohortsHref } from "@/lib/results/cohort-links";
import type { SearchParams } from "@/lib/results/dashboard";
import { getSemesterResultsPage } from "@/lib/results/server";

const cards = [
  ["total", "", "Semester Results", "Programme, intake and semester", "course", "neutral"],
  ["READY", "READY", "Ready to publish", "All remaining modules ready", "check", "blue"],
  ["BLOCKED", "BLOCKED", "Blocked", "Requires attention", "lock", "neutral"],
  ["PARTIAL", "PARTIAL", "Partially published", "Some module groups published", "assessments", "amber"],
  ["PUBLISHED", "PUBLISHED", "Published", "All module groups published", "marks", "teal"],
] as const;

const issueLabels: Record<string, string> = {
  MIXED_INTAKE: "Mixed intakes", MIXED_PROGRAMME: "Mixed programmes", INVALID_COHORT_VALUE: "Missing details",
};

function Semester({ semester, period }: Pick<CohortBoard["rows"][number], "semester" | "period">) {
  return <><strong className={styles.nowrap}>{semester}</strong><small className={styles.nowrap}>{period
    ? `Year ${period.year} · Semester ${period.term}` : "Unmapped label"}</small></>;
}

function Pagination({ filters, range }: Pick<CohortBoard, "filters" | "range">) {
  const { total, page, pages, offset, end, numbers } = range;
  const link = (target: number, text: string) => target < 1 || target > pages
    ? <span aria-disabled="true">{text}</span>
    : <Link href={cohortsHref({ ...filters, page: target })} scroll={false} prefetch={false}
        aria-current={target === page ? "page" : undefined}>{text}</Link>;
  return (
    <footer className={styles.footer}>
      <p role="status">{total ? `Showing ${offset + 1}–${end} of ${total}` : "0 matching"} semester results</p>
      <PageSize size={filters.size} form={cohortForm}/>
      <nav aria-label="Semester result pages" className={styles.pages}>
        {link(page - 1, "Previous")}
        {numbers.map((number) => <span key={number}>{link(number, String(number))}</span>)}
        {link(page + 1, "Next")}
      </nav>
    </footer>
  );
}

function SemesterTable({ rows }: Pick<CohortBoard, "rows">) {
  return (
    <div className={ui.tableWrap} tabIndex={0} role="region" aria-label="Semester results">
      <table className={`${ui.table} ${styles.table}`}>
        <thead><tr>
          {["Programme", "Intake", "Semester", "Students", "Module Progress", "Status", "Action"]
            .map((heading) => <th key={heading} scope="col">{heading}</th>)}
        </tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td className={styles.module}><strong>{row.programme}</strong></td>
              <td className={styles.nowrap}>{row.intake}</td>
              <td><Semester semester={row.semester} period={row.period}/></td>
              <td>{row.students}<small className={styles.nowrap}>{row.enrolments} enrolments</small></td>
              <td className={styles.progressCell}>
                <strong>{row.progress.done} / {row.progress.total}</strong><small>ready or published</small>
                <progress className={ui.progress} value={row.progress.done} max={Math.max(row.progress.total, 1)}
                  aria-label={`${row.progress.done} of ${row.progress.total} module groups ready or published`}/>
              </td>
              <td><StatusBadge status={row.status}/>{row.partiallyPublished && <small><PartialBadge/></small>}
                {row.issueCount > 0 && <small>{row.issueCount} issue{row.issueCount === 1 ? "" : "s"}</small>}</td>
              <td><Link href={row.action.href} prefetch={false} className={styles.reviewLink}
                aria-label={`${row.action.label}: ${row.programme}, intake ${row.intake}, semester ${row.semester}`}>
                {row.action.label} <PortalIcon name="arrow" size={15}/></Link></td>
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
    <section className={`${ui.panel} ${styles.checks}`} aria-labelledby="registration-issues">
      <h2 id="registration-issues" className={styles.title}>Registration issues</h2>
      <p className={styles.note}>Each module group below blocks publication for every semester result it affects.
        Correct the course registration, then review the semester results again.</p>
      <ul>
        {issues.map((issue) => (
          <li key={issue.offeringId + issue.code}>
            <div><Link href={issue.href} className={styles.textLink}>
              {issue.moduleCode} {issue.moduleName} · Group {issue.groupNumber}</Link>
              <strong data-state="Blocked">{issueLabels[issue.code]}</strong></div>
            <p className={styles.problem}>{issue.message}</p>
            <p className={styles.note}>Affected semester results:{" "}
              {issue.cohorts.map((cohort, index) => <span key={cohort.href}>{index ? ", " : ""}
                <Link href={cohort.href} className={styles.textLink}>{cohort.label}</Link></span>)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function OutsideGroups({ invalid, unassigned }: Pick<CohortBoard, "invalid" | "unassigned">) {
  if (!invalid.length && !unassigned.length) return null;
  const list = (title: string, items: CohortBoard["invalid"]) => items.length > 0 && (
    <li><div><span>{title}</span><strong>{items.length}</strong></div>
      {items.map((item) => <p key={item.id}><Link href={item.href} className={styles.textLink}>{item.label}</Link>
        {item.semester ? ` · ${item.semester}` : ""}{item.messages.map((message) =>
          <span key={message} className={`${styles.note} ${styles.problem}`}> {message}</span>)}</p>)}
    </li>
  );
  return (
    <section className={`${ui.panel} ${styles.checks}`} aria-labelledby="outside-groups">
      <h2 id="outside-groups" className={styles.title}>Module groups outside semester results</h2>
      <p className={styles.note}>These module groups cannot be matched to a programme, intake and semester.</p>
      <ul>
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
      <header className={styles.header}>
        <div><h1 className={ui.heading}>Examination Results</h1>
          <p>Monitor results by programme, intake and semester across every teaching group.</p></div>
        <label className={styles.semester}>Academic semester
          <FilterSelect form={cohortForm} name="semester" value={filters.semester}>
            <option value="all">All Semesters</option>
            {options.semesters.map((term) => <option key={term}>{term}</option>)}
          </FilterSelect>
        </label>
      </header>
      <nav className={styles.cards} aria-label="Filter by semester result status">
        {cards.map(([key, status, label, caption, icon, tone]) => (
          <Link key={key} data-tone={key} href={cohortsHref({ ...filters, status, page: 1 })}
            aria-current={filters.status === status ? "true" : undefined} scroll={false} prefetch={false}>
            <PortalMetric compact label={label} value={counts[key]} caption={caption} icon={icon} tone={tone}/>
          </Link>
        ))}
      </nav>
      <section className={`${ui.panel} ${styles.panel}`} aria-label="Semester results">
        <CohortFilters key={cohortsHref(filters)} filters={filters} options={options}/>
        {rows.length ? <SemesterTable rows={rows}/> :
          <p className={styles.empty} role="status">{options.semesters.length
            ? "No semester results match these filters. Try another semester or reset the filters."
            : "There are no semester results to review yet."}</p>}
        <Pagination filters={filters} range={range}/>
      </section>
      <RegistrationIssues issues={board.registrationIssues}/>
      <OutsideGroups invalid={board.invalid} unassigned={board.unassigned}/>
    </>
  );
}
