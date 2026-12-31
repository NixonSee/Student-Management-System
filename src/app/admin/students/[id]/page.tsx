import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import PortalIcon from "@/components/shared/PortalIcon";
import { Status } from "../../StudentTable";
import styles from "../../admin.module.css";
import { genderLabels } from "@/lib/student/fields";
import ActivationCode from "../ActivationCode";
import StudentForm from "../StudentForm";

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
    }} />;
  }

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
        <Link className={styles.primaryButton} href={`/admin/students/${id}?edit=1`}>
          <PortalIcon name="edit" size={17} /> Edit student
        </Link>
      </header>
      {(saved === "registered" || saved === "updated") &&
        <p role="status" className={styles.success}>Student {saved} successfully.</p>}
      <section className={styles.panel}>
        <div className={styles.sectionHeader}><h2>Student profile</h2><Status status={status} /></div>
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
