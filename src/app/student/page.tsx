import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import UniversityBrand from "@/components/shared/UniversityBrand";
import PortalIcon from "@/components/shared/PortalIcon";
import { requireRole } from "@/lib/auth/server";
import { logoutAction } from "@/lib/auth/actions";
import { createStudentService } from "@/lib/student/service";
import { getPrisma } from "@/lib/db/prisma";
import { Status } from "../admin/StudentTable";
import { genderLabels } from "@/lib/student/fields";
import ui from "../admin/admin.module.css";
import styles from "./student.module.css";
import ContactForm from "./ContactForm";

export const metadata: Metadata = { title: "My profile | ABC University" };

export default async function StudentPage({ searchParams }: {
  searchParams: Promise<{ edit?: string; saved?: string }>;
}) {
  const user = await requireRole("STUDENT");
  const student = await createStudentService(getPrisma()).ownProfile(user.id);
  if (!student) notFound();
  const { edit, saved } = await searchParams;
  const details = [
    ["Student ID", student.studentId], ["University email", user.email],
    ["Programme", student.programme], ["Intake", student.intake],
    ["Year of study", student.yearOfStudy], ["Date of birth", student.dateOfBirth?.toISOString().slice(0, 10)],
    ["Gender", student.gender && genderLabels[student.gender]],
  ];

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <UniversityBrand />
        <form action={logoutAction}>
          <button type="submit" className={ui.secondaryButton}><PortalIcon name="logout" size={18} /> Sign out</button>
        </form>
      </header>
      <main className={styles.profile}>
        <h1 className={ui.heading}>My profile</h1>
        <section className={ui.panel}>
          <div className={ui.sectionHeader}>
            <h2>{student.firstName} {student.lastName}</h2>
            <Status status={student.status} />
          </div>
          <dl className={`${ui.fields} ${ui.details}`}>
            {details.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value || "Not provided"}</dd></div>
            ))}
          </dl>
          <p className={styles.help}>Contact your university administrator to correct your official details.</p>
        </section>
        <section className={ui.panel} id="contact">
          <div className={ui.sectionHeader}>
            <h2>Contact details</h2>
            {edit !== "1" && <Link className={ui.link} href="/student?edit=1#contact">
              <PortalIcon name="edit" size={17} /> Edit contact details
            </Link>}
          </div>
          {edit === "1" ? (
            <ContactForm updatedAt={student.updatedAt.toISOString()}
              phoneNumber={student.phoneNumber ?? ""} address={student.address ?? ""} />
          ) : (
            <div className={ui.details}>
              {saved === "1" && <p className={ui.success} role="status">Contact details saved.</p>}
              <dl className={`${ui.fields} ${styles.contacts}`}>
                <div><dt>Phone number</dt><dd>{student.phoneNumber || "Not provided"}</dd></div>
                <div><dt>Address</dt><dd>{student.address || "Not provided"}</dd></div>
              </dl>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
