"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/ui";
import { loginAction } from "@/lib/auth/actions";

export default function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, { error: null });
  const [visible, setVisible] = useState(false);
  return (
    <form action={action}>
      <div className="field">
        <label htmlFor="email">University email</label>
        <div className="ctl">
          <Icon name="mail"/>
          <input id="email" name="email" type="email" autoComplete="username" required
            autoCapitalize="none" spellCheck={false} maxLength={254}
            placeholder="Enter your university email" className="input"/>
        </div>
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <div className="ctl">
          <Icon name="key"/>
          <input id="password" name="password" type={visible ? "text" : "password"} required
            autoComplete="current-password" maxLength={128} placeholder="Enter your password" className="input has-reveal"/>
          <button type="button" aria-label={visible ? "Hide password" : "Show password"}
            aria-controls="password" aria-pressed={visible} className="icon-btn reveal"
            onClick={() => setVisible((previous) => !previous)}>
            <Icon name={visible ? "eyeOff" : "eye"}/>
          </button>
        </div>
      </div>
      {state.error && <p className="note bad" role="alert"><Icon name="alert"/><span>{state.error}</span></p>}
      <button className={pending ? "btn btn-primary btn-lg btn-block busy" : "btn btn-primary btn-lg btn-block"} disabled={pending} type="submit">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
