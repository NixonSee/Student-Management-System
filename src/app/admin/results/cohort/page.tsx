import Link from "next/link";
import { notFound } from "next/navigation";
import PortalIcon from "@/components/shared/PortalIcon";
import ui from "@/components/shared/portal-theme.module.css";
import CohortStudents from "@/components/results/CohortStudents";
import PublishSemester from "@/components/results/PublishSemester";
import { Breadcrumbs, PartialBadge, ReviewTabs, StatusBadge } from "@/components/results/ResultsNav";
import styles from "@/components/results/results.module.css";
import type { CohortDetail } from "@/lib/results/cohort-dashboard";
import type { SearchParams } from "@/lib/results/dashboard";
import { getSemesterReview } from "@/lib/results/server";
import { ReadinessServiceError } from "@/lib/results/server/service";

type Detail = Awaited<ReturnType<typeof getSemesterReview>>;
type Group = CohortDetail["groups"][number];

function Release({ group }: { group: Group }) {
  if (!group.assessmentCount) return <td className={styles.problem}>No assessments</td>;
  return (
    <td className={styles.progressCell}>
      <strong>{group.releasedCount} of {group.assessmentCount} released</strong>
      <small>{group.releasedWeight === null ? "Invalid weight" : `${group.releasedWeight}% of weight`}</small>
      <progress className={ui.progress} value={group.releasedCount} max={group.assessmentCount}
        aria-label={`${group.releasedCount} of ${group.assessmentCount} assessments released`}/>
    </td>
  );
}

// Marking completeness is separate from release: unreleased assessments are never counted as missing marks.
function Marks({ group }: { group: Group }) {
  if (!group.releasedCount) return <td className={ui.muted}>Awaiting release</td>;
  const missing = group.marksExpected - group.marksEntered;
  return (
    <td className={missing ? styles.problem : undefined}>
      <span className={styles.nowrap}>{group.marksEntered} of {group.marksExpected}</span>
      <small>{missing ? `${missing} missing` : "Complete"}{group.releasePending ? " · released assessments only" : ""}</small>
    </td>
  );
}

function Outstanding({ detail }: { detail: CohortDetail }) {
  const { lecturers, registration, review } = detail.outstanding;
  if (!lecturers.length && !registration.length && !review.length) return null;
  const list = (items: { id: string; label: string; href: string; requirements: string[] }[]) => (
    <ul className={styles.requirements}>{items.map((item) => (
      <li key={item.id}><Link href={item.href} className={styles.textLink}>{item.label}</Link>: {item.requirements.join("; ")}</li>
    ))}</ul>
  );
  return (
    <section className={`${ui.panel} ${styles.checks}`} aria-labelledby="outstanding">
      <h2 id="outstanding" className={styles.title}>Outstanding requirements</h2>
      <div className={styles.owners}>
        {lecturers.map((person) => (
          <div key={person.id ?? "unassigned"}><h3>{person.name}</h3>{list(person.groups)}</div>
        ))}
        {registration.length > 0 && <div><h3>Registration corrections</h3>
          <p className={styles.note}>Correct these through course registration. They are not lecturer tasks.</p>{list(registration)}</div>}
        {review.length > 0 && <div><h3>Administrator review</h3>{list(review)}</div>}
      </div>
    </section>
  );
}

