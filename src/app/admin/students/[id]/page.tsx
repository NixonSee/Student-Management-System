import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import { Status } from "../../StudentTable";
import styles from "../../admin.module.css";
import { genderLabels } from "@/lib/student/fields";
import ActivationCode from "../ActivationCode";

export default async function StudentProfile({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  await requireRole("ADMIN");
  const { id } = await params;
  const { saved } = await searchParams;
  const student = await getPrisma().student.findUnique({
    where: { id, user: { role: "STUDENT" } },
    include: { user: { select: { email: true, status: true } } },
  });
  if (!student) notFound();
  const { studentId, firstName, lastName, user, programme, intake, yearOfStudy, status,
    gender, dateOfBirth, phoneNumber, address } = student;
  const birth = dateOfBirth?.toISOString().slice(0, 10);

  const details = [
    ["Student ID", studentId], ["University email", user.email],
    ["Programme", programme], ["Intake", intake],
    ["Year of study", yearOfStudy], ["Account sign-in", user.status === "ACTIVE" ? "Enabled" : "Disabled"],
    ["Date of birth", birth], ["Gender", gender && genderLabels[gender]],
    ["Phone number", phoneNumber], ["Address", address],
  ];

  return (
    <>
      <header className={styles.header}>
        <div>
          <Link className={styles.back} href="/admin/students">Student management</Link>
          <h1 className={styles.heading}>{firstName} {lastName}</h1>
        </div>
      </header>
      {saved === "registered" &&
        <p role="status" className={styles.success}>Student {saved} successfully.</p>}
      <section className={styles.panel}>
        <div className={styles.sectionHeader}><h2>Registration details</h2><Status status={status} /></div>
        <dl className={`${styles.fields} ${styles.details}`}>
          {details.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value || "Not provided"}</dd></div>
          ))}
        </dl>
      </section>
      {user.status === "DISABLED" && status === "ACTIVE" &&
        <ActivationCode studentId={id} email={user.email} />}
    </>
  );
}
