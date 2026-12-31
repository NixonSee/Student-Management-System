"use client";

import { useActionState } from "react";
import { issueActivationCode } from "./actions";
import styles from "../admin.module.css";

export default function ActivationCode({ studentId, email }: { studentId: string; email: string }) {
  const [{ code, error }, action, pending] = useActionState(
    issueActivationCode.bind(null, studentId, email), { code: "", error: "" },
  );
  return (
    <form className={`${styles.panel} ${styles.editor} ${styles.invite}`} action={action}>
      <h2>Student account activation</h2>
      <p>Send the code privately to {email}. The student can choose “Activate your account” on the sign-in page.</p>
      <p>Each code expires after 24 hours. Creating a new code cancels the previous one.</p>
      {code && !pending && <label>One-time activation code
        <input size={24} readOnly onFocus={(event) => event.target.select()} value={code} className={styles.field} />
      </label>}
      {error && <p role="alert">{error}</p>}
      <button type="submit" className={styles.secondaryButton} disabled={pending}>
        {pending ? "Creating…" : code ? "Replace activation code" : "Create activation code"}
      </button>
    </form>
  );
}
