import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon, Progress } from "@/components/ui";
import CohortStudents from "@/components/results/CohortStudents";
import PublishSemester from "@/components/results/PublishSemester";
import { Breadcrumbs, PartialBadge, ReviewTabs, StatusBadge } from "@/components/results/ResultsNav";
import type { CohortDetail } from "@/lib/results/cohort-dashboard";
import type { SearchParams } from "@/lib/results/dashboard";
import { getSemesterReview } from "@/lib/results/server";
import { ReadinessServiceError } from "@/lib/results/server/service";

type Detail = Awaited<ReturnType<typeof getSemesterReview>>;
type Group = CohortDetail["groups"][number];

function Release({ group }: { group: Group }) {
  if (!group.assessmentCount) return <td style={{ color: "var(--bad)", fontWeight: 600 }}>No assessments</td>;
  return (
    <td style={{ minWidth: 160 }}>
      <div className="prog-head"><span>{group.releasedCount} of {group.assessmentCount} released</span></div>
      <Progress value={group.releasedCount} max={group.assessmentCount} tone={group.releasedCount === group.assessmentCount ? "ok" : "warn"}
        label={`${group.releasedCount} of ${group.assessmentCount} assessments released`}/>
      <small style={{ marginTop: 4 }}>{group.releasedWeight === null ? "Invalid weight" : `${group.releasedWeight}% of weight`}</small>
    </td>
  );
}

// Marking completeness is separate from release: unreleased assessments are never counted as missing marks.
function Marks({ group }: { group: Group }) {
  if (!group.releasedCount) return <td className="muted">Awaiting release</td>;
  const missing = group.marksExpected - group.marksEntered;
  return (
    <td className="wrap" style={{ minWidth: 130 }}>
      <b style={missing ? { color: "var(--bad)" } : undefined}>{group.marksEntered} of {group.marksExpected}</b>
      <small style={missing ? { color: "var(--bad)" } : undefined}>{missing ? `${missing} missing` : "Complete"}{group.releasePending ? " · released assessments only" : ""}</small>
    </td>
  );
}

function Outstanding({ detail }: { detail: CohortDetail }) {
  const { lecturers, registration, review } = detail.outstanding;
  if (!lecturers.length && !registration.length && !review.length) return null;
  const list = (items: { id: string; label: string; href: string; requirements: string[] }[]) => (
    <ul className="bullets">{items.map((item) => (
      <li key={item.id}><Link href={item.href} className="link" style={{ fontSize: 13.5 }}>{item.label}</Link>: {item.requirements.join("; ")}</li>
    ))}</ul>
  );
  const owner = (key: string, icon: "user" | "alert" | "shield", title: string, body: ReactNode, tint: string) => (
    <li key={key} className="li" style={{ alignItems: "flex-start" }}>
      <span className="sq" style={{ "--c": tint } as CSSProperties}><Icon name={icon} size={19}/></span>
      <div className="grow"><b>{title}</b>{body}</div>
    </li>
  );
  return (
    <section className="panel mb" aria-labelledby="outstanding">
      <div className="panel-h"><div><h2 id="outstanding">Outstanding requirements</h2><p>Grouped by who needs to act</p></div></div>
      <ul className="list">
        {lecturers.map((person) => owner(person.id ?? "unassigned", "user", person.name, list(person.groups), "var(--butter)"))}
        {registration.length > 0 && owner("registration", "alert", "Registration corrections",
          <><small>Correct these through course registration. They are not lecturer tasks.</small>{list(registration)}</>, "var(--peach)")}
        {review.length > 0 && owner("review", "shield", "Administrator review", list(review), "var(--sky)")}
      </ul>
    </section>
  );
}

