"use client";

import { useState } from "react";
import ui from "@/components/shared/portal-theme.module.css";
import type { CohortDetail, SemesterCell } from "@/lib/results/cohort-dashboard";
import { normalizeSearch, pageRange } from "@/lib/results/dashboard";
import styles from "./results.module.css";

const labels = {
  UNAVAILABLE: ["Unavailable", ui.muted], WITHHELD: ["Withheld", styles.warning],
  NOT_ENROLLED: ["Not enrolled", ui.muted], MULTIPLE: ["Multiple groups", styles.problem],
} as const;

// The cohort's own results for the module across all of its teaching groups.
function ColumnStatistics({ column }: { column: CohortDetail["columns"][number] }) {
  const { statistics } = column;
  if (statistics.state === "WITHHELD") return <small className={styles.warning}>Withheld until registration is corrected</small>;
  if (statistics.state !== "PREVIEW" && statistics.state !== "PUBLISHED") return null;
  const { average, passRate } = statistics.statistics;
  return <small>Avg {average}% · Pass {passRate}% · {statistics.state === "PREVIEW" ? "Preview" : "Published"}</small>;
}

function Cell({ cell }: { cell: SemesterCell }) {
  if (cell.state === "PREVIEW" || cell.state === "PUBLISHED") {
    return <td>{cell.percentage}%<small>{cell.grade} · {cell.state === "PREVIEW" ? "Preview" : "Published"}</small></td>;
  }
  const [text, tone] = labels[cell.state];
  return <td className={tone}>{text}</td>;
}

// Every module result this programme and intake would receive for the semester.
export default function CohortStudents({ columns, rows }: Pick<CohortDetail, "columns" | "rows">) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = normalizeSearch(search);
  const matches = rows.filter(({ studentNumber, name }) => normalizeSearch(`${studentNumber} ${name}`).includes(query));
  const range = pageRange(matches.length, page, 25);
  return (
    <section className={`${ui.panel} ${styles.panel}`}>
      <header className={`${ui.panelHeading} ${styles.rosterHeader}`}>
        <h2 className={styles.title}>Semester results by student</h2>
        <label>Find a student
          <input className={ui.field} type="search" placeholder="Name or student ID" value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1); }}/>
        </label>
      </header>
      {matches.length ? <div className={ui.tableWrap} tabIndex={0} role="region" aria-label="Semester results by student">
        <table className={`${ui.table} ${styles.table} ${styles.students}`}>
          <thead><tr>
            <th scope="col">Student</th>
            {columns.map((column) => <th key={column.code} scope="col">{column.code}<small>{column.name}</small>
              <ColumnStatistics column={column}/></th>)}
          </tr></thead>
          <tbody>
            {matches.slice(range.offset, range.end).map((student) => (
              <tr key={student.studentNumber + student.name}>
                <td><strong>{student.name}</strong><small>{student.studentNumber}</small></td>
                {student.cells.map((cell, index) => <Cell key={columns[index].code} cell={cell}/>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div> : <p className={styles.empty}>{rows.length ? "No students match your search." : "No students enrolled."}</p>}
      <footer className={styles.footer}>
        <p role="status">{matches.length ? `Showing ${range.offset + 1}–${range.end} of ${range.total}` : "0 matching"} students</p>
        {range.pages > 1 && <div className={styles.pages}>
          <button type="button" disabled={range.page === 1} onClick={() => setPage(range.page - 1)}>Previous</button>
          <span>Page {range.page} of {range.pages}</span>
          <button type="button" disabled={range.page === range.pages} onClick={() => setPage(range.page + 1)}>Next</button>
        </div>}
      </footer>
    </section>
  );
}
