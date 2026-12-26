"use client";

import Link from "next/link";
import { useState } from "react";
import PortalIcon from "@/components/shared/PortalIcon";
import PortalMetric from "@/components/shared/PortalMetric";
import ui from "@/components/shared/portal-theme.module.css";
import { assessmentTypeLabels, type AssessmentStatus, type Course, type Assessment, type Mark } from "@/lib/lecturer/types";
import styles from "./assessment-workspace.module.css";
import courseStyles from "./course-catalog.module.css";
import { courseAccent } from "@/lib/lecturer/course-accent";
import { buildAssessmentRows } from "@/lib/lecturer/portal-summary";
import AssessmentStatusBadge from "./AssessmentStatusBadge";

const filters: { value: "all" | AssessmentStatus; label: string }[] = [
  { value: "all", label: "All" }, { value: "DRAFT", label: "Draft" }, { value: "SUBMITTED", label: "Submitted" }, { value: "RELEASED", label: "Released" },
];

export default function AssessmentWorkspace({ mode, courses, assessments, marks }: { mode: "assessments" | "submissions"; courses: Course[]; assessments: Assessment[]; marks: Mark[] }) {
  const [search, setSearch] = useState("");
  const [courseId, setCourseId] = useState("all");
  const [status, setStatus] = useState<"all" | AssessmentStatus>("all");
  const submissionMode = mode === "submissions";
  const rows = buildAssessmentRows(assessments, courses, marks);
  const scopedRows = rows.filter(({ course, assessment }) => (courseId === "all" || course.id === courseId) &&
    `${assessment.name} ${course.name} ${course.code} ${assessmentTypeLabels[assessment.type]}`.toLowerCase().includes(search.trim().toLowerCase()));
  const filtered = scopedRows.filter(({ assessment }) => status === "all" || assessment.status === status);
  const count = (value: AssessmentStatus) => rows.filter(({ assessment }) => assessment.status === value).length;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className={ui.heading}>{submissionMode ? "Mark Submission" : "Assessments"}</h1>
          <p className={`mt-2 text-sm ${ui.muted}`}>{submissionMode ? "Track saved marks, submit completed assessments and release marks." : "Review assessment types, maximum marks and allocated weight across your courses."}</p>
        </div>
        {!submissionMode && <Link href={courseId === "all" ? "/lecturer/marks" : `/lecturer/marks/${courseId}`} className={ui.primaryButton}><PortalIcon name="course" size={17}/> {courseId === "all" ? "Choose a course" : "Manage course"}</Link>}
      </header>
      {submissionMode && <section className={ui.metricGrid} aria-label="Submission status">
        <PortalMetric label="Draft" tone="amber" value={count("DRAFT")} icon="assessments" caption="Editable" compact/>
        <PortalMetric label="Submitted" tone="blue" value={count("SUBMITTED")} icon="clock" caption="Awaiting release" compact/>
        <PortalMetric label="Released" tone="teal" value={count("RELEASED")} icon="check" caption="Read-only" compact/>
      </section>}
      <section className={`${ui.panel} overflow-hidden`}>
        <div className={styles.toolbar}>
          <div className={styles.statusTabs} role="group" aria-label="Filter by assessment status">
            {filters.map(({ value, label }) => <button key={value} type="button" data-status={value} aria-pressed={status === value} onClick={() => setStatus(value)} className={styles.statusTab}>
              {label}<span className={styles.statusCount}>{value === "all" ? scopedRows.length : scopedRows.filter(({ assessment }) => assessment.status === value).length}</span>
            </button>)}
          </div>
          <div className={styles.filters}>
            <label className="text-sm font-medium">Search
              <span className={styles.searchWrap}>
                <PortalIcon name="search" size={16} className={styles.searchIcon}/>
                <input className={`${ui.field} ${styles.searchField}`} type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Assessment or course"/>
              </span>
            </label>
            <label className="text-sm font-medium">Course
              <select value={courseId} className={ui.field} onChange={(event) => setCourseId(event.target.value)}>
                <option value="all">All assigned courses</option>
                {courses.map((course) => <option key={course.id} value={course.id}>{course.name} · Group {course.groupNumber}</option>)}
              </select>
            </label>
          </div>
        </div>
        <div className={ui.tableWrap}>
          <table className={`${ui.table} ${ui.compactTable}`}>
            <thead><tr>{(submissionMode ? ["Assessment", "Course", "Saved marks", "Status", "Action"] : ["Assessment", "Course", "Max mark", "Weight", "Status", "Action"]).map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>
              {filtered.map(({ assessment, course, entered, total, percentage, href }) => (
                <tr key={assessment.id}>
                  <td><p className="font-semibold">{assessment.name}</p><p className={`text-xs mt-1 ${ui.muted}`}>{assessmentTypeLabels[assessment.type]}</p></td>
                  <td>
                    <div className={styles.courseCell}>
                      <span className={courseStyles.courseBadge} data-accent={courseAccent(course.id)}><PortalIcon name="course" size={17}/></span>
                      <div className={styles.courseDetails}>
                        <Link className={`font-medium hover:underline ${ui.brandText}`} href={`/lecturer/marks/${course.id}`}>{course.name}</Link>
                        <p className={`mt-1 text-xs ${ui.muted}`}>Group {course.groupNumber}</p>
                      </div>
                    </div>
                  </td>
                  {submissionMode ? <td className="min-w-36"><div className="flex gap-2 justify-between"><span className="tabular-nums font-medium">{entered}/{total}</span><span className={`tabular-nums ${ui.muted}`}>{percentage}%</span></div><progress className={`${ui.progress} mt-1`} aria-label={`Saved marks for ${assessment.name}`} value={percentage} max={100}/></td> :
                    <><td className="tabular-nums">{assessment.maxMark}</td><td className="tabular-nums">{assessment.weight}%</td></>}
                  <td><AssessmentStatusBadge status={assessment.status}/></td>
                  <td><Link href={href} className={`${ui.secondaryButton} whitespace-nowrap`}>{assessment.status === "DRAFT" ? "Enter marks" : assessment.status === "SUBMITTED" ? "Review & release" : "View marks"} <PortalIcon name="arrow" size={15}/></Link></td>
                </tr>
              ))}
              {!filtered.length && <tr><td colSpan={submissionMode ? 5 : 6} className={`text-center ${ui.muted}`}>No assessments match your filters.</td></tr>}
            </tbody>
          </table>
        </div>
        <p role="status" className={`px-6 py-4 text-xs ${ui.muted}`}>Showing {filtered.length} of {rows.length} assessments · counts reflect saved marks</p>
      </section>
    </>
  );
}
