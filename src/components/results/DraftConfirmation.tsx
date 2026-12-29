"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { saveDraftResultsAction } from "@/lib/results/server/actions";
import type { DraftOperation } from "@/lib/results/readiness";
import ui from "@/components/shared/portal-theme.module.css";
import styles from "./results.module.css";

type Props = {
  courseId: string;
  name: string;
  count: number;
  operation: DraftOperation | null;
  version: string;
};

export default function DraftConfirmation({ courseId, name, count, operation, version }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const title = useId();
  const description = useId();
  const generate = operation === "generate";
  const label = generate ? "Generate Draft Results" : "Recalculate Draft Results";

  useEffect(() => {
    if (pending || !feedback || !submitting.current) return;
    submitting.current = false;
    dialog.current?.close();
    trigger.current?.focus();
  }, [feedback, pending]);

  function confirmDrafts() {
    if (!operation || submitting.current) return;
    submitting.current = true;
    startTransition(async () => {
      try {
        setFeedback(await saveDraftResultsAction(courseId, operation, version));
      } catch {
        setFeedback({ ok: false, message: "Could not confirm the result. Refresh and check the drafts before trying again." });
      }
    });
  }

  if (!operation) return null;
  return (
    <div className={styles.draftAction}>
      <button type="button" className={ui.primaryButton} ref={trigger} aria-haspopup="dialog"
        onClick={() => { setFeedback(null); dialog.current?.showModal(); }}>
        {label}
      </button>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby={title} aria-describedby={description}
        onCancel={(event) => { if (submitting.current) event.preventDefault(); }}>
        <h2 className={styles.title} id={title}>{label}?</h2>
        <div id={description}>
          <p>This will {generate ? "calculate draft results" : "recalculate the existing drafts"} for
            {count === 1 ? " the enrolled student" : ` all ${count} enrolled students`} in {name} using the latest released assessment marks.</p>
          <p>Draft results will remain hidden from students until they are published.</p>
        </div>
        <div className={styles.dialogButtons}>
          <button type="button" className={ui.secondaryButton} disabled={pending}
            onClick={() => { if (!submitting.current) dialog.current?.close(); }}>Cancel</button>
          <button type="button" className={ui.primaryButton} aria-disabled={pending} onClick={confirmDrafts}>
            {pending ? "Calculating…" : generate ? label : "Recalculate Results"}
          </button>
        </div>
        <span className="sr-only" role="status">{pending && "Calculating draft results. Please wait."}</span>
      </dialog>
      <p role="status" className={styles.success}>{!pending && feedback?.ok && feedback.message}</p>
      <p role="alert" className={styles.problem}>{!pending && feedback && !feedback.ok && feedback.message}</p>
    </div>
  );
}