function ModuleProgress({ detail }: { detail: CohortDetail }) {
  return (
    <>
      <Outstanding detail={detail}/>
      <section className="panel clip" aria-labelledby="module-groups">
        <div className="panel-h"><div><h2 id="module-groups">Module Groups</h2><p>Read-only readiness for each teaching group in this semester</p></div></div>
        <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Module groups in this semester">
          <table className="tbl compact">
            <thead><tr>
              {["Module", "Lecturer", "Assessment release", "Marks entered", "Readiness", "Outstanding"]
                .map((heading) => <th key={heading} scope="col">{heading}</th>)}
              <th scope="col" className="r">Action</th>
            </tr></thead>
            <tbody>
              {detail.groups.map((group) => (
                <tr key={group.id}>
                  <td className="wrap" style={{ minWidth: 180 }}><b>{group.name}</b>
                    <small className="meta-line"><span>{group.code} · Group {group.groupNumber}</span> <span>{group.cohortStudents} students
                      {group.enrolled !== group.cohortStudents ? ` of ${group.enrolled} enrolled` : ""}</span></small></td>
                  <td className="people">{group.lecturers.length
                    ? group.lecturers.map((person) => <span key={person.id}>{person.name}</span>)
                    : <span className="muted">Unassigned</span>}</td>
                  <Release group={group}/>
                  <Marks group={group}/>
                  <td><StatusBadge status={group.status}/></td>
                  <td className="wrap" style={{ minWidth: 140 }}>{group.requirements.length
                    ? <ul className="bullets" style={{ marginTop: 0 }}>{group.requirements.map((item) => <li key={item.owner + item.text}>{item.text}</li>)}</ul>
                    : <span className="muted">None</span>}</td>
                  <td className="r"><Link href={group.href} prefetch={false} className="link action-link"
                    aria-label={`View details for ${group.name}, group ${group.groupNumber}`}>View details<Icon name="chevronRight" size={16}/></Link></td>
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
// Success is confirmed with a toast; publication errors stay inline next to the action.
function Publication({ detail }: { detail: Detail }) {
  const { programme, intake, semester, version, publication } = detail;
  return <PublishSemester cohort={{ programme, intake, semester }} version={version}
    summary={publication.ok ? publication.summary : null}/>;
}

const workflowTones = { BLOCKED: "bad", READY: "info", DRAFT: "info", PUBLISHED: "ok" } as const;

export default async function SemesterReview({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const detail = await getSemesterReview(await searchParams).catch((error: unknown) => {
    if (error instanceof ReadinessServiceError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  const { programme, intake, semester, period, status, partiallyPublished, counts, progress, message, links, nav } = detail;
  return (
    <>
      <Breadcrumbs back={links.board} code="Semester Review"/>
      <header className="ph">
        <div>
          <div className="title-row"><h1>{programme}</h1>
            <StatusBadge status={status}/>{partiallyPublished && <PartialBadge/>}</div>
          <p>Intake {intake} · Semester {semester}{period ? "" : " · Unmapped semester label"}</p>
        </div>
        <div className="acts"><Link href={links.board} className="btn btn-secondary"><Icon name="arrowLeft"/>Back to Examination Results</Link></div>
      </header>
      <section className="panel mb" aria-labelledby="semester-progress">
        <div className="panel-h">
          <div>
            <h2 id="semester-progress">{progress.done} of {progress.total} module groups ready or published</h2>
            <p>Publication covers every remaining module group in this programme, intake and semester.</p>
          </div>
        </div>
        <div className="panel-b stack" style={{ gap: 16 }}>
          <Progress value={progress.done} max={Math.max(progress.total, 1)} showValue tone={status === "BLOCKED" ? "warn" : "ok"}
            label={`${progress.done} of ${progress.total} module groups ready or published`}/>
          <dl className="facts">
            <div><dt>Students</dt><dd>{counts.students}</dd></div>
            <div><dt>Enrolments</dt><dd>{counts.enrolments}</dd></div>
            <div><dt>Published</dt><dd>{counts.published}</dd></div>
            <div><dt>Ready</dt><dd>{counts.ready}</dd></div>
            <div><dt>Blocked</dt><dd>{counts.blocked}</dd></div>
          </dl>
          <div className={`note ${workflowTones[status]}`}>
            <Icon name={status === "PUBLISHED" ? "lock" : status === "READY" ? "checkCircle" : status === "BLOCKED" ? "alert" : "clock"}/>
            <div>
              <p>{message}</p>
              {partiallyPublished && <p style={{ fontWeight: 500 }}>Module groups published earlier remain unchanged.</p>}
            </div>
          </div>
          <Publication detail={detail}/>
        </div>
      </section>
      <ReviewTabs current={nav.tab} progress={links.progress} students={links.students}/>
      {nav.tab === "students"
        ? <CohortStudents columns={detail.columns} rows={detail.rows}/>
        : <ModuleProgress detail={detail}/>}
    </>
  );
}
