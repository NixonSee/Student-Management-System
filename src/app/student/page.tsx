import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/server";
import { createStudentService } from "@/lib/student/service";
import { getPrisma } from "@/lib/db/prisma";
import { Avatar, Icon } from "@/components/ui";
import { FlashToast } from "@/components/ui/Toast";
import { Status } from "../admin/StudentTable";
import { genderLabels } from "@/lib/student/fields";
import ContactForm from "./ContactForm";

export const metadata: Metadata = { title: "My profile | ABC University" };

const twoColumns = { "--n": 2 } as CSSProperties;

export default async function StudentPage({ searchParams }: {
  searchParams: Promise<{ edit?: string; saved?: string }>;
}) {
  const user = await requireRole("STUDENT");
  const student = await createStudentService(getPrisma()).ownProfile(user.id);
  if (!student) notFound();
  const { edit, saved } = await searchParams;
  const name = `${student.firstName} ${student.lastName}`;
  const details = [
    ["Student ID", student.studentId], ["University email", user.email],
    ["Programme", student.programme], ["Intake", student.intake],
    ["Year of study", student.yearOfStudy], ["Date of birth", student.dateOfBirth?.toISOString().slice(0, 10)],
    ["Gender", student.gender && genderLabels[student.gender]],
  ] as const;

  return (
    <>
      <header className="ph">
        <div>
          <h1>My profile</h1>
          <p>Your official record and contact details</p>
        </div>
      </header>
      <section className="panel mb" aria-label="Student summary">
        <div className="prof">
          <Avatar name={name} id={student.studentId} size="lg"/>
          <div className="grow">
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <h2>{name}</h2><Status status={student.status}/>
            </div>
            <div className="meta">
              <span><Icon name="idcard" size={16}/>{student.studentId}</span>
              <span><Icon name="grad" size={16}/>{student.programme}</span>
              <span><Icon name="calendar" size={16}/>Year {student.yearOfStudy}</span>
            </div>
          </div>
          <Link className="btn btn-secondary" href="/student/results"><Icon name="results"/>Examination Results</Link>
        </div>
      </section>
      <div className="layout cols-main">
        <section className="panel" aria-labelledby="official-title">
          <div className="panel-h">
            <div><h2 id="official-title">Official details</h2><p>Held by the university</p></div>
            <span className="badge b-neu no-dot"><Icon name="lock" size={14}/>Read only</span>
          </div>
          <dl className="dl" style={twoColumns}>
            {details.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd className={value ? undefined : "muted"}>{value || "Not provided"}</dd></div>
            ))}
          </dl>
          <div className="panel-b" style={{ paddingTop: 16 }}>
            <p className="note"><Icon name="info"/><span>Contact your university administrator to correct your official details.</span></p>
          </div>
        </section>
        <section className="panel" id="contact" aria-labelledby="contact-title" style={{ scrollMarginTop: 80 }}>
          <div className="panel-h">
            <div><h2 id="contact-title">Contact details</h2><p>You can update these yourself</p></div>
            {edit !== "1" && <Link className="link" href="/student?edit=1#contact"><Icon name="pen" size={16}/>Edit contact details</Link>}
          </div>
          {edit === "1" ? (
            <ContactForm updatedAt={student.updatedAt.toISOString()}
              phoneNumber={student.phoneNumber ?? ""} address={student.address ?? ""}/>
          ) : (
            <>
              {saved === "1" && <FlashToast param="saved" message="Contact details saved."/>}
              <dl className="dl" style={{ "--n": 1 } as CSSProperties}>
                <div><dt>Phone number</dt><dd className={student.phoneNumber ? undefined : "muted"}>{student.phoneNumber || "Not provided"}</dd></div>
                <div><dt>Address</dt><dd className={student.address ? undefined : "muted"}>{student.address || "Not provided"}</dd></div>
              </dl>
            </>
          )}
        </section>
      </div>
    </>
  );
}
