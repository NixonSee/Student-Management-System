"use client";

import Link from "next/link";
import ui from "@/components/shared/portal-theme.module.css";
import PortalIcon from "@/components/shared/PortalIcon";
import PortalMetric from "@/components/shared/PortalMetric";
import { useState, type FormEvent } from "react";
import { createAssessmentAction, updateAssessmentAction, deleteAssessmentAction } from "@/lib/lecturer/server/actions";
import { assessmentTypes, assessmentTypeLabels, type Course, type Assessment, type Mark } from "@/lib/lecturer/types";
import AssessmentStatusBadge from "./AssessmentStatusBadge";
import { canManageAssessment, totalWeight, validateAssessment, type AssessmentInput } from "@/lib/lecturer/assessment-validation";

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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [listError, setListError] = useState("");
  const [input, setInput] = useState<AssessmentInput>(initialInput);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [busy, setBusy] = useState(false);

  const otherAssessments = courseAssessments.filter((item) => item.id !== editingId);
  const remainingWeight = (10000 - Math.round(totalWeight(otherAssessments) * 100)) / 100;

  function openEdit(assessment: Assessment) {
    setEditingId(assessment.id);
    setInput({ name: assessment.name, type: assessment.type, maxMark: String(assessment.maxMark), weight: String(assessment.weight) });
    setError("");
    setListError("");
    setMessage("");
    setFormOpen(true);
  }

  async function handleDelete(assessment: Assessment) {
    if (busy || formOpen) return;
    if (!window.confirm(`Delete "${assessment.name}"? This permanently removes the assessment and frees its allocated weight. This cannot be undone.`)) return;
    setBusy(true);
    setListError("");
    setMessage("");
    try {
      const result = await deleteAssessmentAction(course.id, assessment.id);
      if (!result.ok) { setListError(result.error); return; }
      setMessage("Assessment deleted successfully.");
    } catch {
      setListError("Unable to confirm deletion. Refresh and check the assessment list.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const result = validateAssessment(input, otherAssessments);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const saved = editingId
        ? await updateAssessmentAction(course.id, editingId, input)
        : await createAssessmentAction(course.id, input);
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
    setMessage(editingId ? "Assessment updated successfully." : "Assessment created successfully.");
    setEditingId(null);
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
        <button type="button" onClick={() => { setEditingId(null); setInput(initialInput); setFormOpen(true); setError(""); setListError(""); setMessage(""); }}
          disabled={busy || formOpen || usedWeight >= 100}
          className={ui.primaryButton}>
          <PortalIcon name="plus" size={17}/> Create assessment
        </button>
      </section>

      <section className={ui.metricGrid} aria-label="Assessment summary">
        <PortalMetric label="Enrolled students" tone="blue" value={course.enrolledStudents} icon="students" compact/>
        <PortalMetric label="Assessments" value={courseAssessments.length} icon="assessments" compact/>
        <PortalMetric label="Weight allocated" tone="teal" value={`${usedWeight.toFixed(2)}%`} icon="check" compact
          caption={`${(100 - usedWeight).toFixed(2)}% remaining`}
          progress={{ value: usedWeight, label: "Weight allocated" }}/>
      </section>

      {usedWeight === 100 && !formOpen && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">All 100% of assessment weight is allocated.</p>
      )}

      {message && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}

      {listError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{listError}</p>}

      {formOpen && (
        <section className={`${ui.panel} p-5 sm:p-6`}>
          <h2 className="text-lg font-semibold">{editingId ? "Edit assessment" : "Create assessment"}</h2>
          <p className="mt-1 text-sm text-slate-600">{editingId ? "Update the details and allocated weight before marks are recorded." : "The assessment is saved immediately. Marks start in Draft status until submitted."}</p>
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
                <input required type="number" min="0.01" max={remainingWeight} step="0.01" className={inputClass} value={input.weight} onChange={(e) => setInput({ ...input, weight: e.target.value })} placeholder="30" />
              </label>
            </fieldset>
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-800">{error}</p>}
            <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-4">
              <button type="button" disabled={busy} onClick={() => { setInput(initialInput); setEditingId(null); setError(""); setFormOpen(false); }} className={ui.secondaryButton}>Cancel</button>
              <button type="submit" disabled={busy} className={ui.primaryButton}>{busy ? "Saving…" : editingId ? "Save changes" : "Create assessment"}</button>
            </div>
          </form>
        </section>
      )}

      <section className={`${ui.panel} overflow-hidden`}>
        <div className={`${ui.panelHeading} flex flex-wrap items-center justify-between gap-3`}>
          <div><h2 className="text-lg font-semibold tracking-tight">Assessment list</h2>
          <p className="mt-1 text-xs text-slate-600">Only drafts without recorded scores can be edited or deleted.</p></div>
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
                  {["Assessment", "Type", "Maximum mark", "Weight", "Marks entered", "Status", "Actions"].map((heading) => (
                    <th key={heading} scope="col" >{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody >
                {visibleAssessments.map((assessment) => {
                  const entered = marks.filter((mark) => mark.assessmentId === assessment.id && mark.score !== null).length;
                  const manageable = canManageAssessment(assessment.status, entered > 0);
                  return (
                  <tr key={assessment.id}>
                    <td className="font-semibold">{assessment.name}</td>
                    <td >{assessmentTypeLabels[assessment.type]}</td>
                    <td >{assessment.maxMark}</td>
                    <td >{assessment.weight}%</td>
                    <td className="min-w-28 tabular-nums"><span className="font-medium">{entered} / {course.enrolledStudents}</span><progress className={`${ui.progress} mt-1`} value={entered} max={Math.max(1, course.enrolledStudents)} aria-label={`Saved marks for ${assessment.name}`}/></td>
                    <td><AssessmentStatusBadge status={assessment.status} /></td>
                    <td>
                      <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/lecturer/marks/${course.id}/${assessment.id}`} className={`${ui.secondaryButton} whitespace-nowrap`}>
                        {assessment.status === "DRAFT" ? "Enter marks" : assessment.status === "SUBMITTED" ? "Review & release" : "View marks"} <PortalIcon name="arrow" size={15}/>
                      </Link>
                      {manageable ? (
                        <>
                          <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-slate-400 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                            disabled={busy || formOpen} aria-label={`Edit ${assessment.name}`} title="Edit assessment" onClick={() => openEdit(assessment)}>
                            <PortalIcon name="edit" size={17}/>
                          </button>
                          <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-red-600 hover:border-red-300 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed"
                            disabled={busy || formOpen} aria-label={`Delete ${assessment.name}`} title="Delete assessment" onClick={() => handleDelete(assessment)}>
                            <PortalIcon name="trash" size={17}/>
                          </button>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500" title="Assessment details are locked">
                          <PortalIcon name="lock" size={14}/> Locked
                        </span>
                      )}
                      </div>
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
