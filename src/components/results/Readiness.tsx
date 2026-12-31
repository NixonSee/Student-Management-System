import PortalIcon from "@/components/shared/PortalIcon";
import ui from "@/components/shared/portal-theme.module.css";
import type { OfferingDetail } from "@/lib/results/server/service";
import type { ModuleReview } from "@/lib/results/review";
import ResultActions from "./ResultActions";
import styles from "./results.module.css";

const assessmentStates = {
  DRAFT: ["Draft", ui.draft], SUBMITTED: ["Submitted", ui.submitted], RELEASED: ["Released", ui.released],
};

const workflow = {
  BLOCKED: "Calculation is unavailable. Review the blocking issues in the checklist.",
  READY: "All calculation requirements are satisfied. This module is ready for draft calculation.",
  DRAFT: "Draft results are available for administrator review and remain hidden from students.",
  PUBLISHED: "Final results have been published and are read-only.",
};

const publicationDate = new Intl.DateTimeFormat("en-MY", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur",
});

export default function Readiness({ detail, review }: { detail: OfferingDetail; review: ModuleReview }) {
  const { summary, version, publication, publicationIssue } = detail;
  const { columns, checklist, remaining } = review;
  const percent = (value: string | null) => value === null ? "Unavailable" : value + "%";
  return (
    <div className={styles.readiness}>
      <section className={`${ui.panel} ${styles.panel}`}>
        <div className={ui.panelHeading}>
          <h2 className={styles.title}>Assessment readiness</h2>
          <dl className={styles.weights}>
            <div><dt>Allocated</dt><dd>{percent(summary.totalWeight)}</dd></div>
            <div><dt>Released weight</dt><dd>{percent(summary.releasedWeight)}</dd></div>
            <div><dt>Unallocated</dt><dd>{percent(remaining)}</dd></div>
            <div><dt>Released</dt><dd>{summary.releasedCount} / {summary.assessmentCount}</dd></div>
          </dl>
        </div>
        {columns.length ? <div className={ui.tableWrap} role="region" aria-label="Assessment overview" tabIndex={0}>
          <table className={`${ui.table} ${styles.table} ${styles.assessments}`}>
            <thead><tr>{["Assessment", "Max mark", "Weight", "Status", "Valid marks"].map((title) =>
              <th scope="col" key={title}>{title}</th>)}</tr></thead>
            <tbody>{columns.map((item, index) => {
              const [label, tone] = assessmentStates[item.status];
              return (
                <tr key={index}>
                  <td><strong>{item.name}</strong></td><td>{item.maxMark}</td><td>{item.weight}%</td>
                  <td><span className={`${ui.badge} ${tone}`}>{label}</span></td>
                  <td>{item.status === "RELEASED" && summary.enrolmentCount
                    ? `${item.complete} / ${summary.enrolmentCount}` : "Pending"}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div> : <p className={styles.empty}>No assessments have been defined.</p>}
        <div className={styles.workflow} data-status={summary.status}>
          <PortalIcon name={summary.locked ? "lock" : summary.status === "READY" ? "check" : "clock"} size={18}/>
          <div><p>{summary.status === "BLOCKED" && summary.draftOperation === "recalculate"
            ? "The released marks and roster are complete. Recalculate to correct the existing drafts."
            : workflow[summary.status]}</p>
            {summary.locked && summary.status !== "PUBLISHED" &&
              <strong>Published results are locked. No results can be changed.</strong>}
            {summary.status === "DRAFT" && publicationIssue && <p className={styles.problem}>{publicationIssue}</p>}
            {publication && <dl className={styles.publicationFacts}>
              <div><dt>Published results</dt><dd>{publication.count}</dd></div>
              <div><dt>Published by</dt><dd>{publication.publisher ?? "Unavailable"}</dd></div>
              <div><dt>Published on</dt><dd>{publication.publishedAt
                ? <time dateTime={publication.publishedAt}>{publicationDate.format(new Date(publication.publishedAt))} MYT</time>
                : "Unavailable"}</dd></div>
            </dl>}
            <ResultActions key={summary.id} id={summary.id} name={summary.name} code={summary.code}
              semester={summary.semester} groupNumber={summary.groupNumber} enrolmentCount={summary.enrolmentCount}
              draftOperation={summary.draftOperation} version={version} statistics={publicationIssue ? null : review.statistics}/>
          </div>
        </div>
      </section>
      <section className={`${ui.panel} ${styles.checks}`}>
        <h2 className={styles.title}>Validation checklist</h2>
        <ul>
          {checklist.map(({ label, state, messages }) => (
            <li key={label}>
              <div><span>{label}</span><strong data-state={state}>{state}</strong></div>
              {state === "Not applicable" && <p className={styles.note}>No draft results have been generated yet.</p>}
              {messages.map((message) => <p className={styles.problem} key={message}>{message}</p>)}
            </li>
          ))}
          {summary.warnings.map((warning) => <li key={warning.code} className={styles.warning}>Warning · {warning.message}</li>)}
        </ul>
        {checklist.some((item) => item.state === "Pending") &&
          <p className={styles.note}>Pending checks need further data or released marks.</p>}
      </section>
    </div>
  );
}
