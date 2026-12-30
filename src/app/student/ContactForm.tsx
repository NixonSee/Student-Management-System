"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { Contact } from "@/lib/student/contact";
import ui from "../admin/admin.module.css";
import styles from "./student.module.css";
import { saveContact } from "./actions";

export default function ContactForm({ updatedAt, phoneNumber, address }: Contact & { updatedAt: string }) {
  const [state, action, pending] = useActionState(saveContact.bind(null, updatedAt), {
    phoneNumber, address, error: "",
  });
  return (
    <form action={action} className={`${ui.editor} ${styles.contactForm}`}>
      <div className={ui.fields}>
        <label>Phone number
          <input type="tel" autoComplete="tel" className={ui.field} name="phoneNumber"
            maxLength={500} defaultValue={state.phoneNumber} />
        </label>
        <label>Address
          <input type="text" autoComplete="street-address" className={ui.field} name="address"
            maxLength={500} defaultValue={state.address} />
        </label>
      </div>
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      <div className={ui.actions}>
        <Link className={ui.secondaryButton} href="/student#contact">Cancel</Link>
        <button className={ui.primaryButton} type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}
