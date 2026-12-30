import Link from "next/link";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import StudentTable, { RegisterLink, summaryFields } from "../StudentTable";
import styles from "../admin.module.css";
import { statuses } from "@/lib/student/fields";

const pageSize = 10;

export default async function Directory({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("ADMIN");
  const params = await searchParams;
  const status = statuses.find((value) => value === params.status);
  const where = { status };
  const db = getPrisma();
  const count = await db.student.count({ where });
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page)) || 1));
  const students = await db.student.findMany({
    where, select: summaryFields, take: pageSize, skip: (page - 1) * pageSize,
    orderBy: [{ createdAt: "desc" }, { studentId: "asc" }],
  });
  const query = new URLSearchParams({ status: status ?? "" });
  const pageUrl = (value: number) => `/admin/students?${query}&page=${value}`;

  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.heading}>Student management</h1>
        <RegisterLink />
      </header>
      <section className={styles.panel} aria-label="Student directory">
        {status && <div className={styles.filters}>
          <Link href="/admin/students" className={styles.link}>Show all registrations</Link>
        </div>}
        {students.length ? <StudentTable students={students} /> : (
          <p className={styles.empty}>No registrations found.</p>
        )}
        <div className={styles.pagination}>
          <span>{count ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, count)} of {count} students</span>
          {page > 1 && <Link className={styles.secondaryButton} href={pageUrl(page - 1)}>Previous</Link>}
          {page < pages && <Link className={styles.secondaryButton} href={pageUrl(page + 1)}>Next</Link>}
        </div>
      </section>
    </>
  );
}
