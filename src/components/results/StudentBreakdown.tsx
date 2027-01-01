"use client";

import { useState } from "react";
import { Avatar, Empty, Icon } from "@/components/ui";
import { normalizeSearch, pageRange } from "@/lib/results/dashboard";
import type { ModuleReview } from "@/lib/results/review";

type Props = Pick<ModuleReview, "students"> & { columns: { name: string; maxMark: string }[] };

export function RosterPager({ range, onPage, noun = "students" }: {
  range: ReturnType<typeof pageRange>; onPage: (page: number) => void; noun?: string;
}) {
  return (
    <div className="pager">
      <p role="status">{range.total ? `Showing ${range.offset + 1}–${range.end} of ${range.total}` : "0 matching"} {noun}</p>
      {range.pages > 1 && <div className="pg">
        <button type="button" disabled={range.page === 1} onClick={() => onPage(range.page - 1)} aria-label="Previous page"><Icon name="chevronLeft" size={16}/></button>
        <span className="pg-text">Page {range.page} of {range.pages}</span>
        <button type="button" disabled={range.page === range.pages} onClick={() => onPage(range.page + 1)} aria-label="Next page"><Icon name="chevronRight" size={16}/></button>
      </div>}
    </div>
  );
}

export function RosterSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="searchbox" style={{ maxWidth: 280 }}>
      <span className="sr-only">Find a student</span>
      <Icon name="search"/>
      <input className="input" type="search" placeholder="Name or student ID" value={value} onChange={(event) => onChange(event.target.value)}/>
    </label>
  );
}

export default function StudentBreakdown({ students, columns }: Props) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = normalizeSearch(search);
  const matches = students.filter(({ studentNumber, name }) => normalizeSearch(`${studentNumber} ${name}`).includes(query));
  const range = pageRange(matches.length, page, 25);
  return (
    <section className="panel clip" aria-labelledby="breakdown-title">
      <div className="panel-h">
        <div><h2 id="breakdown-title">Student assessment breakdown</h2><p>Released marks and final results for each student</p></div>
        <RosterSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }}/>
      </div>
      {matches.length ? <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Student marks and final results">
        <table className="tbl matrix">
          <thead><tr>
            <th scope="col">Student</th>
            {columns.map((column, index) => <th key={index} scope="col" className="r">{column.name}<small>Out of {column.maxMark}</small></th>)}
            <th scope="col" className="r">Final Result</th><th scope="col" className="c">Grade</th><th scope="col">Outcome</th>
          </tr></thead>
          <tbody>
            {matches.slice(range.offset, range.end).map((student) => (
              <tr key={student.studentNumber}>
                <td>
                  <div className="who">
                    <Avatar name={student.name} id={student.studentNumber} size="sm"/>
                    <div>
                      <b>{student.name}</b><small>{student.studentNumber}</small>
                      {student.academicStatus !== "ACTIVE" && <span className="badge b-warn" style={{ marginTop: 4 }}>{student.academicStatus}</span>}
                    </div>
                  </div>
                </td>
                {student.scores.map((score, index) =>
                  <td key={index} className="r" style={score === "Unreleased" ? { color: "var(--muted)" } :
                    score === "Invalid" || score === "Missing" ? { color: "var(--bad)", fontWeight: 700 } : undefined}>{score}</td>)}
                <td className="r strong">{student.finalPercentage !== null ? student.finalPercentage + "%" : <span className="muted">Unavailable</span>}
                  {student.resultLabel && <small>{student.resultLabel}</small>}</td>
                <td className="c">{student.grade
                  ? <span className={student.outcome === "FAIL" ? "grade sm fail" : "grade sm"}>{student.grade}</span> : "—"}
                  {student.gradeDetails && <small>{student.gradeDetails}</small>}</td>
                <td>{student.outcome
                  ? <span className={`badge ${student.outcome === "PASS" ? "b-ok" : "b-bad"}`}>{student.outcome}</span>
                  : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div> : <div className="tbl-wrap"><Empty title={students.length ? "No student matches" : "No students enrolled"}>
        {students.length ? "No students match your search." : "No students are enrolled in this module group."}</Empty></div>}
      <RosterPager range={range} onPage={setPage}/>
    </section>
  );
}
