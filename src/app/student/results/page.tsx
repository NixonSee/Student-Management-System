import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import { gradingScale } from "@/lib/results/grading";
import { OTHER_SEMESTERS, readStudentRecord, studentResults, type StudentModule } from "@/lib/results/server/student";
import { Empty, Icon, Progress, Tile } from "@/components/ui";

export const metadata: Metadata = { title: "Examination Results | ABC University" };
const publishedDate = new Intl.DateTimeFormat("en-MY", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur",
});

type Results = ReturnType<typeof studentResults>;
const failing = new Set<string>(gradingScale.filter((band) => band.outcome === "FAIL").map((band) => band.grade));

// CGPA as at the latest fully published semester up to the selected academic year.
function cgpaNote(standing: Results["standing"]) {
  if (!standing) return "After a semester is fully published";
  if (standing.cgpa === null) return "Unavailable: credit hours incomplete";
  return `As at ${standing.semester} · ${standing.cumulativeCredits} credits`;
}

function Summary({ counts, label, standing }: Pick<Results, "counts" | "standing"> & { label: string }) {
  return (
    <section className="tiles" style={{ "--n": 6 } as CSSProperties} aria-label={`Results summary, ${label}`}>
      <Tile tone="feature" label="CGPA" icon="grad" value={standing?.cgpa ?? "—"} sub={cgpaNote(standing)}/>
      <Tile tone="butter" label="Enrolled modules" icon="book" value={counts.enrolled} sub={label}/>
      <Tile tone="sky" label="Published" icon="results" value={counts.published} sub={`of ${counts.enrolled} modules`}/>
      <Tile tone="sage" label="Passed" icon="checkCircle" value={counts.passed} sub="Published passes"/>
      <Tile tone="peach" label="Failed" icon="alert" value={counts.failed} sub="Published failures"/>
      <Tile tone="mist" label="Pending" icon="clock" value={counts.pending} sub="Not published yet"/>
    </section>
  );
}

function Distribution({ distribution }: Pick<Results, "distribution">) {
  const peak = Math.max(...distribution.map(item => item.count));
  const columns = { "--n": distribution.length } as CSSProperties;
  return (
    <section className="panel" aria-labelledby="distribution-title">
      <div className="panel-h"><div><h2 id="distribution-title">Grade distribution</h2><p>Published grades in this view</p></div></div>
      {peak ? (
        <>
          <ol className="bars" style={columns}>
            {distribution.map(({ grade, count }, index) => (
              <li key={grade} className="b" aria-label={`Grade ${grade}, ${count} ${count === 1 ? "module" : "modules"}`}
                style={{ "--v": count / peak * 80, "--i": index } as CSSProperties}>
                {count > 0 && <em aria-hidden="true">{count}</em>}
                <span aria-hidden="true" style={{ "--c": failing.has(grade) ? "#D98B7A" : "var(--ivy)" } as CSSProperties}/>
              </li>
            ))}
          </ol>
          <div className="bars-x" style={columns} aria-hidden="true">{distribution.map(({ grade }) => <span key={grade}>{grade}</span>)}</div>
        </>
      ) : <div className="panel-b"><p className="hint">No published grades yet.</p></div>}
    </section>
  );
}

// Only fully published semesters have a standing; pending semesters never show a GPA.
function SemesterStanding({ semester, credits, gpa, cumulativeCredits, cgpa }: NonNullable<Results["standing"]>) {
  const facts = [["Semester GPA", gpa], ["Semester credits", credits], ["CGPA", cgpa], ["Cumulative credits", cumulativeCredits]] as const;
  return (
    <div className="panel-b">
      <dl className="facts" aria-label={`${semester} grade point averages`}>
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}
      </dl>
      {(gpa === null || cgpa === null) && <p className="hint" style={{ marginTop: 8 }}>— Not available: valid module credit hours are required.</p>}
    </div>
  );
}

