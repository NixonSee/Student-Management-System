import type { CSSProperties } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import { Avatar, Crumbs, Icon } from "@/components/ui";
import { FlashToast } from "@/components/ui/Toast";
import { Status } from "../../StudentTable";
import { genderLabels } from "@/lib/student/fields";
import ActivationCode from "../ActivationCode";
import StudentForm from "../StudentForm";

type Detail = [label: string, value: string | number | null | undefined];

function Details({ title, items }: { title: string; items: Detail[] }) {
  return (
    <section className="panel" aria-label={title}>
      <div className="panel-h"><h2>{title}</h2></div>
      <dl className="dl" style={{ "--n": 2 } as CSSProperties}>
        {items.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd className={value || value === 0 ? undefined : "muted"}>{value || value === 0 ? value : "Not provided"}</dd></div>
        ))}
      </dl>
    </section>
  );
}

export default async function StudentProfile({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string; saved?: string }>;
}) {
  await requireRole("ADMIN");
  const { id } = await params;
  const { edit, saved } = await searchParams;
  const student = await getPrisma().student.findUnique({
    where: { id, user: { role: "STUDENT" } },
    include: { user: { select: { email: true, status: true } } },
  });
  if (!student) notFound();
  const { studentId, firstName, lastName, user, programme, intake, yearOfStudy, status,
    gender, dateOfBirth, phoneNumber, address } = student;
  const birth = dateOfBirth?.toISOString().slice(0, 10);
  if (edit === "1") {
    return <StudentForm student={{
      id, updatedAt: student.updatedAt.toISOString(),
      values: {
        studentId, firstName, lastName, email: user.email, programme, intake, status,
        yearOfStudy: String(yearOfStudy), dateOfBirth: birth ?? "", gender: gender ?? "",
        phoneNumber: phoneNumber ?? "", address: address ?? "",
      },
    }}/>;
  }
  const name = `${firstName} ${lastName}`;
  const signInEnabled = user.status === "ACTIVE";

  return (
    <>
      <Crumbs items={[{ label: "Student management", href: "/admin/students" }, { label: name }]}/>
      {(saved === "registered" || saved === "updated") && <FlashToast param="saved" message={`Student ${saved} successfully.`}/>}
      <section className="panel mb">
        <div className="prof">
          <Avatar name={name} id={studentId} size="lg"/>
          <div className="grow">
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <h1>{name}</h1><Status status={status}/>
            </div>
            <div className="meta">
              <span><Icon name="idcard" size={16}/>{studentId}</span>
              <span><Icon name="grad" size={16}/>{programme}</span>
              <span><Icon name="calendar" size={16}/>Intake {intake}, Year {yearOfStudy}</span>
            </div>
          </div>
          <div className="acts">
            <Link className="btn btn-secondary" href="/admin/students"><Icon name="arrowLeft"/>Student management</Link>
            <Link className="btn btn-primary" href={`/admin/students/${id}?edit=1`}><Icon name="pen"/>Edit student</Link>
          </div>
        </div>
      </section>
      <div className="layout cols-main">
        <div className="stack">
          <Details title="Student profile" items={[
            ["Student ID", studentId], ["University email", user.email],
          ]}/>
          <Details title="Academic information" items={[
            ["Programme", programme], ["Intake", intake], ["Year of study", yearOfStudy],
          ]}/>
          <Details title="Personal information" items={[
            ["Date of birth", birth], ["Gender", gender && genderLabels[gender]],
            ["Phone number", phoneNumber], ["Address", address],
          ]}/>
        </div>
        <aside className="stack">
          <section className="panel" aria-labelledby="sign-in-title">
            <div className="panel-h">
              <div><h2 id="sign-in-title">Account sign-in</h2><p>{signInEnabled ? "The student can sign in." : "Sign-in stays disabled until account activation."}</p></div>
              <span className={signInEnabled ? "badge b-ok" : "badge b-warn"}>{signInEnabled ? "Enabled" : "Disabled"}</span>
            </div>
            {user.status === "DISABLED" && status === "ACTIVE" && <ActivationCode studentId={id} email={user.email}/>}
          </section>
        </aside>
      </div>
    </>
  );
}
