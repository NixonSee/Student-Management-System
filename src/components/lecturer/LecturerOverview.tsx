"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { Crest, Empty, Icon, Progress, Tile } from "@/components/ui";
import { buildOverviewSummary } from "@/lib/lecturer/portal-summary";
import type { Course, Assessment, Mark } from "@/lib/lecturer/types";
import AssessmentStatusBadge from "./AssessmentStatusBadge";

const statusColors = { DRAFT: "var(--DRAFT)", SUBMITTED: "var(--SUBMITTED)", RELEASED: "var(--RELEASED)" } as const;
const statusLabels = { DRAFT: "Draft", SUBMITTED: "Submitted", RELEASED: "Released" } as const;
const taskTints = { DRAFT: "var(--butter)", SUBMITTED: "var(--sky)", RELEASED: "var(--sage)" } as const;

export default function LecturerOverview({ courses, assessments, marks, greeting, today }: {
  courses: Course[]; assessments: Assessment[]; marks: Mark[]; greeting: string; today: string;
}) {
  const summary = buildOverviewSummary(assessments, courses, marks);
  const assessmentTotal = summary.rows.length;
  const statuses = (["DRAFT", "SUBMITTED", "RELEASED"] as const).map((status) => ({
    status,
    label: statusLabels[status],
    count: summary.statusCounts[status],
    color: statusColors[status],
  }));
  const draftEnd = assessmentTotal ? summary.statusCounts.DRAFT / assessmentTotal * 100 : 0;
  const submittedEnd = assessmentTotal ? (summary.statusCounts.DRAFT + summary.statusCounts.SUBMITTED) / assessmentTotal * 100 : 0;
  const ringBackground = assessmentTotal === 0 ? "var(--mist)" :
    `conic-gradient(${statusColors.DRAFT} 0% ${draftEnd}%, ${statusColors.SUBMITTED} ${draftEnd}% ${submittedEnd}%, ${statusColors.RELEASED} ${submittedEnd}% 100%)`;
  const { savedMarks, requiredMarks } = summary;
  // Never display a rounded 100% until every required mark is saved.
  const savedPercentage = requiredMarks === 0 ? 0 : savedMarks >= requiredMarks ? 100 : Math.min(99, Math.round(savedMarks / requiredMarks * 100));
  const enrolments = courses.reduce((sum, course) => sum + course.enrolledStudents, 0);

  return (
    <>
      <section className="hello">
        <Crest className="crest-mark"/>
        <div>
          <span className="date">{today}</span>
          <h1>{greeting}</h1>
          <p>Track assessment and mark submission progress.</p>
        </div>
        <div className="acts">
          <Link href="/lecturer/marks" className="btn btn-secondary"><Icon name="book"/>My Courses</Link>
          <Link href="/lecturer/marks/submissions" className="btn btn-primary"><Icon name="inbox"/>Mark submissions</Link>
        </div>
      </section>

      <section className="tiles" aria-label="Academic summary">
        <Tile tone="feature" label="Assigned courses" value={courses.length} icon="book" sub={`${enrolments} enrolments in total`} href="/lecturer/marks"/>
        <Tile tone="sky" label="Assessments" value={assessmentTotal} icon="layers" sub={`${summary.statusCounts.DRAFT} in draft`} href="/lecturer/marks/assessments"/>
        <Tile tone="sage" label="Saved marks" value={<>{savedMarks}<small> / {requiredMarks}</small></>} icon="chart"
          sub={requiredMarks ? `${savedPercentage}% saved` : "No marks required yet"}/>
        <Tile tone="butter" label="Awaiting release" value={summary.statusCounts.SUBMITTED} icon="clock" sub="Submitted assessments" href="/lecturer/marks/submissions"/>
      </section>

      <div className="layout cols-main">
        <div className="stack">
          <section className="panel clip" aria-labelledby="needs-attention-title">
            <div className="panel-h">
              <div>
                <h2 id="needs-attention-title">Needs your attention</h2>
                <p>Assessments with missing marks or waiting for release</p>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span className={summary.tasks.length ? "badge b-warn" : "badge b-ok"}>{summary.tasks.length ? `${summary.tasks.length} pending` : "All clear"}</span>
                <Link href="/lecturer/marks/submissions" className="link">View all <Icon name="chevronRight" size={16}/></Link>
              </div>
            </div>
            {summary.tasks.length === 0 ? (
              <div className="tbl-wrap"><Empty title="All clear" icon="checkCircle">No assessments currently require your attention.</Empty></div>
            ) : (
              <ul className="list">
                {summary.tasks.slice(0, 4).map(({ assessment, course, entered, total, percentage, href }) => {
                  const action = assessment.status === "SUBMITTED" ? "Review & release" : total > 0 && entered >= total ? "Review & submit" : "Enter marks";
                  return (
                    <li key={assessment.id}>
                      <Link className="li" href={href} aria-label={`${action}: ${assessment.name}, ${course.name}`}>
                        <span className="sq" style={{ "--c": taskTints[assessment.status] } as CSSProperties}>
                          <Icon name={assessment.status === "SUBMITTED" ? "publish" : "pen"} size={19}/>
                        </span>
                        <div className="grow">
                          <b>{assessment.name}, {course.name}</b>
                          <small>{action} · {entered} / {total} marks saved</small>
                        </div>
                        <div className="hide-sm" style={{ width: 170, flex: "none" }}>
                          <Progress value={percentage} label={`Saved marks for ${assessment.name}, ${course.name}`} tone={percentage === 100 ? "ok" : "warn"} showValue/>
                        </div>
                        <AssessmentStatusBadge status={assessment.status}/>
                        <Icon name="chevronRight" className="chev"/>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="panel" aria-labelledby="course-progress-title">
            <div className="panel-h">
              <div><h2 id="course-progress-title">Mark entry by course</h2><p>Saved marks against marks required</p></div>
            </div>
            <div className="panel-b stack" style={{ gap: 16 }}>
              {summary.courseProgress.map(({ course, total, entered, remaining, percentage }) => (
                <div key={course.id}>
                  <div className="prog-head">
                    <Link href={`/lecturer/marks/${course.id}`} className="name-link">{course.name}</Link>
                    <small>{entered} / {total} ({total ? `${percentage}%` : "—"})</small>
                  </div>
                  {total > 0 ? <Progress value={Math.min(entered, total)} max={total} tone={percentage === 100 ? "ok" : percentage < 70 ? "warn" : undefined}
                    label={`${course.name}: ${entered} saved marks, ${remaining} remaining`}/> :
                    <p className="hint">No assessments yet</p>}
                </div>
              ))}
              {summary.courseProgress.length === 0 && <p className="hint">No assigned courses.</p>}
              <p className="hint">Counts include saved marks across all assessments, not final course results.</p>
            </div>
          </section>
        </div>

        <aside className="stack">
          <section className="panel" aria-labelledby="assessment-status-title">
            <div className="panel-h"><h2 id="assessment-status-title">Assessment status</h2></div>
            <div className="ringwrap">
              <div className="ring-chart" style={{ background: ringBackground }} role="img"
                aria-label={`${summary.statusCounts.DRAFT} draft, ${summary.statusCounts.SUBMITTED} submitted and ${summary.statusCounts.RELEASED} released assessments`}>
                <div aria-hidden="true"><strong>{assessmentTotal}</strong>assessments</div>
              </div>
            </div>
            <ul className="legend">
              {statuses.map(({ status, label, count, color }) => (
                <li key={status}>
                  <div>
                    <i style={{ "--c": color } as CSSProperties}/>{label}
                    <b><span className="pct">{assessmentTotal ? Math.round(count / assessmentTotal * 100) : 0}%</span> · {count}</b>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
