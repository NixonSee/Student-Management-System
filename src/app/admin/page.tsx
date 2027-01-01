import type { CSSProperties } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import { getSemesterResultsPage } from "@/lib/results/server";
import { cohortsHref, cohortStatusLabels } from "@/lib/results/cohort-links";
import { Crest, Empty, Icon, Tile } from "@/components/ui";
import StudentTable, { RegisterLink, summaryFields } from "./StudentTable";
import { statuses, statusLabels } from "@/lib/student/fields";

const zone = "Asia/Kuala_Lumpur";

function greeting(now: Date) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: zone }).format(now));
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

async function resultsSummary() {
  try {
    const { counts, filters } = await getSemesterResultsPage({});
    return { counts, semester: filters.semester };
  } catch {
    return null;
  }
}

const resultTiles = [
  { key: "READY", color: "#7FA2DA" }, { key: "BLOCKED", color: "#E0907F" },
  { key: "PARTIAL", color: "#E2B65A" }, { key: "PUBLISHED", color: "#5FAE83" },
] as const;

export default async function AdminPage() {
  const admin = await requireRole("ADMIN");
  const db = getPrisma();
  const [students, counts, programmes, intakes, results] = await Promise.all([
    db.student.findMany({
      select: summaryFields, take: 6, orderBy: [{ createdAt: "desc" }, { studentId: "asc" }],
    }),
    db.student.groupBy({ by: ["status"], _count: true }),
    db.student.groupBy({ by: ["programme"] }),
    db.student.groupBy({ by: ["intake"] }),
    resultsSummary(),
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
  const active = breakdown.find(({ status }) => status === "ACTIVE")?.count ?? 0;
  const now = new Date();
  const firstName = admin.name.split(/\s+/)[0] || admin.name;

  return (
    <>
      <section className="hello">
        <Crest className="crest-mark"/>
        <div>
          <span className="date">{new Intl.DateTimeFormat("en-MY", { dateStyle: "full", timeZone: zone }).format(now)}</span>
          <h1>{greeting(now)}, {firstName}</h1>
          <p>Admin overview of {total} student{total === 1 ? "" : "s"} across {programmes.length} programme{programmes.length === 1 ? "" : "s"}.</p>
        </div>
        <div className="acts">
          <Link className="btn btn-secondary" href="/admin/students"><Icon name="users"/>Student management</Link>
          <RegisterLink/>
        </div>
      </section>

      <div className="tiles">
        <Tile tone="feature" label="Total students" icon="users" value={total} sub={`${active} active`} href="/admin/students"/>
        <Tile tone="sage" label="Active students" icon="checkCircle" value={active} sub="Current academic status" href="/admin/students?status=ACTIVE"/>
        <Tile tone="sky" label="Programmes" icon="grad" value={programmes.length} sub="With registered students"/>
        <Tile tone="butter" label="Intakes" icon="calendar" value={intakes.length} sub="With registered students"/>
      </div>

      <div className="layout cols-main">
        <div className="stack">
          <section className="panel clip" aria-labelledby="recent-title">
            <div className="panel-h">
              <div><h2 id="recent-title">Recent registrations</h2><p>The six newest student records</p></div>
              <Link className="link" href="/admin/students">View all <Icon name="chevronRight" size={16}/></Link>
            </div>
            {students.length ? <StudentTable students={students} compact/> :
              <div className="tbl-wrap"><Empty title="No students yet" icon="userPlus">Register your first student to see their details here.</Empty></div>}
          </section>
          {results && (
            <section className="panel" aria-labelledby="results-title">
              <div className="panel-h">
                <div><h2 id="results-title">Examination Results</h2>
                  <p>{results.counts.total} semester result{results.counts.total === 1 ? "" : "s"}{results.semester !== "all" ? ` in ${results.semester}` : ""}</p></div>
                <Link className="link" href={cohortsHref({ semester: results.semester })}>Open results <Icon name="chevronRight" size={16}/></Link>
              </div>
              <div className="panel-b">
                {results.counts.total > 0 && (
                  <div style={{ display: "flex", height: 14, borderRadius: 999, overflow: "hidden", gap: 3 }} aria-hidden="true">
                    {resultTiles.filter(({ key }) => key !== "PARTIAL" && results.counts[key]).map(({ key, color }) =>
                      <span key={key} style={{ flex: results.counts[key], background: color }}/>)}
                  </div>
                )}
                <div className="facts" style={{ marginTop: results.counts.total ? 16 : 0 }}>
                  {resultTiles.map(({ key }) => (
                    <Link key={key} href={cohortsHref({ semester: results.semester, status: key })} className="li"
                      style={{ display: "block", border: 0, padding: "12px 14px", borderRadius: 14, background: "var(--sunken)" }}>
                      <small>{cohortStatusLabels[key]}</small>
                      <b style={{ fontSize: 24, letterSpacing: "-.02em" }}>{results.counts[key]}</b>
                    </Link>
                  ))}
                </div>
              </div>
            </section>
          )}
        </div>
        <aside className="stack">
          <section className="panel" aria-labelledby="status-title">
            <div className="panel-h"><div><h2 id="status-title">Student status</h2><p>Select a status to filter the directory</p></div></div>
            <div className="ringwrap">
              <div className="ring-chart" role="img"
                aria-label={breakdown.map(({ status, count }) => `${count} ${statusLabels[status].toLowerCase()}`).join(", ")}
                style={{ background: total ? `conic-gradient(${segments.join(",")})` : "var(--mist)" }}>
                <div><strong>{total}</strong>Students</div>
              </div>
            </div>
            <ul className="legend">
              {breakdown.map(({ status, count }) => (
                <li key={status}>
                  <Link href={`/admin/students?status=${status}`}>
                    <i style={{ "--c": `var(--${status})` } as CSSProperties}/>{statusLabels[status]}<b>{count}</b><Icon name="chevronRight" size={16}/>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
