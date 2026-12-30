"use client";

import { useActionState } from "react";
import { activateStudent } from "./actions";
import ui from "../login/login.module.css";

export default function ActivationForm() {
  const [{ email, error }, action, pending] = useActionState(activateStudent, { email: "", error: "" });
  return (
    <form action={action} className={ui.form}>
      <label>University email
        <input required className={ui.field} type="email" autoComplete="username"
          name="email" defaultValue={email} maxLength={254} />
      </label>
      <label>Activation code
        <input required className={ui.field} name="code" autoComplete="one-time-code"
          autoCapitalize="none" spellCheck={false} maxLength={24} />
      </label>
      <label>New password <span>15–128 characters</span>
        <input required className={ui.field} name="password" type="password"
          autoComplete="new-password" minLength={15} maxLength={128} />
      </label>
      <label>Confirm password
        <input required className={ui.field} name="confirm" type="password"
          autoComplete="new-password" minLength={15} maxLength={128} />
      </label>
      {error && <p role="alert" className={ui.error}>{error}</p>}
      <button type="submit" disabled={pending} className={ui.submit}>
        {pending ? "Activating…" : "Activate account"}
      </button>
    </form>
  );
}
