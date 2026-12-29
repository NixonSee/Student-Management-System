"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { publishResultsAction, saveDraftResultsAction } from "@/lib/results/server/actions";
import type { DraftOperation, OfferingSummary } from "@/lib/results/readiness";
import type { ModuleReview } from "@/lib/results/review";
import ui from "@/components/shared/portal-theme.module.css";
import styles from "./results.module.css";

type Props = Pick<OfferingSummary, "id" | "name" | "code" | "semester" | "groupNumber" | "enrolmentCount" | "draftOperation"> & {
  version: string;
  statistics: ModuleReview["statistics"];
};

const labels = {
  generate: "Generate Draft Results",
  recalculate: "Recalculate Draft Results",
  publish: "Publish Final Results",
};

export default function ResultActions({ id, name, code, semester, groupNumber, enrolmentCount: count,
  draftOperation, version, statistics }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const success = useRef<HTMLParagraphElement>(null);
  const submitting = useRef(false);
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [request, setRequest] = useState<{ operation: DraftOperation | "publish"; version: string } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const title = useId();
  const description = useId();
  const publishing = request?.operation === "publish";

  useEffect(() => {
    if (request) dialog.current?.showModal();
  }, [request]);

  useEffect(() => {
    if (pending || !feedback || !submitting.current) return;
    submitting.current = false;
    dialog.current?.close();
    if (!draftOperation && feedback.ok) success.current?.focus();
  }, [feedback, pending, draftOperation]);

  function open(operation: DraftOperation | "publish") {
    setFeedback(null);
    setConfirmed(false);
    setRequest({ operation, version });
  }

  function submit() {
    if (!request || submitting.current || (publishing && !confirmed)) return;
    submitting.current = true;
    startTransition(async () => {
      try {
        const response = request.operation === "publish"
          ? await publishResultsAction(id, request.version, confirmed)
          : await saveDraftResultsAction(id, request.operation, request.version);
        setFeedback(response);
      } catch {
        setFeedback({ ok: false, message: "Could not confirm the operation. Refresh and check the results before trying again." });
      }
    });
  }

  // Keep the live region mounted when publication removes the actions.
  return (
    <div className={styles.resultActions}>
      {draftOperation && <div className={styles.actionButtons}>
        <button type="button" className={statistics ? ui.secondaryButton : ui.primaryButton} aria-haspopup="dialog"
          onClick={() => open(draftOperation)}>{labels[draftOperation]}</button>
        {statistics && <button type="button" className={ui.primaryButton} aria-haspopup="dialog"
          onClick={() => open("publish")}>{labels.publish}</button>}
      </div>}
      {request && <dialog ref={dialog} className={styles.dialog} aria-labelledby={title} aria-describedby={description}
        onClose={() => { setConfirmed(false); setRequest(null); }}
        onCancel={(event) => { if (submitting.current) event.preventDefault(); }}>
        <h2 className={styles.title} id={title}>{labels[request.operation]}?</h2>
        {publishing ? <>
          <p>{name} ({code}) · Semester {semester} · Teaching Group {groupNumber}</p>
          {statistics && <dl className={styles.publicationFacts}>
            <div><dt>Enrolled students</dt><dd>{count}</dd></div>
            <div><dt>Average final mark</dt><dd>{statistics.average}%</dd></div>
            <div><dt>Passes</dt><dd>{statistics.passes}</dd></div>
            <div><dt>Failures</dt><dd>{statistics.failures}</dd></div>
            <div><dt>Pass rate</dt><dd>{statistics.passRate}%</dd></div>
          </dl>}
          <p className={styles.publicationWarning} id={description}>
            Published results will become available to students and cannot be recalculated or modified through this system.
          </p>
          <label className={styles.approval}>
            <input type="checkbox" checked={confirmed} disabled={pending}
              onChange={(event) => setConfirmed(event.target.checked)}/>
            I confirm that I have reviewed the examination results and approve their publication.
          </label>
        </> : <div id={description}>
          <p>This will {request.operation === "generate" ? "calculate draft results" : "recalculate the existing drafts"} for
            {count === 1 ? " the enrolled student" : ` all ${count} enrolled students`} in {name} using the latest released assessment marks.</p>
          <p>Draft results will remain hidden from students until they are published.</p>
        </div>}
        <div className={styles.dialogButtons}>
          <button type="button" className={ui.secondaryButton} disabled={pending}
            onClick={() => { if (!submitting.current) dialog.current?.close(); }}>Cancel</button>
          <button type="button" className={ui.primaryButton} disabled={publishing && !confirmed}
            aria-disabled={pending || (publishing && !confirmed)} onClick={submit}>
            {pending ? (publishing ? "Publishing…" : "Calculating…")
              : request.operation === "recalculate" ? "Recalculate Results" : labels[request.operation]}
          </button>
        </div>
        <span className="sr-only" role="status">{pending && "Processing results. Please wait."}</span>
      </dialog>}
      <p ref={success} role="status" tabIndex={-1} className={styles.success}>{!pending && feedback?.ok && feedback.message}</p>
      <p role="alert" className={styles.problem}>{!pending && feedback && !feedback.ok && feedback.message}</p>
    </div>
  );
}
