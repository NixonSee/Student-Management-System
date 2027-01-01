"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { Crumbs, Icon } from "@/components/ui";
import SelectMenu from "@/components/ui/SelectMenu";
import { saveStudent } from "./actions";
import { genders, genderLabels, statuses, statusLabels, type StudentFields } from "@/lib/student/fields";

const blank: StudentFields = {
  firstName: "", lastName: "", studentId: "", email: "", programme: "", intake: "",
  yearOfStudy: "", gender: "", dateOfBirth: "", phoneNumber: "", address: "", status: "ACTIVE",
};

type RecordToEdit = { id: string; updatedAt: string; values: StudentFields };

function Section({ title, optional, children }: { title: string; optional?: boolean; children: ReactNode }) {
  return (
    <fieldset className="panel">
      <legend className="sr-only">{title}{optional ? " (Optional)" : ""}</legend>
      <div className="panel-h" aria-hidden="true">
        <h2>{title} {optional && <span className="opt" style={{ fontWeight: 500, color: "var(--faint)", fontSize: 15 }}>Optional</span>}</h2>
      </div>
      <div className="panel-b"><div className="form-grid">{children}</div></div>
    </fieldset>
  );
}

export default function StudentForm({ student }: { student?: RecordToEdit }) {
  const record = student ? { id: student.id, updatedAt: student.updatedAt } : null;
  const [{ error, values }, action, pending] = useActionState(saveStudent.bind(null, record), {
    values: student?.values ?? blank, error: "",
  });
  const back = student ? `/admin/students/${student.id}` : "/admin/students";
  const title = student ? "Edit student" : "Register student";
  const name = student ? `${student.values.firstName} ${student.values.lastName}` : "";

  function field(key: keyof StudentFields, label: string, type = "text", required = true, full = false) {
    const id = `student-${key}`;
    return (
      <div className={full ? "field full" : "field"}>
        <label htmlFor={id}>{label}</label>
        <input id={id} className="input" name={key} type={type} required={required}
          maxLength={type === "email" ? 254 : 500} min={type === "number" ? 1 : undefined}
          defaultValue={values[key]}/>
      </div>
    );
  }

  return (
    <>
      <Crumbs items={student
        ? [{ label: "Student management", href: "/admin/students" }, { label: name, href: back }, { label: "Edit" }]
        : [{ label: "Student management", href: "/admin/students" }, { label: "Register student" }]}/>
      <header className="ph">
        <div>
          <h1>{title}</h1>
          <p>{student ? `Update ${name}'s record.` : "Add a student record to the directory."}</p>
        </div>
      </header>
      <form action={action} className="layout cols-main">
        <div className="stack">
          <Section title="Student details">
            {field("firstName", "First name")}
            {field("lastName", "Last name")}
            {field("studentId", "Student ID")}
            {field("email", "University email", "email")}
          </Section>
          <Section title="Academic information">
            {field("programme", "Programme", "text", true, true)}
            {field("intake", "Intake")}
            {field("yearOfStudy", "Year of study", "number")}
            {student && (
              <div className="field">
                <label id="student-status-label" htmlFor="student-status">Student status</label>
                <SelectMenu id="student-status" labelledBy="student-status-label" name="status" defaultValue={values.status}
                  options={statuses.map((value) => ({ value, label: statusLabels[value] }))}/>
              </div>
            )}
          </Section>
          <Section title="Personal information" optional>
            {field("dateOfBirth", "Date of birth", "date", false)}
            <div className="field">
              <label id="student-gender-label" htmlFor="student-gender">Gender</label>
              <SelectMenu id="student-gender" labelledBy="student-gender-label" name="gender" defaultValue={values.gender}
                options={[{ value: "", label: "Unspecified" }, ...genders.map((value) => ({ value, label: genderLabels[value] }))]}/>
            </div>
            {field("phoneNumber", "Phone number", "tel", false)}
            {field("address", "Address", "text", false, true)}
          </Section>
        </div>
        <aside className="stack" style={{ position: "sticky", top: 24 }}>
          {!student && <p className="note info"><Icon name="info"/><span>New students have active academic status. Sign-in stays disabled until account activation.</span></p>}
          {error && <p className="note bad" role="alert"><Icon name="alert"/><span>{error}</span></p>}
          <div style={{ display: "flex", gap: 10 }}>
            <Link href={back} className="btn btn-secondary" style={{ flex: 1 }}>Cancel</Link>
            <button type="submit" className={pending ? "btn btn-primary busy" : "btn btn-primary"} disabled={pending} style={{ flex: 1.4 }}>
              {!pending && <Icon name="check"/>}
              {pending ? "Saving…" : student ? "Save changes" : title}
            </button>
          </div>
        </aside>
      </form>
    </>
  );
}
