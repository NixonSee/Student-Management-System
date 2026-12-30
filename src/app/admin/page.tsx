import Link from "next/link";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import PortalIcon from "@/components/shared/PortalIcon";
import StudentTable, { RegisterLink, summaryFields } from "./StudentTable";
import { statuses, statusLabels } from "@/lib/student/fields";
import styles from "./admin.module.css";

export default async function AdminPage() {
  await requireRole("ADMIN");
  const db = getPrisma();
  const [students, counts, programmes, intakes] = await Promise.all([
    db.student.findMany({
      select: summaryFields, take: 6, orderBy: [{ createdAt: "desc" }, { studentId: "asc" }],
    }),
    db.student.groupBy({ by: ["status"], _count: true }),
    db.student.groupBy({ by: ["programme"] }),
    db.student.groupBy({ by: ["intake"] }),
  ]);
  const total = counts.reduce((sum, row) => sum + row._count, 0);
  const breakdown = statuses.map((status) => ({
    status, count: counts.find((row) => row.status === status)?._count ?? 0,
  }));
  let offset = 0;
  const segments = breakdown.map(({ status, count }) => {
    const start = offset;
    offset += total ? count / total * 100 : 0;
    return `var(--${status}) ${start}% ${offset}%`;
  });

  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.heading}>Admin overview</h1>
        <RegisterLink />
      </header>
      <dl className={styles.metrics}>
        <div>
          <dt><PortalIcon name="students" size={26} />Total students</dt>
          <dd>{total}</dd>
        </div>
        <div>
          <dt><PortalIcon name="course" size={26} />Programmes</dt>
          <dd>{programmes.length}</dd>
        </div>
        <div>
          <dt><PortalIcon name="assessments" size={26} />Intakes</dt>
          <dd>{intakes.length}</dd>
        </div>
      </dl>
      <div className={styles.overview}>
        <section className={styles.panel}>
          <div className={styles.sectionHeader}>
            <h2>Recent registrations</h2>
            <Link className={styles.link} href="/admin/students">View all <PortalIcon name="arrow" size={16} /></Link>
          </div>
          {students.length ? <StudentTable students={students} compact /> :
            <p className={styles.empty}>Register your first student to see their details here.</p>}
        </section>
        <section className={`${styles.panel} ${styles.breakdown}`}>
          <div className={styles.sectionHeader}><h2>Student status</h2></div>
          <div className={styles.ring} aria-hidden="true"
            style={{ background: total ? `conic-gradient(${segments.join(",")})` : "var(--border)" }}>
            <div><strong>{total}</strong>Students</div>
          </div>
          {breakdown.map(({ status, count }) => (
            <Link key={status} className={styles.legend} data-status={status} href={`/admin/students?status=${status}`}>
              {statusLabels[status]} <strong>{count}</strong><PortalIcon name="chevron" className={styles.chevron} size={15} />
            </Link>
          ))}
        </section>
      </div>
    </>
  );
}
