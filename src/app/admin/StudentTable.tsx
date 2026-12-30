import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import PortalIcon from "@/components/shared/PortalIcon";
import { statusLabels } from "@/lib/student/fields";
import styles from "./admin.module.css";

export const summaryFields = {
  id: true, firstName: true, lastName: true, studentId: true, status: true,
  programme: true, intake: true, yearOfStudy: true, user: { select: { email: true } },
} satisfies Prisma.StudentSelect;

type Summary = Prisma.StudentGetPayload<{ select: typeof summaryFields }>;

export function RegisterLink() {
  return <Link className={styles.primaryButton} href="/admin/students/new">
    <PortalIcon name="plus" size={17} /> Register student
  </Link>;
}

export function Status({ status }: Pick<Summary, "status">) {
  return <span className={styles.status} data-status={status}>{statusLabels[status]}</span>;
}

export default function StudentTable({ students, compact = false }: { students: Summary[]; compact?: boolean }) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead><tr>
          <th>Student</th>
          <th>Programme</th>
          {!compact && <th>Intake</th>}
          <th>Status</th>
          <th><span className="sr-only">Open profile</span></th>
        </tr></thead>
        <tbody>
          {students.map((student) => (
            <tr key={student.id}>
              <td>
                <Link href={`/admin/students/${student.id}`} className={styles.person}>
                  <span className={styles.avatar} aria-hidden="true">{student.firstName[0]}{student.lastName[0]}</span>
                  <span>{student.firstName} {student.lastName}
                    <small>{student.studentId}{!compact && <> · {student.user.email}</>}</small>
                  </span>
                </Link>
              </td>
              <td>{student.programme}{!compact && <small>Year {student.yearOfStudy}</small>}</td>
              {!compact && <td>{student.intake}</td>}
              <td><Status status={student.status} /></td>
              <td><PortalIcon name="chevron" className={styles.chevron} size={16} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