function ModuleRow({ code, name, credits, result }: StudentModule) {
  const title = (
    <div>
      <b>{name}</b>
      <small>{code}{credits !== null && ` · ${credits} credit ${credits === 1 ? "hour" : "hours"}`}</small>
    </div>
  );
  if (!result) return (
    <div className="mod">
      <div className="mod-row">
        {title}
        <span className="pending"><Icon name="clock" size={17}/>Pending publication</span>
      </div>
    </div>
  );

  const { percentage, grade, gradePoint, classification, outcome, publishedAt, breakdown } = result;
  const pass = outcome === "PASS";
  return (
    <details className="mod">
      <summary className="mod-row">
        {title}
        <span className="hide-sm"><Progress value={Number(percentage)} label={`Final mark ${percentage}%`} tone={pass ? "ok" : "bad"}/></span>
        <span className="pct hide-sm">{percentage}%<small>Final mark</small></span>
        <span className="g">
          <span className={pass ? "grade" : "grade fail"}><span className="sr-only">Grade </span>{grade}</span>
          <span className={pass ? "badge b-ok" : "badge b-bad"}>{outcome}</span>
        </span>
        <Icon name="chevronDown" size={20} className="rot"/>
      </summary>
      <div className="bd">
        <dl className="facts text" style={{ marginBottom: 14 }}>
          <div><dt>Final mark</dt><dd>{percentage}%</dd></div>
          <div><dt>Grade</dt><dd>Grade {grade} · {gradePoint.toFixed(2)}</dd></div>
          <div><dt>Classification</dt><dd>{classification}</dd></div>
          <div><dt>Published</dt><dd><time dateTime={publishedAt.toISOString()}>{publishedDate.format(publishedAt)} MYT</time></dd></div>
        </dl>
        {breakdown ? (
          <>
            <div className="bd-scroll" tabIndex={0} role="region" aria-label={name + " assessment breakdown"}>
              <table>
                <thead><tr><th scope="col">Assessment</th><th scope="col" className="r">Mark</th><th scope="col" className="r">Weight</th><th scope="col" className="r">Contribution (pp)</th></tr></thead>
                <tbody>{breakdown.map((item, index) => (
                  <tr key={index}>
                    <th scope="row" style={{ fontWeight: 600, color: "var(--ink)", fontSize: 14 }}>{item.name}</th><td className="r">{item.score} / {item.maximum}</td>
                    <td className="r">{item.weight}%</td><td className="r">{item.contribution}</td>
                  </tr>
                ))}</tbody>
                <tfoot><tr><td>Final mark</td><td/><td/><td className="r">{percentage}%</td></tr></tfoot>
              </table>
            </div>
            <p className="hint">Contributions are percentage points (pp) toward the final mark.</p>
          </>
        ) : <p className="note"><Icon name="info"/><span>Assessment breakdown unavailable. Your published final mark is shown above.</span></p>}
      </div>
    </details>
  );
}

// Each academic year has its own Interim Transcript of that year's fully published semesters.
function transcriptNote({ transcript, options, hasOther }: Results) {
  const { year, included, excluded } = transcript;
  if (year === null) return options.length || hasOther
    ? "Interim Transcripts are issued by academic year. Semesters without an academic year are not included."
    : "Your Interim Transcript will be available once at least one enrolled semester is fully published.";
  if (!included.length) return `Your ${year} Interim Transcript will be available once a semester in that academic year is fully published.`;
  const pending = excluded.length
    ? ` ${excluded.join(" and ")} ${excluded.length === 1 ? "is" : "are"} not yet fully published and will be added when complete.` : "";
  return `Your ${year} Interim Transcript includes ${included.join(" and ")}.${pending}`;
}

function Transcript(results: Results) {
  const { transcript, year } = results;
  return (
    <section className="panel" aria-labelledby="transcript-title">
      <div className="panel-h"><div><h2 id="transcript-title">Interim Transcript</h2><p>Fully published semesters in one academic year</p></div></div>
      {year !== null && (transcript.included.length + transcript.excluded.length > 0) && (
        <ul className="list">
          {transcript.included.map((semester) => (
            <li key={semester} className="li"><span className="sq" style={{ "--c": "var(--sage)" } as CSSProperties}><Icon name="checkCircle" size={19}/></span>
              <div className="grow"><b>{semester}</b><small>Fully published, included</small></div></li>
          ))}
          {transcript.excluded.map((semester) => (
            <li key={semester} className="li"><span className="sq" style={{ "--c": "var(--mist)" } as CSSProperties}><Icon name="clock" size={19}/></span>
              <div className="grow"><b>{semester}</b><small>Added once fully published</small></div></li>
          ))}
        </ul>
      )}
      <div className="panel-b stack-sm" style={{ paddingTop: 16 }}>
        <p className="hint" id="eligibility">{transcriptNote(results)}</p>
        {transcript.canDownload && year !== null ? (
          <a href={`/student/results/transcript?year=${year}`} aria-describedby="eligibility" className="btn btn-primary btn-block">
            <Icon name="download"/>Download {year} Interim Transcript
          </a>
        ) : <button type="button" className="btn btn-primary btn-block" aria-describedby="eligibility" disabled><Icon name="download"/>Download Interim Transcript</button>}
      </div>
    </section>
  );
}

