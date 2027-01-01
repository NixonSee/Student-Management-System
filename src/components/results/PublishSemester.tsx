"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import type { CohortKey } from "@/lib/results/cohort";
import type { PublicationSummary } from "@/lib/results/semester-publication";
import { publishSemesterAction } from "@/lib/results/server/actions";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// One action publishes every remaining result of this Programme + Intake + Semester.
export default function PublishSemester({ cohort, version, summary }: {
  cohort: CohortKey; version: string; summary: PublicationSummary | null;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const title = useId();
  const description = useId();
  const toast = useToast();

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  useEffect(() => {
    if (pending || !feedback || !submitting.current) return;
    submitting.current = false;
    dialog.current?.close();
    if (feedback.ok) {
      toast({ message: feedback.message });
      // The publish button is removed after success, so move focus to the page instead of losing it.
      const main = document.getElementById("main");
      main?.setAttribute("tabindex", "-1");
      main?.focus({ preventScroll: true });
      router.refresh();
    } else {
      // The inline alert announces the error; the toast is a visual cue only.
      toast({ message: feedback.message, tone: "bad", silent: true });
    }
  }, [feedback, pending, router, toast]);

  function submit() {
    if (submitting.current || !confirmed) return;
    submitting.current = true;
    startTransition(async () => {
      try {
        setFeedback(await publishSemesterAction(cohort, version, confirmed));
      } catch {
        setFeedback({ ok: false, message: "Unable to confirm publication. Refresh the Semester Review and check it again." });
      }
    });
  }

  const errorMessage = !pending && feedback && !feedback.ok ? feedback.message : "";

  return (
    <div>
      {summary && !feedback?.ok && <div>
        <button type="button" className="btn btn-primary btn-lg" aria-haspopup="dialog"
          onClick={() => { setFeedback(null); setConfirmed(false); setOpen(true); }}><Icon name="publish"/>Publish Semester Results</button>
      </div>}
      {open && summary && <dialog ref={dialog} className="dialog" aria-labelledby={title} aria-describedby={description}
        onClose={() => { setConfirmed(false); setOpen(false); }}
        onCancel={(event) => { if (submitting.current) event.preventDefault(); }}>
        <div className="d-h">
          <div>
            <h2 id={title}>Publish semester results?</h2>
            <p className="hint" style={{ marginTop: 4 }}>{summary.programme} · Intake {summary.intake} · Semester {summary.semester}</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" disabled={pending}
            onClick={() => { if (!submitting.current) dialog.current?.close(); }}><Icon name="x"/></button>
        </div>
        <div className="d-b">
          <dl className="facts">
            <div><dt>Students affected</dt><dd>{summary.studentsReceiving}</dd></div>
            <div><dt>New results to publish</dt><dd>{summary.results}</dd></div>
            <div><dt>Historical results preserved</dt><dd>{summary.preserved.results}</dd></div>
          </dl>
          <p>Publishing {plural(summary.results, "result")} across {plural(summary.moduleGroups.length, "module group")}:
            {" "}{summary.moduleGroups.map((group) => group.label).join("; ")}.
            {summary.replaceDrafts > 0 && ` ${plural(summary.replaceDrafts, "stored draft")} will be replaced by the current calculation.`}</p>
          {summary.preserved.groups.length > 0 && <p>Already published and left unchanged:
            {" "}{summary.preserved.groups.map((group) => group.label).join("; ")}.</p>}
          <p className="note warn" id={description}>
            <Icon name="lock"/>
            <span>Published results become final and visible to students. They cannot be recalculated or modified through this system.</span>
          </p>
          <label className="check">
            <input type="checkbox" checked={confirmed} disabled={pending} onChange={(event) => setConfirmed(event.target.checked)}/>
            <span>I confirm that I have reviewed these semester results and approve their publication.</span>
          </label>
        </div>
        <div className="d-f">
          <button type="button" className="btn btn-secondary" disabled={pending}
            onClick={() => { if (!submitting.current) dialog.current?.close(); }}>Cancel</button>
          <button type="button" className={pending ? "btn btn-primary busy" : "btn btn-primary"} disabled={!confirmed}
            aria-disabled={pending || !confirmed} onClick={submit}>{!pending && <Icon name="publish"/>}{pending ? "Publishing…" : "Publish Semester Results"}</button>
        </div>
        <span className="sr-only" role="status">{pending && "Publishing results. Please wait."}</span>
      </dialog>}
      <p role="alert" className={errorMessage ? "note bad" : undefined} style={errorMessage ? { marginTop: 12 } : undefined}>
        {errorMessage && <Icon name="alert"/>}{errorMessage && <span>{errorMessage}</span>}
      </p>
    </div>
  );
}
