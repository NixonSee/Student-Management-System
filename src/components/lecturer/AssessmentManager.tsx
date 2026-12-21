"use client";

import Link from "next/link";
import ui from "@/components/shared/portal-theme.module.css";
import PortalIcon from "@/components/shared/PortalIcon";
import PortalMetric from "@/components/shared/PortalMetric";
import { useState, type FormEvent } from "react";
import { createAssessmentAction } from "@/lib/lecturer/server/actions";
import { assessmentTypes, assessmentTypeLabels, type Course, type Assessment, type Mark } from "@/lib/lecturer/types";
import AssessmentStatusBadge from "./AssessmentStatusBadge";
import { totalWeight, validateAssessment, type AssessmentInput } from "@/lib/lecturer/assessment-validation";

const initialInput: AssessmentInput = { name: "", type: "ASSIGNMENT", maxMark: "", weight: "" };

const inputClass = ui.field;

export default function AssessmentManager({ course, assessments, marks }: { course: Course; assessments: Assessment[]; marks: Mark[] }) {
  const courseAssessments = assessments.filter((item) => item.courseId === course.id);
  const usedWeight = totalWeight(courseAssessments);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const visibleAssessments = courseAssessments.filter((item) =>
    (statusFilter === "all" || item.status === statusFilter) &&
    `${item.name} ${assessmentTypeLabels[item.type]}`.toLowerCase().includes(search.trim().toLowerCase())
  );
  const [formOpen, setFormOpen] = useState(false);
  const [input, setInput] = useState<AssessmentInput>(initialInput);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const result = validateAssessment(input, courseAssessments);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const saved = await createAssessmentAction(course.id, input);
      if (!saved.ok) { setError(saved.error); return; }
    } catch {
      setError("Unable to confirm the save. Refresh and check the assessment list.");
      return;
    } finally {
      setBusy(false);
    }
    setInput(initialInput);
    setSearch("");
    setStatusFilter("all");
    setError("");
    setFormOpen(false);
    setMessage("Assessment created successfully.");
  }

  return (
    <>
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link href="/lecturer/marks" className={`font-medium hover:underline ${ui.brandText}`}>My courses</Link>
        <span className="mx-2 text-slate-400">/</span>
        <span className="text-slate-600">{course.code}</span>
      </nav>

      <section className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className={ui.heading}>Assessments</h1>
          <p className="mt-2 text-lg font-semibold">{course.name}</p>
          <p className="mt-1 text-sm text-slate-600">{course.code} · {course.semester} · Group {course.groupNumber}</p>
        </div>
        <button type="button" onClick={() => { setFormOpen(true); setError(""); setMessage(""); }}
          disabled={formOpen || usedWeight >= 100}
          className={ui.primaryButton}>
          <PortalIcon name="plus" size={17}/> Create assessment
        </button>
      </section>

      <section className="grid gap-4 sm:grid-cols-3" aria-label="Assessment summary">
        <PortalMetric label="Enrolled students" value={course.enrolledStudents} icon="students"/>
        <PortalMetric label="Assessments" value={courseAssessments.length} icon="assessments"/>
        <article className={`${ui.panel} ${ui.metric}`}>
          <div className="flex items-center justify-between gap-2"><p className="text-sm font-medium text-slate-600">Weight allocated</p><span className={ui.metricIcon}><PortalIcon name="check"/></span></div>
          <p className={ui.metricValue}>{usedWeight.toFixed(2)}<span className="text-lg">%</span></p>
          <progress aria-label="Weight allocated" max={100} value={usedWeight} className={`mt-2 ${ui.progress}`} />
          <p className="mt-1 text-xs text-slate-500">{(100 - usedWeight).toFixed(2)}% remaining</p>
        </article>
      </section>

      {usedWeight === 100 && !formOpen && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">All 100% of assessment weight is allocated.</p>
      )}

      {message && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}

      {formOpen && (
        <section className={`${ui.panel} p-5 sm:p-6`}>
          <h2 className="text-lg font-semibold">Create assessment</h2>
          <p className="mt-1 text-sm text-slate-600">New assessments start in Draft status.</p>
          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
            <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">Assessment name
                <input required maxLength={255} autoFocus className={inputClass} value={input.name} onChange={(e) => setInput({ ...input, name: e.target.value })} placeholder="e.g. Assignment 2" />
              </label>
              <label className="text-sm font-medium">Assessment type
                <select className={inputClass} value={input.type} onChange={(e) => setInput({ ...input, type: e.target.value })}>
                  {assessmentTypes.map((type) => <option key={type} value={type}>{assessmentTypeLabels[type]}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">Maximum mark
                <input required type="number" min="0.01" max="99999.99" step="0.01" className={inputClass} value={input.maxMark} onChange={(e) => setInput({ ...input, maxMark: e.target.value })} placeholder="100" />
              </label>
              <label className="text-sm font-medium">Weight (%)
                <input required type="number" min="0.01" max={100 - usedWeight} step="0.01" className={inputClass} value={input.weight} onChange={(e) => setInput({ ...input, weight: e.target.value })} placeholder="30" />
              </label>
            </fieldset>
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-800">{error}</p>}
            <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-4">
              <button type="button" disabled={busy} onClick={() => { setInput(initialInput); setError(""); setFormOpen(false); }} className={ui.secondaryButton}>Cancel</button>
              <button type="submit" disabled={busy} className={ui.primaryButton}>{busy ? "Creating…" : "Create draft"}</button>
            </div>
          </form>
        </section>
      )}

      <section className={`${ui.panel} overflow-hidden`}>
        <div className={`${ui.panelHeading} flex flex-wrap items-center justify-between gap-3`}>
          <h2 className="text-lg font-semibold tracking-tight">Assessment list</h2>
          <Link href="/lecturer/marks/assessments" className={`${ui.brandText} text-sm font-semibold hover:underline`}>All assessments</Link>
        </div>
        <div className={ui.filterBar}>
          <label className="text-sm font-medium">Search assessments
            <input type="search" className={ui.field} placeholder="Assessment name or type" value={search} onChange={(event) => setSearch(event.target.value)}/>
          </label>
          <label className="text-sm font-medium">Status
            <select className={ui.field} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="all">All statuses</option><option value="DRAFT">Draft</option><option value="SUBMITTED">Submitted</option><option value="RELEASED">Released</option>
            </select>
          </label>
        </div>
        {courseAssessments.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500">No assessments yet. Create the first assessment.</p>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead >
                <tr>
                  {["Assessment", "Type", "Maximum mark", "Weight", "Marks entered", "Status", "Action"].map((heading) => (
                    <th key={heading} scope="col" >{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody >
                {visibleAssessments.map((assessment) => {
                  const entered = marks.filter((mark) => mark.assessmentId === assessment.id && mark.score !== null).length;
                  return (
                  <tr key={assessment.id}>
                    <td className="font-semibold">{assessment.name}</td>
                    <td >{assessmentTypeLabels[assessment.type]}</td>
                    <td >{assessment.maxMark}</td>
                    <td >{assessment.weight}%</td>
                    <td className="min-w-28 tabular-nums"><span className="font-medium">{entered} / {course.enrolledStudents}</span><progress className={`${ui.progress} mt-1`} value={entered} max={Math.max(1, course.enrolledStudents)} aria-label={`Saved marks for ${assessment.name}`}/></td>
                    <td><AssessmentStatusBadge status={assessment.status} /></td>
                    <td>
                      <Link href={`/lecturer/marks/${course.id}/${assessment.id}`} className={`${ui.secondaryButton} whitespace-nowrap`}>
                        {assessment.status === "DRAFT" ? "Enter marks" : assessment.status === "SUBMITTED" ? "Review & release" : "View marks"} <PortalIcon name="arrow" size={15}/>
                      </Link>
                    </td>
                  </tr>
                  );
                })}
                {!visibleAssessments.length && <tr><td colSpan={7} className={`text-center ${ui.muted}`}>No assessments match your filters.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        <p role="status" className={`px-6 py-4 text-xs ${ui.muted}`}>Showing {visibleAssessments.length} of {courseAssessments.length} assessments</p>
      </section>
    </>
  );
}
