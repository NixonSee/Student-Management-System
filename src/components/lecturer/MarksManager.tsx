"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import ui from "@/components/shared/portal-theme.module.css";
import styles from "./marks-manager.module.css";
import PortalIcon from "@/components/shared/PortalIcon";
import PortalMetric from "@/components/shared/PortalMetric";
import { assessMarkCompletion, formatMarkDate } from "./mark-display";
import { changeMarksAction } from "@/lib/lecturer/server/actions";
import AssessmentStatusBadge from "./AssessmentStatusBadge";
import { assessmentTypeLabels, type Assessment, type Course, type RosterEntry, type Mark, type MarkEntries } from "@/lib/lecturer/types";
import { inspectMarkEntries, toMarkEntries, validateScore } from "@/lib/lecturer/mark-validation";
import type { MarkAction } from "@/lib/lecturer/mark-workflow";

export default function MarksManager({ course, assessment, roster, marks }: {
  course: Course;
  assessment: Assessment;
  roster: RosterEntry[];
  marks: Mark[];
}) {
  const [pendingEntries, setPendingEntries] = useState<MarkEntries>({});
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [onlyRemaining, setOnlyRemaining] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string } | null>(null);

  const editable = assessment.status === "DRAFT";
  const savedEntries = toMarkEntries(marks, assessment.id);
  const entries = editable ? { ...savedEntries, ...pendingEntries } : savedEntries;
  const changed = editable && Object.entries(pendingEntries).some(([key, value]) => value !== (savedEntries[key] ?? ""));
  const checked = inspectMarkEntries(entries, roster, assessment.maxMark);
  const canSubmit = roster.length > 0 && checked.entered === roster.length;
  const completedPercentage = assessMarkCompletion(checked.entered, roster.length);
  const query = search.trim().toLowerCase();
  const visible = roster.filter((entry) => {
    const matches = `${entry.studentNumber} ${entry.studentName}`.toLowerCase().includes(query);
    // Filter on saved marks so a row does not disappear while the lecturer is typing.
    return matches && (!onlyRemaining || !savedEntries[entry.enrolmentId]);
  });

  useEffect(() => {
    if (!changed) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  async function runAction(action: MarkAction) {
    if (busy) return;
    if (action === "submit" && !window.confirm("Submit all marks? This assessment will become read-only.")) return;
    if (action === "release" && !window.confirm("Release these submitted marks? They will become available to the results module.")) return;

    setBusy(true);
    setFeedback(null);
    try {
      const delta = Object.fromEntries(Object.entries(pendingEntries).filter(([id, value]) => value !== (savedEntries[id] ?? "")));
      const result = await changeMarksAction(course.id, assessment.id, action, action === "release" ? {} : delta);
      if (!result.ok) {
        setFeedback({ error: true, message: result.error });
        return;
      }
      setPendingEntries({});
    } catch {
      setFeedback({ error: true, message: "Unable to confirm the update. Refresh and check the saved marks." });
      return;
    } finally {
      setBusy(false);
    }
    const messages: Record<MarkAction, string> = {
      save: "Draft marks saved.",
      submit: "All marks submitted successfully. This assessment is now locked.",
      release: "Submitted marks released successfully.",
    };
    setFeedback({ error: false, message: messages[action] });
    if (action !== "save") setOnlyRemaining(false);
  }

  return (
    <>
      <header className={styles.pageHeader}>
        <nav aria-label="Breadcrumb">
          <ol className={styles.breadcrumb}>
            <li><Link href="/lecturer/marks" className={styles.breadcrumbLink}>My Courses</Link></li>
            <li className={styles.breadcrumbItem}>
              <PortalIcon name="chevron" size={13} className={styles.breadcrumbChevron}/>
              <Link href={`/lecturer/marks/${course.id}`} className={styles.breadcrumbLink}>{course.code}</Link>
            </li>
            <li className={styles.breadcrumbItem}>
              <PortalIcon name="chevron" size={13} className={styles.breadcrumbChevron}/>
              <span aria-current="page">Mark entry</span>
            </li>
          </ol>
        </nav>
        <div className={styles.headerMain}>
          <div className={styles.headerContext}>
            <div className={styles.titleRow}>
              <h1 className={styles.assessmentTitle}>{assessment.name}</h1>
              <AssessmentStatusBadge status={assessment.status}/>
            </div>
            <div className={styles.courseContext}>
              <span className={styles.courseName}><PortalIcon name="course" size={17}/>{course.name}</span>
              <ul className={styles.courseMeta} aria-label="Course and assessment details">
                <li>Group {course.groupNumber}</li>
                <li>{course.semester}</li>
                <li>{assessmentTypeLabels[assessment.type]}</li>
              </ul>
            </div>
          </div>
          <Link href={`/lecturer/marks/${course.id}`} className={`${ui.secondaryButton} ${styles.backLink}`}>
            <PortalIcon name="arrow" size={16} className={styles.backIcon}/> Back to assessments
          </Link>
        </div>
      </header>

      <section className={ui.metricGrid} aria-label="Mark summary">
        <PortalMetric label="Maximum mark" tone="blue" value={assessment.maxMark} icon="marks" compact/>
        <PortalMetric label="Assessment weight" value={`${assessment.weight}%`} icon="assessments" compact/>
        <PortalMetric label="Mark entry progress" tone="teal" value={`${checked.entered} / ${roster.length}`} icon="check" compact
          caption={`${checked.missing} missing · ${checked.invalid} invalid`}
          progress={{ value: completedPercentage, label: "Valid marks entered" }}/>
      </section>

      <section className={`${ui.panel} ${styles.workflowPanel}`} aria-label="Submission controls">
        <div className={styles.workflowTop}>
          <ol aria-label="Submission workflow" className={styles.workflowSteps}>
            {(["DRAFT", "SUBMITTED", "RELEASED"] as const).map((stage, index) => {
              const current = stage === assessment.status;
              const completed = index < ["DRAFT", "SUBMITTED", "RELEASED"].indexOf(assessment.status);
              return <li key={stage} aria-current={current ? "step" : undefined} className="flex items-center gap-2">
                {index > 0 && <PortalIcon name="arrow" className={ui.muted} size={14}/>}
                <span className={`${styles.workflowStep} ${current ? styles.stepCurrent : completed ? styles.stepComplete : styles.stepWaiting}`}>
                  {completed && <PortalIcon name="check" size={13}/>}
                  {stage === "DRAFT" ? "Draft" : stage === "SUBMITTED" ? "Submitted" : "Released"}
                </span>
              </li>;
            })}
          </ol>
          {editable && (
            <span role="status" className={`${ui.badge} ${changed ? ui.draft : styles.saveState}`}>{changed ? "Unsaved changes" : "No unsaved changes"}</span>
          )}
        </div>
        <div className={styles.workflowBody}>
          <div className={styles.workflowCopy}>
            <h2 className="text-base font-semibold">
              {editable ? "Draft marks" : assessment.status === "SUBMITTED" ? "Submitted marks" : "Released marks"}
            </h2>
            <p className={`mt-1 text-sm ${ui.muted}`}>
              {editable
                ? "Save marks at any time. All enrolled students must have valid marks before submission."
                : assessment.status === "SUBMITTED"
                  ? "Marks are locked. You can now release the submitted assessment."
                  : "This assessment is released and read-only."}
            </p>
            {assessment.submittedAt && <p className={`mt-2 text-xs ${ui.muted}`}>Submitted: {formatMarkDate(assessment.submittedAt)}</p>}
            {assessment.releasedAt && <p className={`mt-1 text-xs ${ui.muted}`}>Released: {formatMarkDate(assessment.releasedAt)}</p>}
          </div>
          {(editable || assessment.status === "SUBMITTED") && <div className={styles.workflowActions}>
            {editable && (
              <>
                {changed && (
                  <button type="button" className={ui.secondaryButton} disabled={busy} onClick={() => {
                    if (window.confirm("Discard unsaved edits to this assessment?")) {
                      setPendingEntries({});
                      setFeedback(null);
                    }
                  }}>Discard edits</button>
                )}
                <button type="button" className={`${ui.secondaryButton} disabled:cursor-not-allowed disabled:opacity-50`} disabled={busy || checked.invalid > 0 || !roster.length} onClick={() => runAction("save")}>Save draft</button>
                <button type="button" className={ui.primaryButton} disabled={busy || !canSubmit} onClick={() => runAction("submit")}>Submit marks</button>
              </>
            )}
            {assessment.status === "SUBMITTED" && <button type="button" className={ui.primaryButton} disabled={busy || !canSubmit} onClick={() => runAction("release")}>Release marks</button>}
          </div>}
        </div>
        {editable && changed && <p className={`text-xs ${ui.muted}`}>Save your draft before leaving this page. Only saved marks persist.</p>}
        {feedback && <p role={feedback.error ? "alert" : "status"} className={`rounded-lg px-3 py-2 text-sm ${feedback.error ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}>{feedback.message}</p>}
      </section>

      <section className={`${ui.panel} overflow-hidden`}>
        <div className={`${ui.panelHeading} ${styles.tableToolbar}`}>
          <div className={styles.tableTitle}>
            <h2 className="text-base font-semibold">Student marks</h2>
            <p className={`mt-1 text-xs ${ui.muted}`}>Score out of {assessment.maxMark} · Up to 2 decimal places</p>
          </div>
          <div className={styles.tableFilters} role="group" aria-label="Student mark filters">
            {editable && (
              <div className={styles.filterControl}>
                <label htmlFor="saved-mark-filter" className="sr-only">Filter students by saved marks</label>
                <select className={`${ui.field} ${styles.filterSelect}`} id="saved-mark-filter" value={onlyRemaining ? "missing" : "all"}
                  onChange={(event) => setOnlyRemaining(event.target.value === "missing")}>
                  <option value="all">All students</option>
                  <option value="missing">Missing saved marks</option>
                </select>
              </div>
            )}
            <div className={styles.searchControl}>
              <label htmlFor="student-search" className="sr-only">Search students</label>
              <PortalIcon name="search" size={17} className={styles.searchIcon}/>
              <input className={`${ui.field} ${styles.searchInput}`} id="student-search" type="search" placeholder="Search student ID or name" value={search} onChange={(event) => setSearch(event.target.value)} />
            </div>
          </div>
        </div>
        <div className={ui.tableWrap}>
          <table className={`${ui.table} ${ui.compactTable}`}>
            <thead>
              <tr>{["Student ID", "Student name", `Score / ${assessment.maxMark}`, "Weighted mark", "Entry status"].map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr>
            </thead>
            <tbody>
              {visible.map((entry) => {
                const value = entries[entry.enrolmentId] ?? "";
                const result = validateScore(value, assessment.maxMark);
                const error = checked.errors[entry.enrolmentId];
                const weighted = result.ok && result.score !== null ? (result.score / assessment.maxMark * assessment.weight).toFixed(2) : "—";
                const scoreId = `score-${entry.enrolmentId}`;
                return (
                  <tr key={entry.enrolmentId}>
                    <td className="font-mono text-xs font-semibold">{entry.studentNumber}</td>
                    <td className="font-medium">{entry.studentName}</td>
                    <td>
                      {editable ? (
                        <div className="min-w-28 max-w-48">
                          <label htmlFor={scoreId} className="sr-only">Score for {entry.studentName} ({entry.studentNumber})</label>
                          <input id={scoreId} className={`${ui.field} ${ui.scoreField} tabular-nums ${error ? "!border-red-500" : ""}`} type="text" inputMode="decimal" autoComplete="off" value={value} placeholder="—"
                            aria-invalid={Boolean(error)} aria-describedby={error ? `${scoreId}-error` : undefined}
                            disabled={busy} onChange={(event) => { const value = event.target.value; setPendingEntries((previous) => ({ ...previous, [entry.enrolmentId]: value })); setFeedback(null); }} />
                          {error && <p id={`${scoreId}-error`} className="mt-1 text-xs text-red-700">{error}</p>}
                        </div>
                      ) : <span className="tabular-nums">{value || "—"}</span>}
                    </td>
                    <td className="tabular-nums">{weighted === "—" ? weighted : `${weighted} / ${assessment.weight}`}</td>
                    <td>
                      {!result.ok ? <span className={`${ui.badge} bg-red-50 text-red-800`}>Invalid</span>
                        : result.score === null ? <span className={`${ui.badge} ${ui.draft}`}>Missing</span>
                          : <span className={`${ui.badge} ${ui.released}`}>Entered</span>}
                    </td>
                  </tr>
                );
              })}
              {!visible.length && <tr><td colSpan={5} className={`text-center ${ui.muted}`}>{roster.length ? "No students match these filters." : "No students are enrolled in this course yet."}</td></tr>}
            </tbody>
          </table>
        </div>
        {feedback && visible.length > 8 && <p className={`mx-6 mt-3 rounded-lg px-4 py-3 text-sm ${feedback.error ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}>{feedback.message}</p>}
        <div className={`px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs ${ui.muted}`}>
          <span role="status">Showing {visible.length} of {roster.length} enrolled students</span>
          {editable && visible.length > 8 && <div className="flex flex-wrap gap-2">
            <button type="button" className={`${ui.secondaryButton} disabled:cursor-not-allowed disabled:opacity-50`} disabled={busy || checked.invalid > 0 || !roster.length} onClick={() => { runAction("save"); }}>Save draft</button>
            <button type="button" className={ui.primaryButton} disabled={busy || !canSubmit} onClick={() => runAction("submit")}>Submit marks</button>
          </div>}
        </div>
      </section>
    </>
  );
}
