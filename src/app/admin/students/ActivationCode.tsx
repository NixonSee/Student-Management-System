"use client";

import { useActionState, useEffect } from "react";
import { Icon } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { issueActivationCode } from "./actions";

export default function ActivationCode({ studentId, email }: { studentId: string; email: string }) {
  const [{ code, error }, action, pending] = useActionState(
    issueActivationCode.bind(null, studentId, email), { code: "", error: "" },
  );
  const toast = useToast();
  useEffect(() => {
    if (code) toast({ message: "Activation code created. It expires in 24 hours." });
  }, [code, toast]);
  useEffect(() => {
    // The inline alert below announces the error; the toast is a visual cue only.
    if (error) toast({ message: error, tone: "bad", silent: true });
  }, [error, toast]);
  return (
    <form className="panel-b stack-sm" action={action} aria-labelledby="activation-title">
      <h3 id="activation-title" style={{ fontSize: 15.5, fontWeight: 700 }}>Student account activation</h3>
      <p className="hint">Send the code privately to {email}. The student can choose “Activate your account” on the sign-in page.</p>
      {code && !pending && (
        <div className="code-box">
          <div>
            <label htmlFor="activation-code"><small>One-time activation code</small></label>
            <input id="activation-code" size={24} readOnly onFocus={(event) => event.target.select()} value={code}/>
          </div>
        </div>
      )}
      <p className="hint" style={{ display: "flex", gap: 6 }}><Icon name="clock" size={15}/>Each code expires after 24 hours. Creating a new code cancels the previous one.</p>
      {error && <p role="alert" className="note bad"><Icon name="alert"/><span>{error}</span></p>}
      <button type="submit" className={`btn ${code ? "btn-secondary" : "btn-primary"}${pending ? " busy" : ""}`} disabled={pending}>
        {!pending && <Icon name={code ? "refresh" : "shield"}/>}
        {pending ? "Creating…" : code ? "Replace activation code" : "Create activation code"}
      </button>
    </form>
  );
}
