"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { Icon, Progress, Tile } from "@/components/ui";
import SelectMenu from "@/components/ui/SelectMenu";
import { assessmentTypeLabels, type AssessmentStatus, type Course, type Assessment, type Mark } from "@/lib/lecturer/types";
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
  const title = submissionMode ? "Mark Submission" : "Assessments";

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/lecturer/marks/overview">Overview</Link><Icon name="chevronRight" size={14}/><span aria-current="page">{title}</span>
      </nav>
      <header className="ph">
        <div>
          <h1>{title}</h1>
          <p>{submissionMode ? "Track saved marks, submit completed assessments and release marks." : "Review assessment types, maximum marks and allocated weight across your courses."}</p>
        </div>
        {!submissionMode && <div className="acts"><Link href={courseId === "all" ? "/lecturer/marks" : `/lecturer/marks/${courseId}`} className="btn btn-primary">
          <Icon name="book"/>{courseId === "all" ? "Choose a course" : "Manage course"}</Link></div>}
      </header>
      {submissionMode && <section className="tiles" style={{ "--n": 3 } as CSSProperties} aria-label="Submission status">
        <Tile tone="butter" label="Draft" value={count("DRAFT")} icon="pen" sub="Editable"/>
        <Tile tone="sky" label="Submitted" value={count("SUBMITTED")} icon="clock" sub="Awaiting release"/>
        <Tile tone="sage" label="Released" value={count("RELEASED")} icon="checkCircle" sub="Read-only"/>
      </section>}
      <div className="tabs" role="group" aria-label="Filter by assessment status">
        {filters.map(({ value, label }) => <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}>
          {label}<i>{value === "all" ? scopedRows.length : scopedRows.filter(({ assessment }) => assessment.status === value).length}</i>
        </button>)}
      </div>
      <section className="panel clip">
        <div className="toolbar">
          <label className="searchbox">
            <span className="sr-only">Search</span>
            <Icon name="search"/>
            <input className="input" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Assessment or course"/>
          </label>
          <SelectMenu variant="pill" label="Course" value={courseId} onChange={setCourseId} options={[
            { value: "all", label: "All assigned courses" },
            ...courses.map((course) => ({ value: course.id, label: `${course.name} · Group ${course.groupNumber}` })),
          ]}/>
        </div>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr>
              <th scope="col">Assessment</th><th scope="col">Course</th>
              {submissionMode ? <th scope="col">Saved marks</th> : <><th scope="col" className="r">Max mark</th><th scope="col" className="r">Weight</th></>}
              <th scope="col">Status</th><th scope="col" className="r">Action</th>
            </tr></thead>
            <tbody>
              {filtered.map(({ assessment, course, entered, total, percentage, href }) => (
                <tr key={assessment.id}>
                  <td className="wrap" style={{ minWidth: 160 }}><Link href={href} className="name-link">{assessment.name}</Link><small>{assessmentTypeLabels[assessment.type]}</small></td>
                  <td className="wrap" style={{ minWidth: 180 }}>
                    <div className="who">
                      <span className="swatch" data-accent={courseAccent(course.id)} aria-hidden="true"/>
                      <div>
                        <Link className="name-link" href={`/lecturer/marks/${course.id}`}>{course.name}</Link>
                        <small>Group {course.groupNumber}</small>
                      </div>
                    </div>
                  </td>
                  {submissionMode ? <td style={{ minWidth: 190 }}>
                    <div className="prog-head"><span>{entered}/{total}</span><small>{percentage}%</small></div>
                    <Progress value={percentage} label={`Saved marks for ${assessment.name}`} tone={percentage === 100 ? "ok" : "warn"}/>
                  </td> :
                    <><td className="r">{assessment.maxMark}</td><td className="r strong">{assessment.weight}%</td></>}
                  <td><AssessmentStatusBadge status={assessment.status}/></td>
                  <td className="r"><Link href={href} className="btn btn-secondary btn-sm">{assessment.status === "DRAFT" ? "Enter marks" : assessment.status === "SUBMITTED" ? "Review & release" : "View marks"}<Icon name="chevronRight" size={16}/></Link></td>
                </tr>
              ))}
              {!filtered.length && <tr><td colSpan={submissionMode ? 5 : 6} className="empty-row">No assessments match your filters.</td></tr>}
            </tbody>
          </table>
        </div>
        <p role="status" className="pager">Showing {filtered.length} of {rows.length} assessments · counts reflect saved marks</p>
      </section>
    </>
  );
}
