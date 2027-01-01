"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/ui";
import { activateStudent } from "./actions";

export default function ActivationForm() {
  const [{ email, error }, action, pending] = useActionState(activateStudent, { email: "", error: "" });
  const [visible, setVisible] = useState(false);
  const type = visible ? "text" : "password";
  return (
    <form action={action}>
      <div className="field">
        <label htmlFor="activate-email">University email</label>
        <div className="ctl">
          <Icon name="mail"/>
          <input id="activate-email" required className="input" type="email" autoComplete="username"
            name="email" defaultValue={email} maxLength={254} autoCapitalize="none" spellCheck={false}/>
        </div>
      </div>
      <div className="field">
        <label htmlFor="activate-code">Activation code</label>
        <div className="ctl">
          <Icon name="shield"/>
          <input id="activate-code" required className="input" name="code" autoComplete="one-time-code"
            autoCapitalize="none" spellCheck={false} maxLength={24}/>
        </div>
      </div>
      <div className="field">
        <label htmlFor="activate-password">New password</label>
        <div className="ctl">
          <Icon name="key"/>
          <input id="activate-password" required className="input has-reveal" name="password" type={type}
            autoComplete="new-password" minLength={15} maxLength={128} aria-describedby="password-rule"/>
          <button type="button" aria-label={visible ? "Hide passwords" : "Show passwords"} aria-pressed={visible}
            aria-controls="activate-password activate-confirm" className="icon-btn reveal" onClick={() => setVisible((value) => !value)}>
            <Icon name={visible ? "eyeOff" : "eye"}/>
          </button>
        </div>
        <span className="hint" id="password-rule">15–128 characters</span>
      </div>
      <div className="field">
        <label htmlFor="activate-confirm">Confirm password</label>
        <div className="ctl">
          <Icon name="key"/>
          <input id="activate-confirm" required className="input" name="confirm" type={type}
            autoComplete="new-password" minLength={15} maxLength={128}/>
        </div>
      </div>
      {error && <p role="alert" className="note bad"><Icon name="alert"/><span>{error}</span></p>}
      <button type="submit" disabled={pending} className={pending ? "btn btn-primary btn-lg btn-block busy" : "btn btn-primary btn-lg btn-block"}>
        {pending ? "Activating…" : "Activate account"}
      </button>
    </form>
  );
}
