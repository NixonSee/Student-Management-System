import { Empty, Icon, type IconName } from "@/components/ui";
import type { OfferingDetail } from "@/lib/results/server/service";
import type { ModuleReview } from "@/lib/results/review";

const assessmentStates = {
  DRAFT: ["Draft", "b-warn"], SUBMITTED: ["Submitted", "b-info"], RELEASED: ["Released", "b-ok"],
} as const;

// Module reviews are read-only. Results are published for a whole semester from the Semester Review.
const workflow = {
  BLOCKED: "Publication is unavailable. Review the blocking issues in the checklist.",
  READY: "This module group meets every requirement. It is published with its semester results from the Semester Review.",
  DRAFT: "This module group meets every requirement. It is published with its semester results from the Semester Review.",
  PUBLISHED: "Final results have been published and are read-only.",
};

const workflowTones = { BLOCKED: "bad", READY: "info", DRAFT: "info", PUBLISHED: "ok" } as const;

const checkStates: Record<string, [IconName, string]> = {
  Passed: ["checkCircle", "ok"], Blocked: ["xCircle", "bad"], Pending: ["clock", "wait"], "Not applicable": ["minusCircle", "na"],
};

const publicationDate = new Intl.DateTimeFormat("en-MY", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur",
});

export default function Readiness({ detail, review }: { detail: OfferingDetail; review: ModuleReview }) {
  const { summary, publication } = detail;
  const { columns, checklist, remaining } = review;
  const percent = (value: string | null) => value === null ? "Unavailable" : value + "%";
  const passed = checklist.filter((item) => item.state === "Passed").length;
  return (
    <div className="layout cols-main mb">
      <section className="panel clip" aria-labelledby="readiness-title">
        <div className="panel-h"><div><h2 id="readiness-title">Assessment readiness</h2><p>Weights and released marks for this module group</p></div></div>
        <div className="panel-b">
          <dl className="facts">
            <div><dt>Allocated</dt><dd>{percent(summary.totalWeight)}</dd></div>
            <div><dt>Released weight</dt><dd>{percent(summary.releasedWeight)}</dd></div>
            <div><dt>Unallocated</dt><dd>{percent(remaining)}</dd></div>
            <div><dt>Released</dt><dd>{summary.releasedCount} / {summary.assessmentCount}</dd></div>
          </dl>
        </div>
        {columns.length ? <div className="tbl-wrap" role="region" aria-label="Assessment overview" tabIndex={0}>
          <table className="tbl">
            <thead><tr>
              <th scope="col">Assessment</th><th scope="col" className="r">Max mark</th><th scope="col" className="r">Weight</th>
              <th scope="col">Status</th><th scope="col">Valid marks</th>
            </tr></thead>
            <tbody>{columns.map((item, index) => {
              const [label, tone] = assessmentStates[item.status];
              return (
                <tr key={index}>
                  <td className="strong wrap">{item.name}</td><td className="r">{item.maxMark}</td><td className="r strong">{item.weight}%</td>
                  <td><span className={`badge ${tone}`}>{label}</span></td>
                  <td>{item.status === "RELEASED" && summary.enrolmentCount
                    ? `${item.complete} / ${summary.enrolmentCount}` : <span className="muted">Pending</span>}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div> : <div className="tbl-wrap"><Empty title="No assessments" icon="file">No assessments have been defined.</Empty></div>}
        <div className="panel-b" style={{ paddingTop: 18 }}>
          <div className={`note ${workflowTones[summary.status]}`}>
            <Icon name={summary.locked ? "lock" : summary.status === "READY" ? "checkCircle" : "clock"}/>
            <div>
              <p>{workflow[summary.status]}</p>
              {summary.locked && summary.status !== "PUBLISHED" &&
                <strong>Published results are locked. No results can be changed.</strong>}
              {!summary.locked && summary.draftCount > 0 && <p style={{ fontWeight: 500 }}>
                Stored draft results will be replaced by the current calculation when the semester results are published.</p>}
            </div>
          </div>
          {publication && <dl className="facts text" style={{ marginTop: 12 }}>
            <div><dt>Published results</dt><dd>{publication.count}</dd></div>
            <div><dt>Published by</dt><dd>{publication.publisher ?? "Unavailable"}</dd></div>
            <div><dt>Published on</dt><dd>{publication.publishedAt
              ? <time dateTime={publication.publishedAt}>{publicationDate.format(new Date(publication.publishedAt))} MYT</time>
              : "Unavailable"}</dd></div>
          </dl>}
        </div>
      </section>
      <section className="panel" aria-labelledby="checklist-title">
        <div className="panel-h"><div><h2 id="checklist-title">Validation checklist</h2><p>{passed} of {checklist.length} checks passed</p></div></div>
        <ul className="checklist">
          {checklist.map(({ label, state, messages }) => {
            const [icon, tone] = checkStates[state] ?? ["minusCircle", "na"];
            return (
              <li key={label}>
                <span className={tone}><Icon name={icon} size={20}/></span>
                <div>
                  {label}
                  {state === "Not applicable" && <small>No result records exist yet.</small>}
                  {messages.map((message) => <small key={message} style={{ color: "var(--bad)" }}>{message}</small>)}
                </div>
                <span className="state">{state}</span>
              </li>
            );
          })}
          {summary.warnings.map((warning) => (
            <li key={warning.code}>
              <span className="wait"><Icon name="alert" size={20}/></span>
              <div>Warning<small>{warning.message}</small></div>
            </li>
          ))}
        </ul>
        {checklist.some((item) => item.state === "Pending") &&
          <div className="panel-b" style={{ paddingTop: 12 }}><p className="hint">Pending checks need further data or released marks.</p></div>}
      </section>
    </div>
  );
}
