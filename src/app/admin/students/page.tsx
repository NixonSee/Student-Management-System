import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import { Crumbs, Empty, Icon } from "@/components/ui";
import SelectMenu from "@/components/ui/SelectMenu";
import StudentTable, { RegisterLink, summaryFields } from "../StudentTable";
import { statuses, statusLabels } from "@/lib/student/fields";

const pageSize = 10;

function pageList(page: number, pages: number) {
  const wanted = new Set([1, pages, page - 1, page, page + 1].filter((value) => value >= 1 && value <= pages));
  const sorted = [...wanted].sort((a, b) => a - b);
  return sorted.flatMap((value, index) => index && value - sorted[index - 1] > 1 ? ["gap" as const, value] : [value]);
}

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
  const base: Prisma.StudentWhereInput = {
    programme: programme || undefined, intake: intake || undefined,
    OR: q ? [
      { studentId: contains }, { user: { email: contains } },
      { AND: q.split(/\s+/).map((word) => ({
        OR: [{ firstName: { contains: word, mode: "insensitive" } },
          { lastName: { contains: word, mode: "insensitive" } }],
      })) },
    ] : undefined,
  };
  const where: Prisma.StudentWhereInput = { ...base, status };
  const db = getPrisma();
  const [count, programmes, intakes, statusCounts] = await Promise.all([
    db.student.count({ where }),
    db.student.groupBy({ by: ["programme"], orderBy: { programme: "asc" } }),
    db.student.groupBy({ by: ["intake"], orderBy: { intake: "desc" } }),
    db.student.groupBy({ by: ["status"], where: base, _count: true }),
  ]);
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page)) || 1));
  const students = await db.student.findMany({
    where, select: summaryFields, take: pageSize, skip: (page - 1) * pageSize,
    orderBy: [{ createdAt: "desc" }, { studentId: "asc" }],
  });
  const query = new URLSearchParams({ q, programme, intake, status: status ?? "" });
  const pageUrl = (value: number) => `/admin/students?${query}&page=${value}`;
  const statusUrl = (value: string) => `/admin/students?${new URLSearchParams({ q, programme, intake, status: value })}`;
  const baseTotal = statusCounts.reduce((sum, row) => sum + row._count, 0);
  const filtered = Boolean(q || status || programme || intake);

  return (
    <>
      <Crumbs items={[{ label: "Overview", href: "/admin" }, { label: "Student management" }]}/>
      <header className="ph">
        <div>
          <h1>Student management</h1>
          <p>Search, filter and open student records.</p>
        </div>
        <div className="acts"><RegisterLink/></div>
      </header>
      <section className="panel clip" aria-label="Student directory">
        <form className="toolbar" key={query.toString()} method="get" role="search">
          <label className="searchbox">
            <span className="sr-only">Find a student</span>
            <Icon name="search"/>
            <input type="search" name="q" defaultValue={q} className="input" maxLength={150}
              placeholder="Search name, ID or email"/>
          </label>
          <SelectMenu variant="pill" name="programme" label="Programme" defaultValue={programme}
            options={[{ value: "", label: "All programmes" }, ...programmes.map(({ programme }) => ({ value: programme, label: programme }))]}/>
          <SelectMenu variant="pill" name="intake" label="Intake" defaultValue={intake}
            options={[{ value: "", label: "All intakes" }, ...intakes.map(({ intake }) => ({ value: intake, label: intake }))]}/>
          <SelectMenu variant="pill" name="status" label="Status" defaultValue={status ?? ""}
            options={[{ value: "", label: "All statuses" }, ...statuses.map((value) => ({ value, label: statusLabels[value] }))]}/>
          <button type="submit" className="btn btn-secondary">Apply</button>
          <span className="grow"/>
          {filtered && <Link href="/admin/students" className="btn btn-ghost btn-sm"><Icon name="refresh" size={16}/>Clear</Link>}
        </form>
        <nav className="toolbar" aria-label="Filter by status">
          <div className="chips">
            <Link className="chip" href={statusUrl("")} aria-current={!status ? "true" : undefined}>All<i>{baseTotal}</i></Link>
            {statuses.map((value) => (
              <Link key={value} className="chip" href={statusUrl(value)} aria-current={status === value ? "true" : undefined}>
                {statusLabels[value]}<i>{statusCounts.find((row) => row.status === value)?._count ?? 0}</i>
              </Link>
            ))}
          </div>
        </nav>
        {students.length ? <StudentTable students={students}/> : (
          <div className="tbl-wrap"><Empty title="No students found"
            action={filtered ? <Link href="/admin/students" className="btn btn-secondary btn-sm"><Icon name="refresh" size={16}/>Clear filters</Link> : undefined}>
            {filtered ? "Try a different search or clear the filters." : "Register a student to start the directory."}</Empty></div>
        )}
        <div className="pager">
          <span>{count ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, count)} of {count} students</span>
          {pages > 1 && (
            <nav className="pg" aria-label="Pagination">
              {page > 1 ? <Link href={pageUrl(page - 1)} aria-label="Previous page"><Icon name="chevronLeft" size={16}/></Link>
                : <span aria-disabled="true"><Icon name="chevronLeft" size={16}/></span>}
              {pageList(page, pages).map((value, index) => value === "gap"
                ? <span key={`gap-${index}`} className="pg-text" aria-hidden="true">…</span>
                : <Link key={value} href={pageUrl(value)} aria-current={value === page ? "page" : undefined} aria-label={`Page ${value}`}>{value}</Link>)}
              {page < pages ? <Link href={pageUrl(page + 1)} aria-label="Next page"><Icon name="chevronRight" size={16}/></Link>
                : <span aria-disabled="true"><Icon name="chevronRight" size={16}/></span>}
            </nav>
          )}
        </div>
      </section>
    </>
  );
}
