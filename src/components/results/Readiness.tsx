import PortalIcon from "@/components/shared/PortalIcon";
import ui from "@/components/shared/portal-theme.module.css";
import type { OfferingSummary } from "@/lib/results/readiness";
import type { ModuleReview } from "@/lib/results/review";
import styles from "./results.module.css";

const assessmentStates = {
  DRAFT: ["Draft", ui.draft], SUBMITTED: ["Submitted", ui.submitted], RELEASED: ["Released", ui.released],
};

const workflow = {
  BLOCKED: "Resolve the blocking issues in the checklist before continuing.",
  READY: "All calculation requirements are satisfied. This module is ready for draft calculation.",
  DRAFT: "Draft results are available for administrator review before publication.",
  PUBLISHED: "Final results have been published and are read-only.",
};

export default function Readiness({ summary, review }: { summary: OfferingSummary; review: ModuleReview }) {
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
          <div><p>{workflow[summary.status]}</p>
            {summary.locked && summary.status !== "PUBLISHED" &&
              <strong>Published results are locked. No results can be changed.</strong>}
          </div>
        </div>
      </section>
      <section className={`${ui.panel} ${styles.checks}`}>
        <h2 className={styles.title}>Validation checklist</h2>
        <ul>
          {checklist.map(({ label, state, messages }) => (
            <li key={label}>
              <div><span>{label}</span><strong data-state={state}>{state}</strong></div>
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
