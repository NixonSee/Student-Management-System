"use client";

import { useState } from "react";
import { normalizeSearch, pageRange, statusLabels } from "@/lib/results/dashboard";
import type { ModuleReview } from "@/lib/results/review";
import ui from "@/components/shared/portal-theme.module.css";
import styles from "./results.module.css";

type Props = Pick<ModuleReview, "students"> & { columns: { name: string; maxMark: string }[] };

export default function StudentBreakdown({ students, columns }: Props) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = normalizeSearch(search);
  const matches = students.filter(({ studentNumber, name }) => normalizeSearch(`${studentNumber} ${name}`).includes(query));
  const range = pageRange(matches.length, page, 25);
  return (
    <section className={`${ui.panel} ${styles.panel}`}>
      <header className={`${ui.panelHeading} ${styles.rosterHeader}`}>
        <h2 className={styles.title}>Student assessment breakdown</h2>
        <label>Find a student
          <input className={ui.field} type="search" placeholder="Name or student ID" value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1); }}/>
        </label>
      </header>
      {matches.length ? <div className={ui.tableWrap} tabIndex={0} role="region" aria-label="Student marks and final results">
        <table className={`${ui.table} ${styles.table} ${styles.students}`}>
          <thead><tr>
            <th scope="col">Student</th>
            {columns.map((column, index) => <th key={index} scope="col">{column.name}<small>Out of {column.maxMark}</small></th>)}
            <th scope="col">Final Result</th><th scope="col">Grade</th><th scope="col">Outcome</th>
          </tr></thead>
          <tbody>
            {matches.slice(range.offset, range.end).map((student) => (
              <tr key={student.studentNumber}>
                <td><strong>{student.name}</strong><small>{student.studentNumber}</small>
                  {student.academicStatus !== "ACTIVE" && <span className={styles.warning}>{student.academicStatus}</span>}</td>
                {student.scores.map((score, index) =>
                  <td key={index} className={score === "Unreleased" ? ui.muted :
                    score === "Invalid" || score === "Missing" ? styles.problem : undefined}>{score}</td>)}
                <td>{student.finalPercentage !== null ? student.finalPercentage + "%" : "Unavailable"}
                  {student.resultStatus && <small>{statusLabels[student.resultStatus]}</small>}</td>
                <td>{student.grade ?? "—"}{student.gradeDetails && <small>{student.gradeDetails}</small>}</td>
                <td>{student.outcome
                  ? <span className={`${ui.badge} ${student.outcome === "PASS" ? ui.released : styles.blocked}`}>{student.outcome}</span>
                  : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div> : <p className={styles.empty}>{students.length ? "No students match your search." : "No students enrolled."}</p>}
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
