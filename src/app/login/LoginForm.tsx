"use client";

import { useActionState, useState } from "react";
import { loginAction } from "@/lib/auth/actions";
import styles from "./login.module.css";

export default function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, { error: null });
  const [visible, setVisible] = useState(false);
  return (
    <form action={action} className={styles.form}>
      <div>
        <label htmlFor="email" className={styles.label}>Email address</label>
        <input id="email" name="email" type="email" autoComplete="username" required
          maxLength={254} placeholder="Enter your university email" className={styles.field} />
      </div>
      <div>
        <label htmlFor="password" className={styles.label}>Password</label>
        <div className={styles.password}>
          <input id="password" name="password" type={visible ? "text" : "password"} required
            autoComplete="current-password" maxLength={128} placeholder="Enter your password" className={styles.field} />
          <button type="button" aria-pressed={visible} aria-controls="password" className={styles.showPassword}
            onClick={() => setVisible((previous) => !previous)}>{visible ? "Hide" : "Show"}</button>
        </div>
      </div>
      {state.error && <p className={styles.error} role="alert">{state.error}</p>}
      <button className={styles.submit} disabled={pending} type="submit">{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
