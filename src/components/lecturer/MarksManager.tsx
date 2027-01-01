"use client";

import Link from "next/link";
import { Fragment, useEffect, useState, type KeyboardEvent } from "react";
import { Avatar, Empty, Icon, Progress, Tile } from "@/components/ui";
import { useConfirm } from "@/components/ui/Confirm";
import { useToast } from "@/components/ui/Toast";
import { assessMarkCompletion, formatMarkDate } from "./mark-display";
import { changeMarksAction } from "@/lib/lecturer/server/actions";
import AssessmentStatusBadge from "./AssessmentStatusBadge";
import { assessmentTypeLabels, type Assessment, type Course, type RosterEntry, type Mark, type MarkEntries } from "@/lib/lecturer/types";
import { inspectMarkEntries, toMarkEntries, validateScore } from "@/lib/lecturer/mark-validation";
import type { MarkAction } from "@/lib/lecturer/mark-workflow";

const stages = ["DRAFT", "SUBMITTED", "RELEASED"] as const;
const stageLabels = { DRAFT: "Draft", SUBMITTED: "Submitted", RELEASED: "Released" } as const;

export default function MarksManager({ course, assessment, roster, marks }: {
  course: Course;
  assessment: Assessment;
  roster: RosterEntry[];
  marks: Mark[];
}) {
  const [pendingEntries, setPendingEntries] = useState<MarkEntries>({});
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState<MarkAction | null>(null);
  const [search, setSearch] = useState("");
  const [onlyRemaining, setOnlyRemaining] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string } | null>(null);
  const [confirm, confirmDialog] = useConfirm();
  const toast = useToast();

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
  const stageIndex = stages.indexOf(assessment.status);

  useEffect(() => {
    if (!changed) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  function fail(message: string) {
    setFeedback({ error: true, message });
    // The inline alert in the action bar announces the error; the toast keeps it visible while scrolled.
    toast({ message, tone: "bad", silent: true });
  }

  async function runAction(action: MarkAction) {
    if (busy) return;
    if (action === "submit" && !await confirm({
      title: "Submit all marks?", message: "This assessment will become read-only.", confirmLabel: "Submit marks", icon: "send",
    })) return;
    if (action === "release" && !await confirm({
      title: "Release these submitted marks?", message: "They will become available to the results module.", confirmLabel: "Release marks", icon: "publish",
    })) return;

    setBusy(true);
    setRunning(action);
    setFeedback(null);
    try {
      const delta = Object.fromEntries(Object.entries(pendingEntries).filter(([id, value]) => value !== (savedEntries[id] ?? "")));
      const result = await changeMarksAction(course.id, assessment.id, action, action === "release" ? {} : delta);
      if (!result.ok) {
        fail(result.error);
        return;
      }
      setPendingEntries({});
    } catch {
      fail("Unable to confirm the update. Refresh and check the saved marks.");
      return;
    } finally {
      setBusy(false);
      setRunning(null);
    }
    const messages: Record<MarkAction, string> = {
      save: "Draft marks saved.",
      submit: "All marks submitted successfully. This assessment is now locked.",
      release: "Submitted marks released successfully.",
    };
    toast({ message: messages[action] });
    if (action !== "save") setOnlyRemaining(false);
  }

  async function discard() {
    if (!await confirm({
      title: "Discard unsaved edits to this assessment?", message: "Only marks that were already saved are kept.",
      confirmLabel: "Discard edits", tone: "danger",
    })) return;
    setPendingEntries({});
    setFeedback(null);
  }

  // Enter moves to the next score, so a lecturer can type a column of marks without reaching for the pointer.
  function nextScore(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const inputs = [...document.querySelectorAll<HTMLInputElement>("input.mark")];
    const next = inputs[inputs.indexOf(event.currentTarget) + 1];
    if (next) { next.focus(); next.select(); } else event.currentTarget.blur();
  }

  const heading = editable ? "Draft marks" : assessment.status === "SUBMITTED" ? "Submitted marks" : "Released marks";
  const description = editable
    ? "Save marks at any time. All enrolled students must have valid marks before submission."
    : assessment.status === "SUBMITTED"
      ? "Marks are locked. You can now release the submitted assessment."
      : "This assessment is released and read-only.";

  return (
    <>
      <nav aria-label="Breadcrumb" className="crumbs">
        <Link href="/lecturer/marks">My Courses</Link><Icon name="chevronRight" size={14}/>
        <Link href={`/lecturer/marks/${course.id}`}>{course.code}</Link><Icon name="chevronRight" size={14}/>
        <span aria-current="page">Mark entry</span>
      </nav>
      <header className="ph">
        <div>
          <div className="title-row"><h1>{assessment.name}</h1><AssessmentStatusBadge status={assessment.status}/></div>
          <p>{course.name} · Group {course.groupNumber} · {course.semester} · {assessmentTypeLabels[assessment.type]}</p>
        </div>
        <div className="acts">
          <ol aria-label="Submission workflow" className="stepper">
            {stages.map((stage, index) => {
              const current = index === stageIndex;
              const completed = index < stageIndex;
              return (
                <li key={stage} aria-current={current ? "step" : undefined}>
                  {index > 0 && <span className="step-line" aria-hidden="true"/>}
                  <span className={`step ${completed ? "done" : current ? "now" : ""}`}>
                    <span className="n" aria-hidden="true">{completed ? <Icon name="check" size={14}/> : index + 1}</span>
                    {stageLabels[stage]}{completed && <span className="sr-only"> (complete)</span>}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </header>

      <section className="tiles" aria-label="Mark summary">
        <Tile tone="feature" label="Mark entry progress" icon="pen" value={<>{checked.entered}<small> / {roster.length}</small></>}
          sub={`${completedPercentage}% valid marks entered`}>
          <Progress value={completedPercentage} label="Valid marks entered"/>
        </Tile>
        <Tile tone="butter" label="Missing" icon="clock" value={checked.missing} sub={checked.missing ? "Needed before submitting" : "Nothing missing"}/>
        <Tile tone={checked.invalid ? "peach" : "mist"} label="Invalid" icon="alert" value={checked.invalid} sub={`Marks must be 0 to ${assessment.maxMark}`}/>
        <Tile tone="sky" label="Maximum mark" icon="file" value={assessment.maxMark} sub={`Assessment weight ${assessment.weight}%`}/>
      </section>

      {!editable && (
        <div className={`note ${assessment.status === "RELEASED" ? "ok" : "info"} mb`}>
          <Icon name="lock"/>
          <div>
            <p>{description}</p>
            {assessment.submittedAt && <p style={{ fontWeight: 500 }}>Submitted: {formatMarkDate(assessment.submittedAt)}</p>}
            {assessment.releasedAt && <p style={{ fontWeight: 500 }}>Released: {formatMarkDate(assessment.releasedAt)}</p>}
          </div>
        </div>
      )}

      <section className="panel clip" aria-labelledby="student-marks-title">
        <div className="panel-h">
          <div>
            <h2 id="student-marks-title">Student marks</h2>
            <p>Score out of {assessment.maxMark} · Up to 2 decimal places</p>
          </div>
        </div>
        <div className="toolbar" style={{ paddingTop: 0 }} role="group" aria-label="Student mark filters">
          <label className="searchbox">
            <span className="sr-only">Search students</span>
            <Icon name="search"/>
            <input className="input" id="student-search" type="search" placeholder="Search student ID or name" value={search} onChange={(event) => setSearch(event.target.value)}/>
          </label>
          {editable && (
            <div className="seg" role="group" aria-label="Filter students by saved marks">
              <button type="button" aria-pressed={!onlyRemaining} onClick={() => setOnlyRemaining(false)}>All students</button>
              <button type="button" aria-pressed={onlyRemaining} onClick={() => setOnlyRemaining(true)}>Missing saved marks</button>
            </div>
          )}
        </div>
        {visible.length ? (
          <div className="tbl-wrap scroll">
            <table className="tbl roster">
              <thead>
                <tr>
                  <th scope="col">Student name</th><th scope="col">Student ID</th>
                  <th scope="col" className="r">Score / {assessment.maxMark}</th><th scope="col" className="r">Weighted mark</th><th scope="col">Entry status</th>
                </tr>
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
                      <td className="c-name"><div className="who"><Avatar name={entry.studentName} id={entry.studentNumber} size="sm"/><b>{entry.studentName}</b></div></td>
                      <td className="code c-id">{entry.studentNumber}</td>
                      <td className="r c-score">
                        {editable ? (
                          <Fragment>
                            <label htmlFor={scoreId} className="sr-only">Score for {entry.studentName} ({entry.studentNumber})</label>
                            <input id={scoreId} className={`mark${error ? " bad" : value === "" ? " blank" : ""}`} type="text" inputMode="decimal" enterKeyHint="next" autoComplete="off" value={value} placeholder="—"
                              aria-invalid={Boolean(error)} aria-describedby={error ? `${scoreId}-error` : undefined} onKeyDown={nextScore}
                              disabled={busy} onChange={(event) => { const value = event.target.value; setPendingEntries((previous) => ({ ...previous, [entry.enrolmentId]: value })); setFeedback(null); }}/>
                            {error && <p id={`${scoreId}-error`} className="mark-err">{error}</p>}
                          </Fragment>
                        ) : <b>{value || "—"}</b>}
                      </td>
                      <td className="r strong c-weight"><span className="show-sm muted">Weighted </span>{weighted === "—" ? <span className="muted">—</span> : `${weighted} / ${assessment.weight}`}</td>
                      <td className="c-status">
                        {!result.ok ? <span className="badge b-bad">Invalid</span>
                          : result.score === null ? <span className="badge b-warn">Missing</span>
                            : <span className="badge b-ok">Entered</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="tbl-wrap"><Empty title={roster.length ? "No matching students" : "No enrolled students"} icon="users">
            {roster.length ? "No students match these filters." : "No students are enrolled in this course yet."}</Empty></div>
        )}
        <p role="status" className="pager">Showing {visible.length} of {roster.length} enrolled students</p>
      </section>

      <section className="dock" aria-label="Submission controls" aria-busy={busy}>
        <div className="grow">
          <b>{heading}</b>
          <small className="dock-more">{description}</small>
          {editable && changed && <small className="dock-more">Save your draft before leaving this page. Only saved marks persist.</small>}
        </div>
        {editable && (
          <span role="status" className={changed ? "badge b-warn" : "badge"}>{changed ? "Unsaved changes" : "All changes saved"}</span>
        )}
        {editable && (
          <div className="dock-acts">
            {changed && (
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={discard}>
                <Icon name="refresh"/><span className="lbl">Discard edits</span></button>
            )}
            <button type="button" className={`btn btn-secondary${running === "save" ? " busy" : ""}`} disabled={busy || checked.invalid > 0 || !roster.length} onClick={() => runAction("save")}>{running !== "save" && <Icon name="save"/>}Save draft</button>
            <button type="button" className={`btn btn-primary${running === "submit" ? " busy" : ""}`} disabled={busy || !canSubmit} onClick={() => runAction("submit")}>{running !== "submit" && <Icon name="send"/>}Submit marks</button>
          </div>
        )}
        {assessment.status === "SUBMITTED" && <button type="button" className={`btn btn-primary${running === "release" ? " busy" : ""}`} disabled={busy || !canSubmit} onClick={() => runAction("release")}>{running !== "release" && <Icon name="publish"/>}Release marks</button>}
        {feedback?.error && <p role="alert" className="note bad"><Icon name="alert"/><span>{feedback.message}</span></p>}
      </section>
      {confirmDialog}
    </>
  );
}
