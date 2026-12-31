import Link from "next/link";
import PortalMetric from "@/components/shared/PortalMetric";
import PortalIcon from "@/components/shared/PortalIcon";
import ui from "@/components/shared/portal-theme.module.css";
import DashboardFilters, { FilterSelect, PageSize } from "@/components/results/DashboardFilters";
import { Breadcrumbs, StatusBadge } from "@/components/results/ResultsNav";
import styles from "@/components/results/results.module.css";
import { getResultsDashboardPage } from "@/lib/results/server";
import { resultsHref, type DashboardPage, type SearchParams } from "@/lib/results/dashboard";

const cards = [
  ["total", "Total Offerings", "All module offerings", "course", "neutral"],
  ["BLOCKED", "Blocked", "Requires attention", "lock", "neutral"],
  ["READY", "Ready", "Ready to calculate", "check", "blue"],
  ["DRAFT", "Draft", "Awaiting publication", "assessments", "amber"],
  ["PUBLISHED", "Published", "Results published", "marks", "teal"],
] as const;

function Pagination({ filters, range }: Pick<DashboardPage, "filters" | "range">) {
  const { total, page, pages, offset, end, numbers } = range;
  const link = (target: number, text: string) => target < 1 || target > pages
    ? <span aria-disabled="true">{text}</span>
    : <Link href={resultsHref({ ...filters, page: target })} scroll={false} prefetch={false}
        aria-current={target === page ? "page" : undefined}>{text}</Link>;
  return (
    <footer className={styles.footer}>
      <p role="status">{total ? `Showing ${offset + 1}–${end} of ${total}` : "0 matching"} {total === 1 ? "offering" : "offerings"}</p>
      <PageSize size={filters.size}/>
      <nav aria-label="Offering pages" className={styles.pages}>
        {link(page - 1, "Previous")}
        {numbers.map((number) => <span key={number}>{link(number, String(number))}</span>)}
        {link(page + 1, "Next")}
      </nav>
    </footer>
  );
}

function OfferingTable({ rows, filters }: Pick<DashboardPage, "rows" | "filters">) {
  return (
    <div className={ui.tableWrap} tabIndex={0} role="region" aria-label="Module offerings">
      <table className={`${ui.table} ${styles.table}`}>
        <thead><tr>
          {["Module", "Teaching Group", "Lecturer", "Students", "Released weight", "Result status", "Action"]
            .map((heading) => <th key={heading} scope="col">{heading}</th>)}
        </tr></thead>
        <tbody>
          {rows.map((row) => {
            const weight = row.releasedWeight;
            return (
              <tr key={row.id}>
                <td className={styles.module}><strong>{row.name}</strong><small>{row.code} · {row.semester}</small></td>
                <td>Group {row.groupNumber}</td>
                <td className={styles.lecturers}>{row.lecturers.join(", ") || "Unassigned"}</td>
                <td>{row.enrolmentCount}</td>
                <td>
                  {weight === null || Number(weight) > 100
                    ? <strong className={styles.problem}>{weight === null ? "Invalid weight" : `${weight}% · Over 100%`}</strong>
                    : <><div className={styles.weight}><strong>{weight}%</strong>
                        <span>{row.releasedCount}/{row.assessmentCount} released</span></div>
                      <progress className={ui.progress} value={Number(weight)} max={100} aria-label={`Released weight for ${row.name}`}/></>}
                </td>
                <td><StatusBadge status={row.status}/></td>
                <td><Link href={resultsHref(filters, row.id)} prefetch={false} className={styles.reviewLink}
                  aria-label={`Review ${row.name}, ${row.semester}, group ${row.groupNumber}`}>
                  Review <PortalIcon name="arrow" size={15}/></Link></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function ResultsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { options, filters, range, rows, counts } = await getResultsDashboardPage(await searchParams);
  return (
    <>
      <Breadcrumbs/>
      <header className={styles.header}>
        <div><h1 className={ui.heading}>Examination Results</h1>
          <p>Review assessment readiness and track final results through publication.</p></div>
        <label className={styles.semester}>Academic semester
          <FilterSelect name="semester" value={filters.semester}>
            <option value="all">All Semesters</option>
            {options.semesters.map((term) => <option key={term}>{term}</option>)}
          </FilterSelect>
        </label>
      </header>
      <nav className={styles.cards} aria-label="Filter by result status">
        {cards.map(([key, label, caption, icon, tone]) => {
          const status = key === "total" ? "" : key;
          return (
            <Link key={key} data-tone={key} href={resultsHref({ ...filters, status, page: 1 })}
              aria-current={filters.status === status ? "true" : undefined} scroll={false} prefetch={false}>
              <PortalMetric compact label={label} value={counts[key]} caption={caption} icon={icon} tone={tone}/>
            </Link>
          );
        })}
      </nav>
      <section className={`${ui.panel} ${styles.panel}`} aria-label="Module offerings">
        <DashboardFilters key={resultsHref(filters)} filters={filters} options={options}/>
        {rows.length ? <OfferingTable rows={rows} filters={filters}/> :
          <p className={styles.empty} role="status">{options.semesters.length
            ? "No module offerings match these filters. Try another semester or reset the filters."
            : "There are no module offerings to review yet."}</p>}
        <Pagination filters={filters} range={range}/>
      </section>
    </>
  );
}
