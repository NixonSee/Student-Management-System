"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Empty, Icon, Progress } from "@/components/ui";
import { useConfirm } from "@/components/ui/Confirm";
import SelectMenu from "@/components/ui/SelectMenu";
import { useToast } from "@/components/ui/Toast";
import { createAssessmentAction, updateAssessmentAction, deleteAssessmentAction } from "@/lib/lecturer/server/actions";
import { assessmentTypes, assessmentTypeLabels, type Course, type Assessment, type Mark } from "@/lib/lecturer/types";
import AssessmentStatusBadge from "./AssessmentStatusBadge";
import { canManageAssessment, totalWeight, validateAssessment, type AssessmentInput } from "@/lib/lecturer/assessment-validation";

const initialInput: AssessmentInput = { name: "", type: "ASSIGNMENT", maxMark: "", weight: "" };
const segmentColors = ["var(--ivy)", "#5FAE83", "#9CC8AE", "#C6DFD0"];
const typeOptions = assessmentTypes.map((type) => ({ value: type, label: assessmentTypeLabels[type] }));
const statusOptions = [
  { value: "all", label: "All statuses" }, { value: "DRAFT", label: "Draft" }, { value: "SUBMITTED", label: "Submitted" }, { value: "RELEASED", label: "Released" },
];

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
  const [confirm, confirmDialog] = useConfirm();
  const toast = useToast();

  const [busy, setBusy] = useState(false);

  const otherAssessments = courseAssessments.filter((item) => item.id !== editingId);
  const remainingWeight = (10000 - Math.round(totalWeight(otherAssessments) * 100)) / 100;

  function openEdit(assessment: Assessment) {
    setEditingId(assessment.id);
    setInput({ name: assessment.name, type: assessment.type, maxMark: String(assessment.maxMark), weight: String(assessment.weight) });
    setError("");
    setListError("");
    setFormOpen(true);
  }

  async function handleDelete(assessment: Assessment) {
    if (busy || formOpen) return;
    if (!await confirm({
      title: `Delete "${assessment.name}"?`, tone: "danger", icon: "trash", confirmLabel: "Delete assessment",
      message: "This permanently removes the assessment and frees its allocated weight. This cannot be undone.",
    })) return;
    setBusy(true);
    setListError("");
    const failed = (message: string) => {
      setListError(message);
      toast({ message, tone: "bad", silent: true });
    };
    try {
      const result = await deleteAssessmentAction(course.id, assessment.id);
      if (!result.ok) { failed(result.error); return; }
      toast({ message: "Assessment deleted successfully." });
    } catch {
      failed("Unable to confirm deletion. Refresh and check the assessment list.");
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
    toast({ message: editingId ? "Assessment updated successfully." : "Assessment created successfully." });
    setEditingId(null);
  }

  return (
    <>
      <nav aria-label="Breadcrumb" className="crumbs">
        <Link href="/lecturer/marks">My Courses</Link><Icon name="chevronRight" size={14}/>
        <span aria-current="page">{course.code}</span>
      </nav>

      <header className="ph">
        <div>
          <h1>{course.name}</h1>
          <p>{course.code} · {course.semester} · Group {course.groupNumber} · <strong>{course.enrolledStudents} enrolled students</strong></p>
        </div>
        <div className="acts">
          <button type="button" onClick={() => { setEditingId(null); setInput(initialInput); setFormOpen(true); setError(""); setListError(""); }}
            disabled={busy || formOpen || usedWeight >= 100}
            className="btn btn-primary">
            <Icon name="plus"/>Create assessment
          </button>
        </div>
      </header>

      <section className="panel mb" aria-labelledby="weight-title">
        <div className="panel-h">
          <div>
            <h2 id="weight-title">Weight allocated</h2>
            <p>{usedWeight.toFixed(2)}% of 100% assigned across {courseAssessments.length} assessment{courseAssessments.length === 1 ? "" : "s"} · {(100 - usedWeight).toFixed(2)}% remaining</p>
          </div>
          <b style={{ fontSize: 26, letterSpacing: "-.02em" }}>{usedWeight.toFixed(2)}%</b>
        </div>
        <div className="panel-b">
          <div role="progressbar" aria-label="Weight allocated" aria-valuemin={0} aria-valuemax={100} aria-valuenow={usedWeight}
            style={{ display: "flex", gap: 4, height: 16, borderRadius: 999, overflow: "hidden", background: "var(--mist)" }}>
            {courseAssessments.map((item, index) => (
              <span key={item.id} title={`${item.name} ${item.weight}%`} style={{ flex: `0 0 ${item.weight}%`, background: segmentColors[index % segmentColors.length] }}/>
            ))}
          </div>
          {courseAssessments.length > 0 && (
            <div style={{ display: "flex", gap: "6px 18px", flexWrap: "wrap", marginTop: 12, fontSize: 13.5, fontWeight: 600 }} className="muted">
              {courseAssessments.map((item, index) => (
                <span key={item.id} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <i className="swatch" style={{ background: segmentColors[index % segmentColors.length] }}/>{item.name} {item.weight}%
                </span>
              ))}
              {usedWeight < 100 && <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><i className="swatch"/>Unassigned {(100 - usedWeight).toFixed(2)}%</span>}
            </div>
          )}
        </div>
      </section>

      {usedWeight === 100 && !formOpen && (
        <p className="note ok mb"><Icon name="checkCircle"/><span>All 100% of assessment weight is allocated.</span></p>
      )}

      {listError && <p role="alert" className="note bad mb"><Icon name="alert"/><span>{listError}</span></p>}

      {formOpen && (
        <section className="panel mb" aria-labelledby="assessment-form-title">
          <div className="panel-h">
            <div>
              <h2 id="assessment-form-title">{editingId ? "Edit assessment" : "Create assessment"}</h2>
              <p>{editingId ? "Update the details and allocated weight before marks are recorded." : "The assessment is saved immediately. Marks start in Draft status until submitted."}</p>
            </div>
          </div>
          <form onSubmit={handleSubmit} noValidate className="panel-b stack" style={{ gap: 18 }}>
            <fieldset disabled={busy} className="form-grid">
              <div className="field">
                <label htmlFor="assessment-name">Assessment name</label>
                <input id="assessment-name" required maxLength={255} autoFocus className="input" value={input.name} onChange={(e) => setInput({ ...input, name: e.target.value })} placeholder="e.g. Assignment 2"/>
              </div>
              <div className="field">
                <label id="assessment-type-label" htmlFor="assessment-type">Assessment type</label>
                <SelectMenu id="assessment-type" labelledBy="assessment-type-label" options={typeOptions} value={input.type}
                  onChange={(type) => setInput({ ...input, type })} disabled={busy}/>
              </div>
              <div className="field">
                <label htmlFor="assessment-max">Maximum mark</label>
                <input id="assessment-max" required type="number" min="0.01" max="99999.99" step="0.01" className="input" value={input.maxMark} onChange={(e) => setInput({ ...input, maxMark: e.target.value })} placeholder="100"/>
              </div>
              <div className="field">
                <label htmlFor="assessment-weight">Weight (%)</label>
                <input id="assessment-weight" required type="number" min="0.01" max={remainingWeight} step="0.01" className="input" value={input.weight} onChange={(e) => setInput({ ...input, weight: e.target.value })} placeholder="30" aria-describedby="assessment-weight-hint"/>
                <span className="hint" id="assessment-weight-hint">Up to {remainingWeight.toFixed(2)}% available</span>
              </div>
            </fieldset>
            {error && <p role="alert" className="note bad"><Icon name="alert"/><span>{error}</span></p>}
            <div className="form-actions">
              <button type="button" disabled={busy} onClick={() => { setInput(initialInput); setEditingId(null); setError(""); setFormOpen(false); }} className="btn btn-secondary">Cancel</button>
              <button type="submit" disabled={busy} className={busy ? "btn btn-primary busy" : "btn btn-primary"}>{!busy && <Icon name="check"/>}{busy ? "Saving…" : editingId ? "Save changes" : "Create assessment"}</button>
            </div>
          </form>
        </section>
      )}

      <section className="panel clip" aria-labelledby="assessment-list-title">
        <div className="panel-h">
          <div><h2 id="assessment-list-title">Assessment list</h2>
          <p>Only drafts without recorded scores can be edited or deleted.</p></div>
          <Link href="/lecturer/marks/assessments" className="link">All assessments <Icon name="chevronRight" size={16}/></Link>
        </div>
        <div className="toolbar" style={{ paddingTop: 0 }}>
          <label className="searchbox">
            <span className="sr-only">Search assessments</span>
            <Icon name="search"/>
            <input type="search" className="input" placeholder="Assessment name or type" value={search} onChange={(event) => setSearch(event.target.value)}/>
          </label>
          <SelectMenu variant="pill" label="Status" options={statusOptions} value={statusFilter} onChange={setStatusFilter}/>
        </div>
        {courseAssessments.length === 0 ? (
          <div className="tbl-wrap"><Empty title="No assessments yet" icon="layers">Create the first assessment to start recording marks for this course.</Empty></div>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th scope="col">Assessment</th><th scope="col">Type</th><th scope="col" className="r">Maximum mark</th>
                  <th scope="col" className="r">Weight</th><th scope="col">Marks entered</th><th scope="col">Status</th><th scope="col" className="r">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleAssessments.map((assessment) => {
                  const entered = marks.filter((mark) => mark.assessmentId === assessment.id && mark.score !== null).length;
                  const manageable = canManageAssessment(assessment.status, entered > 0);
                  return (
                  <tr key={assessment.id}>
                    <td className="strong wrap" style={{ minWidth: 160 }}>
                      <Link href={`/lecturer/marks/${course.id}/${assessment.id}`} className="name-link">{assessment.name}</Link>
                    </td>
                    <td>{assessmentTypeLabels[assessment.type]}</td>
                    <td className="r">{assessment.maxMark}</td>
                    <td className="r strong">{assessment.weight}%</td>
                    <td style={{ minWidth: 190 }}>
                      <div className="prog-head"><span>{entered} / {course.enrolledStudents}</span></div>
                      <Progress value={entered} max={Math.max(1, course.enrolledStudents)} label={`Saved marks for ${assessment.name}`}
                        tone={course.enrolledStudents > 0 && entered >= course.enrolledStudents ? "ok" : "warn"}/>
                    </td>
                    <td><AssessmentStatusBadge status={assessment.status}/></td>
                    <td className="r">
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      {manageable ? (
                        <>
                          <button type="button" className="icon-btn"
                            disabled={busy || formOpen} aria-label={`Edit ${assessment.name}`} title="Edit assessment" onClick={() => openEdit(assessment)}>
                            <Icon name="pen" size={17}/>
                          </button>
                          <button type="button" className="icon-btn danger"
                            disabled={busy || formOpen} aria-label={`Delete ${assessment.name}`} title="Delete assessment" onClick={() => handleDelete(assessment)}>
                            <Icon name="trash" size={17}/>
                          </button>
                        </>
                      ) : (
                        <span className="badge b-neu no-dot" title="Assessment details are locked">
                          <Icon name="lock" size={14}/> Locked
                        </span>
                      )}
                      <Link href={`/lecturer/marks/${course.id}/${assessment.id}`} className="btn btn-secondary btn-sm" style={{ marginLeft: 6 }}>
                        {assessment.status === "DRAFT" ? "Enter marks" : assessment.status === "SUBMITTED" ? "Review & release" : "View marks"}
                      </Link>
                      </div>
                    </td>
                  </tr>
                  );
                })}
                {!visibleAssessments.length && <tr><td colSpan={7} className="empty-row">No assessments match your filters.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        <p role="status" className="pager">Showing {visibleAssessments.length} of {courseAssessments.length} assessments</p>
      </section>
      {confirmDialog}
    </>
  );
}
