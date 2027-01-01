import type { Metadata } from "next";
import PortalIcon from "@/components/shared/PortalIcon";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import { gradingScale } from "@/lib/results/grading";
import { OTHER_SEMESTERS, readStudentRecord, studentResults, type StudentModule } from "@/lib/results/server/student";
import ui from "../../admin/admin.module.css";
import shared from "../student.module.css";
import styles from "./results.module.css";

export const metadata: Metadata = { title: "Examination Results | ABC University" };
const publishedDate = new Intl.DateTimeFormat("en-MY", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur",
});

type Results = ReturnType<typeof studentResults>;

function Summary({ counts, distribution, label }: Pick<Results, "counts" | "distribution"> & { label: string }) {
  const peak = Math.max(...distribution.map(item => item.count));
  return (
    <section className={styles.summary} aria-label={`Results summary, ${label}`}>
      <dl>
        {Object.entries(counts).map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <figure>
        <figcaption>Grade distribution</figcaption>
        {peak ? (
          <ol className={styles.chart}>
            {distribution.map(({ grade, count }) => (
              <li key={grade} aria-label={`Grade ${grade}, ${count} ${count === 1 ? "module" : "modules"}`}>
                <span>{count}</span>
                <i aria-hidden="true" style={{ height: 38 * count / peak }} />
                <strong>{grade}</strong>
              </li>
            ))}
          </ol>
        ) : <p>No published grades yet.</p>}
      </figure>
    </section>
  );
}

function ModuleRow({ code, name, credits, result }: StudentModule) {
  const title = (
    <span className={styles.title}>
      <small>{code}{credits !== null && ` · ${credits} credit ${credits === 1 ? "hour" : "hours"}`}</small>
      <strong>{name}</strong>
    </span>
  );
  if (!result) return (
    <div className={styles.pending}>
      {title}
      <span><PortalIcon name="clock" size={16} />Pending publication</span>
    </div>
  );

  const { percentage, grade, gradePoint, classification, outcome, publishedAt, breakdown } = result;
  return (
    <details className={styles.module}>
      <summary>
        {title}
        <span className={styles.mark}><strong>{percentage}%</strong><small>Final mark</small></span>
        <span className={styles.grade}>
          <strong>Grade {grade} · {gradePoint.toFixed(2)}</strong><small>{classification}</small>
        </span>
        <span className={outcome === "PASS" ? styles.pass : styles.fail}>{outcome}</span>
        <PortalIcon name="chevron" size={18} />
      </summary>
      <div className={styles.breakdown}>
        <p>Published <time dateTime={publishedAt.toISOString()}>{publishedDate.format(publishedAt)} MYT</time></p>
        {breakdown ? (
          <div className={styles.scroll} tabIndex={0} role="region" aria-label={name + " assessment breakdown"}>
            <table>
              <thead><tr><th>Assessment</th><th>Mark</th><th>Weight</th><th>Contribution (pp)</th></tr></thead>
              <tbody>{breakdown.map((item, index) => (
                <tr key={index}>
                  <th scope="row">{item.name}</th><td>{item.score} / {item.maximum}</td>
                  <td>{item.weight}%</td><td>{item.contribution}</td>
                </tr>
              ))}</tbody>
            </table>
            <p>Contributions are percentage points (pp) toward the final mark.</p>
          </div>
        ) : <p>Assessment breakdown unavailable. Your published final mark is shown above.</p>}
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

function GradeReference() {
  return (
    <details className={`${ui.panel} ${styles.reference}`}>
      <summary>Marks and Grades <PortalIcon name="chevron" size={18} /></summary>
      <div className={styles.scroll} tabIndex={0} role="region" aria-label="Grading scale">
        <table>
          <thead><tr><th>Mark (%)</th><th>Grade</th><th>Grade point</th><th>Classification</th></tr></thead>
          <tbody>{gradingScale.map(({ minimum, grade, gradePoint, classification }, i) => (
            <tr key={grade}>
              <th scope="row">{minimum} ≤ mark {i ? `< ${gradingScale[i - 1].minimum}` : "≤ 100"}</th>
              <td>{grade}</td><td>{gradePoint.toFixed(2)}</td><td>{classification}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </details>
  );
}

export default async function StudentResults({ searchParams }: {
  searchParams: Promise<{ year?: string | string[] }>;
}) {
  const user = await requireRole("STUDENT");
  const record = await readStudentRecord(getPrisma(), user, "page");
  if (!record) return (
    <main className={shared.profile}>
      <h1 className={ui.heading}>Examination Results</h1>
      <p>An active or graduated student profile is required. Please contact your university administrator.</p>
    </main>
  );
  const results = studentResults(record, (await searchParams).year);
  const { options, hasOther, selected, year, groups, transcript } = results;
  const label = year !== null ? `academic year ${year}` : "other semesters";
  return (
    <main className={`${shared.profile} ${styles.results}`}>
      <div className={styles.header}>
        <div>
          <h1 className={ui.heading}>Examination Results</h1>
          <small>{record.student.programme} · Intake {record.student.intake}</small>
        </div>
        {(options.length > 0 || hasOther) && (
          <form method="get" className={styles.filter}>
            <label htmlFor="year">Academic year</label>
            <select id="year" name="year" defaultValue={selected} key={selected}>
              {options.map(option => <option key={option} value={option}>{option}</option>)}
              {hasOther && <option value={OTHER_SEMESTERS}>Other semesters</option>}
            </select>
            <button className={ui.secondaryButton}>Apply</button>
          </form>
        )}
      </div>
      {groups.length ? (
        <>
          <Summary {...results} label={label} />
          {groups.map(({ semester, title, modules }) => (
            <section key={semester} className={styles.group}>
              <h2>{title}{title !== semester && <small>{semester}</small>}</h2>
              <div className={ui.panel}>
                {modules.map((item, i) => <ModuleRow key={i} {...item} />)}
              </div>
            </section>
          ))}
        </>
      ) : <p>You have no enrolled modules yet. Your results will appear here after registration.</p>}
      <div className={styles.transcript}>
        <p id="eligibility">{transcriptNote(results)}</p>
        {transcript.canDownload && year !== null ? (
          <a href={`/student/results/transcript?year=${year}`} aria-describedby="eligibility" className={ui.primaryButton}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
            </svg>
            Download {year} Interim Transcript
          </a>
        ) : <button className={ui.primaryButton} aria-describedby="eligibility" disabled>Download Interim Transcript</button>}
      </div>
      <GradeReference />
    </main>
  );
}
