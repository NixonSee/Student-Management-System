import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { Avatar, Icon } from "@/components/ui";
import { statusLabels } from "@/lib/student/fields";

export const summaryFields = {
  id: true, firstName: true, lastName: true, studentId: true, status: true,
  programme: true, intake: true, yearOfStudy: true, user: { select: { email: true } },
} satisfies Prisma.StudentSelect;

type Summary = Prisma.StudentGetPayload<{ select: typeof summaryFields }>;

const statusTones = { ACTIVE: "b-ok", INACTIVE: "b-neu", GRADUATED: "b-info", SUSPENDED: "b-bad" } as const;

export function RegisterLink() {
  return <Link className="btn btn-primary" href="/admin/students/new"><Icon name="userPlus"/>Register student</Link>;
}

export function Status({ status }: Pick<Summary, "status">) {
  return <span className={`badge ${statusTones[status]}`}>{statusLabels[status]}</span>;
}

export default function StudentTable({ students, compact = false }: { students: Summary[]; compact?: boolean }) {
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead><tr>
          <th scope="col">Student</th>
          {!compact && <th scope="col" className="hide-sm">Student ID</th>}
          <th scope="col">Programme</th>
          <th scope="col">Intake</th>
          {!compact && <th scope="col" className="c hide-sm">Year</th>}
          <th scope="col">Status</th>
          <th scope="col"><span className="sr-only">Open profile</span></th>
        </tr></thead>
        <tbody>
          {students.map((student) => {
            const name = `${student.firstName} ${student.lastName}`;
            return (
              <tr key={student.id} className="row-link">
                <td>
                  <div className="who">
                    <Avatar name={name} id={student.studentId}/>
                    <div>
                      <b><Link href={`/admin/students/${student.id}`} className="row-target name-link">{name}</Link></b>
                      <small>{compact ? student.studentId : student.user.email}</small>
                    </div>
                  </div>
                </td>
                {!compact && <td className="code hide-sm">{student.studentId}</td>}
                <td className="wrap">{student.programme}</td>
                <td>{student.intake}</td>
                {!compact && <td className="c hide-sm">{student.yearOfStudy}</td>}
                <td><Status status={student.status}/></td>
                <td className="r row-chev"><Icon name="chevronRight"/></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