function ModuleProgress({ detail }: { detail: CohortDetail }) {
  return (
    <>
      <Outstanding detail={detail}/>
      <section className={`${ui.panel} ${styles.panel}`} aria-labelledby="module-groups">
        <div className={`${ui.panelHeading} ${styles.rosterHeader}`}><h2 id="module-groups" className={styles.title}>Module Groups</h2></div>
        <div className={ui.tableWrap} tabIndex={0} role="region" aria-label="Module groups in this semester">
          <table className={`${ui.table} ${styles.table}`}>
            <thead><tr>
              {["Module", "Lecturer", "Assessment release", "Marks entered", "Readiness", "Outstanding", "Action"]
                .map((heading) => <th key={heading} scope="col">{heading}</th>)}
            </tr></thead>
            <tbody>
              {detail.groups.map((group) => (
                <tr key={group.id}>
                  <td className={styles.module}><strong>{group.name}</strong>
                    <small>{group.code} · Group {group.groupNumber} · {group.cohortStudents} students
                      {group.enrolled !== group.cohortStudents ? ` of ${group.enrolled} enrolled` : ""}</small></td>
                  <td className={styles.lecturers}>{group.lecturers.map((person) => person.name).join(", ") || "Unassigned"}</td>
                  <Release group={group}/>
                  <Marks group={group}/>
                  <td><StatusBadge status={group.status}/></td>
                  <td>{group.requirements.length
                    ? <ul className={styles.requirements}>{group.requirements.map((item) => <li key={item.owner + item.text}>{item.text}</li>)}</ul>
                    : <span className={ui.muted}>None</span>}</td>
                  <td><Link href={group.href} prefetch={false} className={styles.reviewLink}
                    aria-label={`View details for ${group.name}, group ${group.groupNumber}`}>View details <PortalIcon name="arrow" size={15}/></Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

// The action appears only when the server-side plan allows publication; it is re-checked at submission.
// It stays mounted after publication so its confirmation message remains visible.
function Publication({ detail }: { detail: Detail }) {
  const { programme, intake, semester, version, publication } = detail;
  return <PublishSemester cohort={{ programme, intake, semester }} version={version}
    summary={publication.ok ? publication.summary : null}/>;
}

export default async function SemesterReview({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const detail = await getSemesterReview(await searchParams).catch((error: unknown) => {
    if (error instanceof ReadinessServiceError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  const { programme, intake, semester, period, status, partiallyPublished, counts, progress, message, links, nav } = detail;
  return (
    <>
      <Breadcrumbs back={links.board} code="Semester Review"/>
      <header className={styles.header}>
        <div>
          <div className={styles.headingRow}><h1 className={ui.heading}>{programme}</h1>
            <StatusBadge status={status}/>{partiallyPublished && <PartialBadge/>}</div>
          <p>Intake {intake} · Semester {semester}{period
            ? ` · Year ${period.year}, Semester ${period.term}` : " · Unmapped semester label"}</p>
        </div>
        <Link href={links.board} className={ui.secondaryButton}>← Back to Examination Results</Link>
      </header>
      <section className={`${ui.panel} ${styles.panel}`} aria-labelledby="semester-progress">
        <div className={styles.workflow} data-status={status}>
          <PortalIcon name={status === "PUBLISHED" ? "lock" : status === "READY" ? "check" : "clock"} size={18}/>
          <div>
            <h2 id="semester-progress" className={styles.title}>{progress.done} of {progress.total} module groups ready or published</h2>
            <p>{message}</p>
            {partiallyPublished && <p className={styles.note}>Module groups published earlier remain unchanged.</p>}
            <Publication detail={detail}/>
          </div>
        </div>
        <div className={styles.summaryPanel}>
          <progress className={ui.progress} value={progress.done} max={Math.max(progress.total, 1)}
            aria-label={`${progress.done} of ${progress.total} module groups ready or published`}/>
          <dl className={styles.publicationFacts}>
            <div><dt>Students</dt><dd>{counts.students}</dd></div>
            <div><dt>Enrolments</dt><dd>{counts.enrolments}</dd></div>
            <div><dt>Published</dt><dd>{counts.published}</dd></div>
            <div><dt>Ready</dt><dd>{counts.ready}</dd></div>
            <div><dt>Blocked</dt><dd>{counts.blocked}</dd></div>
          </dl>
        </div>
      </section>
      <ReviewTabs current={nav.tab} progress={links.progress} students={links.students}/>
      {nav.tab === "students"
        ? <CohortStudents columns={detail.columns} rows={detail.rows}/>
        : <ModuleProgress detail={detail}/>}
    </>
  );
}
