"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Icon } from "@/components/ui";
import type { Contact } from "@/lib/student/contact";
import { saveContact } from "./actions";

export default function ContactForm({ updatedAt, phoneNumber, address }: Contact & { updatedAt: string }) {
  const [state, action, pending] = useActionState(saveContact.bind(null, updatedAt), {
    phoneNumber, address, error: "",
  });
  return (
    <form action={action} className="panel-b stack-sm" style={{ gap: 16 }}>
      <div className="field">
        <label htmlFor="contact-phone">Phone number</label>
        <input id="contact-phone" type="tel" autoComplete="tel" className="input" name="phoneNumber"
          maxLength={500} defaultValue={state.phoneNumber}/>
      </div>
      <div className="field">
        <label htmlFor="contact-address">Address</label>
        <input id="contact-address" type="text" autoComplete="street-address" className="input" name="address"
          maxLength={500} defaultValue={state.address}/>
      </div>
      {state.error && <p role="alert" className="note bad"><Icon name="alert"/><span>{state.error}</span></p>}
      <div className="form-actions">
        <Link className="btn btn-secondary" href="/student#contact">Cancel</Link>
        <button className={pending ? "btn btn-primary busy" : "btn btn-primary"} type="submit" disabled={pending}>
          {!pending && <Icon name="check"/>}{pending ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}