function GradeReference() {
  return (
    <section className="panel">
      <details>
        <summary className="panel-h">
          <div><h2>Marks and Grades</h2><p>How marks become grades</p></div>
          <Icon name="chevronDown" size={20} className="rot"/>
        </summary>
        <div className="bd" style={{ paddingTop: 0 }}>
          <div className="bd-scroll" tabIndex={0} role="region" aria-label="Grading scale">
            <table>
              <thead><tr><th scope="col">Mark (%)</th><th scope="col">Grade</th><th scope="col" className="r">Grade point</th><th scope="col">Classification</th></tr></thead>
              <tbody>{gradingScale.map(({ minimum, grade, gradePoint, classification }, i) => (
                <tr key={grade}>
                  <th scope="row" style={{ fontWeight: 600, color: "var(--ink)", fontSize: 14, whiteSpace: "nowrap" }}>{minimum} ≤ mark {i ? `< ${gradingScale[i - 1].minimum}` : "≤ 100"}</th>
                  <td><b>{grade}</b></td><td className="r">{gradePoint.toFixed(2)}</td><td>{classification}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      </details>
    </section>
  );
}

export default async function StudentResults({ searchParams }: {
  searchParams: Promise<{ year?: string | string[] }>;
}) {
  const user = await requireRole("STUDENT");
  const record = await readStudentRecord(getPrisma(), user, "page");
  if (!record) return (
    <>
      <header className="ph"><div><h1>Examination Results</h1></div></header>
      <section className="panel"><Empty title="Results unavailable" icon="info">An active or graduated student profile is required. Please contact your university administrator.</Empty></section>
    </>
  );
  const results = studentResults(record, (await searchParams).year);
  const { options, hasOther, selected, year, groups } = results;
  const label = year !== null ? `academic year ${year}` : "other semesters";
  return (
    <>
      <header className="ph">
        <div>
          <h1>Examination Results</h1>
          <p>{record.student.programme} · Intake {record.student.intake}</p>
        </div>
        {(options.length > 0 || hasOther) && (
          <nav className="seg" aria-label="Academic year">
            {options.map(option => (
              <Link key={option} href={`/student/results?year=${encodeURIComponent(option)}`} aria-current={selected === option ? "page" : undefined}>{option}</Link>
            ))}
            {hasOther && <Link href={`/student/results?year=${OTHER_SEMESTERS}`} aria-current={selected === OTHER_SEMESTERS ? "page" : undefined}>Other semesters</Link>}
          </nav>
        )}
      </header>
      {groups.length > 0 && <Summary counts={results.counts} standing={results.standing}
        label={year !== null ? `Academic year ${year}` : "Other semesters"}/>}
      <div className="layout cols-main">
        <div className="stack">
          {groups.length ? groups.map(({ semester, title, modules, standing }) => {
            const published = modules.filter(item => item.result).length;
            return (
              <section key={semester} className="panel clip" aria-label={`${title}, ${label}`}>
                <div className="panel-h">
                  <div>
                    <h2>{title}{title !== semester && <span className="code" style={{ marginLeft: 10 }}>{semester}</span>}</h2>
                    <p>{published} of {modules.length} results published</p>
                  </div>
                  {published === modules.length ? <span className="badge b-ok">Complete</span> : <span className="badge b-neu">In progress</span>}
                </div>
                {standing && <SemesterStanding {...standing}/>}
                {modules.map((item, i) => <ModuleRow key={i} {...item}/>)}
              </section>
            );
          }) : (
            <section className="panel"><Empty title="No enrolled modules" icon="book">You have no enrolled modules yet. Your results will appear here after registration.</Empty></section>
          )}
          {groups.length > 0 && (
            <p className="note info"><Icon name="eyeOff"/><span>Pending modules show no marks or grades until the final results are published.</span></p>
          )}
        </div>
        <aside className="stack">
          <Transcript {...results}/>
          {groups.length > 0 && <Distribution distribution={results.distribution}/>}
          <GradeReference/>
        </aside>
      </div>
    </>
  );
}
