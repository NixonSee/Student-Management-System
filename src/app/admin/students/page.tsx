import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import PortalIcon from "@/components/shared/PortalIcon";
import StudentTable, { RegisterLink, summaryFields } from "../StudentTable";
import styles from "../admin.module.css";
import { statuses, statusLabels } from "@/lib/student/fields";

const pageSize = 10;

export default async function Directory({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("ADMIN");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 150) : "";
  const programme = typeof params.programme === "string" ? params.programme : "";
  const intake = typeof params.intake === "string" ? params.intake : "";
  const status = statuses.find((value) => value === params.status);
  const contains = { contains: q, mode: "insensitive" } as const;
  const where: Prisma.StudentWhereInput = {
    status, programme: programme || undefined, intake: intake || undefined,
    OR: q ? [
      { studentId: contains }, { user: { email: contains } },
      { AND: q.split(/\s+/).map((word) => ({
        OR: [{ firstName: { contains: word, mode: "insensitive" } },
          { lastName: { contains: word, mode: "insensitive" } }],
      })) },
    ] : undefined,
  };
  const db = getPrisma();
  const [count, programmes, intakes] = await Promise.all([
    db.student.count({ where }),
    db.student.groupBy({ by: ["programme"], orderBy: { programme: "asc" } }),
    db.student.groupBy({ by: ["intake"], orderBy: { intake: "desc" } }),
  ]);
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page)) || 1));
  const students = await db.student.findMany({
    where, select: summaryFields, take: pageSize, skip: (page - 1) * pageSize,
    orderBy: [{ createdAt: "desc" }, { studentId: "asc" }],
  });
  const query = new URLSearchParams({ q, programme, intake, status: status ?? "" });
  const pageUrl = (value: number) => `/admin/students?${query}&page=${value}`;

  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.heading}>Student management</h1>
        <RegisterLink />
      </header>
      <section className={styles.panel} aria-label="Student directory">
        <form className={styles.filters} key={query.toString()} method="get">
          <label className={styles.search}>
            <span className="sr-only">Find a student</span>
            <PortalIcon name="search" size={18} />
            <input type="search" name="q" defaultValue={q} className={styles.field} maxLength={150}
              placeholder="Search name, ID or email" />
          </label>
          <select name="programme" aria-label="Programme" defaultValue={programme} className={styles.field}>
            <option value="">All programmes</option>
            {programmes.map(({ programme }) => <option key={programme}>{programme}</option>)}
          </select>
          <select name="intake" aria-label="Intake" defaultValue={intake} className={styles.field}>
            <option value="">All intakes</option>
            {intakes.map(({ intake }) => <option key={intake}>{intake}</option>)}
          </select>
          <select name="status" aria-label="Status" defaultValue={status ?? ""} className={styles.field}>
            <option value="">All statuses</option>
            {statuses.map((value) => <option key={value} value={value}>{statusLabels[value]}</option>)}
          </select>
          <button type="submit" className={styles.secondaryButton}>Apply</button>
          {(q || status || programme || intake) && <Link href="/admin/students" className={styles.link}>Clear</Link>}
        </form>
        {students.length ? <StudentTable students={students} /> : (
          <p className={styles.empty}>No students found. Try a different search or clear the filters.</p>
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
