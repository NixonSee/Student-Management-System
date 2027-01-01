"use client";

import { useState } from "react";
import { Avatar, Empty } from "@/components/ui";
import type { CohortDetail, SemesterCell } from "@/lib/results/cohort-dashboard";
import { normalizeSearch, pageRange } from "@/lib/results/dashboard";
import { RosterPager, RosterSearch } from "./StudentBreakdown";

const labels = {
  UNAVAILABLE: ["Unavailable", "var(--muted)"], WITHHELD: ["Withheld", "var(--warn)"],
  NOT_ENROLLED: ["Not enrolled", "var(--faint)"], MULTIPLE: ["Multiple groups", "var(--bad)"],
} as const;

// The cohort's own results for the module across all of its teaching groups.
function ColumnStatistics({ column }: { column: CohortDetail["columns"][number] }) {
  const { statistics } = column;
  if (statistics.state === "WITHHELD") return <small style={{ color: "var(--warn)" }}>Withheld until registration is corrected</small>;
  if (statistics.state !== "PREVIEW" && statistics.state !== "PUBLISHED") return null;
  const { average, passRate } = statistics.statistics;
  return <small>Avg {average}% · Pass {passRate}% · {statistics.state === "PREVIEW" ? "Preview" : "Published"}</small>;
}

function Cell({ cell }: { cell: SemesterCell }) {
  if (cell.state === "PREVIEW" || cell.state === "PUBLISHED") {
    return <td><b>{cell.percentage}%</b><small>{cell.grade} · {cell.state === "PREVIEW" ? "Preview" : "Published"}</small></td>;
  }
  const [text, color] = labels[cell.state];
  return <td style={{ color, fontWeight: 600 }}>{text}</td>;
}

// Every module result this programme and intake would receive for the semester.
export default function CohortStudents({ columns, rows }: Pick<CohortDetail, "columns" | "rows">) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = normalizeSearch(search);
  const matches = rows.filter(({ studentNumber, name }) => normalizeSearch(`${studentNumber} ${name}`).includes(query));
  const range = pageRange(matches.length, page, 25);
  return (
    <section className="panel clip" aria-labelledby="cohort-students-title">
      <div className="panel-h">
        <div><h2 id="cohort-students-title">Semester results by student</h2><p>Every module result for this programme and intake</p></div>
        <RosterSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }}/>
      </div>
      {matches.length ? <div className="tbl-wrap scroll" tabIndex={0} role="region" aria-label="Semester results by student">
        <table className="tbl matrix">
          <thead><tr>
            <th scope="col">Student</th>
            {columns.map((column) => <th key={column.code} scope="col">{column.code}<small>{column.name}</small>
              <ColumnStatistics column={column}/></th>)}
          </tr></thead>
          <tbody>
            {matches.slice(range.offset, range.end).map((student) => (
              <tr key={student.studentNumber + student.name}>
                <td>
                  <div className="who">
                    <Avatar name={student.name} id={student.studentNumber} size="sm"/>
                    <div><b>{student.name}</b><small>{student.studentNumber}</small></div>
                  </div>
                </td>
                {student.cells.map((cell, index) => <Cell key={columns[index].code} cell={cell}/>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div> : <div className="tbl-wrap"><Empty title={rows.length ? "No student matches" : "No students enrolled"}>
        {rows.length ? "No students match your search." : "No students are enrolled in this programme and intake for this semester."}</Empty></div>}
      <RosterPager range={range} onPage={setPage}/>
    </section>
  );
}
