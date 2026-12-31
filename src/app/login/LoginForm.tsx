"use client";

import { useActionState, useState } from "react";
import PortalIcon from "@/components/shared/PortalIcon";
import { loginAction } from "@/lib/auth/actions";
import styles from "./login.module.css";

export default function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, { error: null });
  const [visible, setVisible] = useState(false);
  return (
    <form action={action} className={styles.form}>
      <div>
        <label htmlFor="email" className={styles.label}>University email</label>
        <div className={styles.control}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
            <rect x="2.5" y="4.5" width="19" height="15" rx="3" />
            <path d="m3 6 8 6a1.7 1.7 0 0 0 2 0l8-6" />
          </svg>
          <input id="email" name="email" type="email" autoComplete="username" required
            autoCapitalize="none" spellCheck={false} maxLength={254}
            placeholder="Enter your university email" className={styles.field} />
        </div>
      </div>
      <div>
        <label htmlFor="password" className={styles.label}>Password</label>
        <div className={styles.control}>
          <PortalIcon name="lock" />
          <input id="password" name="password" type={visible ? "text" : "password"} required
            autoComplete="current-password" maxLength={128} placeholder="Enter your password" className={styles.field} />
          <button type="button" aria-label={visible ? "Hide password" : "Show password"}
            aria-controls="password" className={styles.showPassword}
            onClick={() => setVisible((previous) => !previous)}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              {visible ? (
                <path d="M3 3l18 18M9 5.5A10 10 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3 4M6 7a21 21 0 0 0-4 5s4 7 10 7c1.9 0 3.6-.6 5-1.5M10 10a3 3 0 0 0 4 4" />
              ) : (
                <>
                  <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
                  <circle cx="12" cy="12" r="3" />
                </>
              )}
            </svg>
          </button>
        </div>
      </div>
      {state.error && <p className={styles.error} role="alert">{state.error}</p>}
      <button className={styles.submit} disabled={pending} type="submit">
        {pending ? "Signing in…" : "Sign in"}
        {!pending && <PortalIcon name="arrow" size={19} />}
      </button>
    </form>
  );
}
