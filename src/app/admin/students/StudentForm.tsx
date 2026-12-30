"use client";

import Link from "next/link";
import { useActionState } from "react";
import styles from "../admin.module.css";
import { saveStudent } from "./actions";
import { genders, genderLabels, statuses, statusLabels, type StudentFields } from "@/lib/student/fields";

const blank: StudentFields = {
  firstName: "", lastName: "", studentId: "", email: "", programme: "", intake: "",
  yearOfStudy: "", gender: "", dateOfBirth: "", phoneNumber: "", address: "", status: "ACTIVE",
};

type RecordToEdit = { id: string; updatedAt: string; values: StudentFields };

export default function StudentForm({ student }: { student?: RecordToEdit }) {
  const record = student ? { id: student.id, updatedAt: student.updatedAt } : null;
  const [{ error, values }, action, pending] = useActionState(saveStudent.bind(null, record), {
    values: student?.values ?? blank, error: "",
  });
  const back = student ? `/admin/students/${student.id}` : "/admin/students";
  const title = student ? "Edit student" : "Register student";

  function field(name: keyof StudentFields, label: string, type = "text", required = true) {
    return (
      <label>{label}
        <input className={styles.field} name={name} type={type} required={required}
          maxLength={type === "email" ? 254 : 500} min={type === "number" ? 1 : undefined}
          defaultValue={values[name]} />
      </label>
    );
  }

  return (
    <>
      <header>
        <Link className={styles.back} href={back}>{student ? "Student profile" : "Student management"}</Link>
        <h1 className={styles.heading}>{title}</h1>
      </header>
      <form className={`${styles.panel} ${styles.editor}`} action={action}>
        <fieldset>
          <legend>Student details</legend>
          <div className={styles.fields}>
            {field("firstName", "First name")}
            {field("lastName", "Last name")}
            {field("studentId", "Student ID")}
            {field("email", "University email", "email")}
          </div>
        </fieldset>
        <fieldset>
          <legend>Academic information</legend>
          <div className={styles.fields}>
            {field("programme", "Programme")}
            {field("intake", "Intake")}
            {field("yearOfStudy", "Year of study", "number")}
            {student && <label>Student status
              <select className={styles.field} name="status" defaultValue={values.status}>
                {statuses.map((s) => <option key={s} value={s}>{statusLabels[s]}</option>)}
              </select>
            </label>}
          </div>
        </fieldset>
        <fieldset>
          <legend>Personal information <span>Optional</span></legend>
          <div className={styles.fields}>
            {field("dateOfBirth", "Date of birth", "date", false)}
            <label>Gender
              <select className={styles.field} name="gender" defaultValue={values.gender}>
                <option value="">Unspecified</option>
                {genders.map((g) => <option key={g} value={g}>{genderLabels[g]}</option>)}
              </select>
            </label>
            {field("phoneNumber", "Phone number", "tel", false)}
            {field("address", "Address", "text", false)}
          </div>
        </fieldset>
        {!student && <p className={styles.note}>New students have active academic status. Sign-in stays disabled until account activation.</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
        <div className={styles.actions}>
          <Link href={back} className={styles.secondaryButton}>Cancel</Link>
          <button type="submit" className={styles.primaryButton} disabled={pending}>
            {pending ? "Saving…" : student ? "Save changes" : title}
          </button>
        </div>
      </form>
    </>
  );
}
