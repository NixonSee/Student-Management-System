import PortalMetric from "@/components/shared/PortalMetric";
import ui from "@/components/shared/portal-theme.module.css";
import type { ModuleReview } from "@/lib/results/review";
import styles from "./results.module.css";

export default function Performance({ display }: Pick<ModuleReview, "display">) {
  const { statistics, source, reasons, publication } = display;
  if (!statistics) return (
    <div className={`${ui.panel} ${styles.unavailable}`}>
      <p>{source === "PREVIEW"
        ? "A result preview is available once every released mark is complete and valid."
        : "Result statistics are available once the module has a complete, valid set of published results."}</p>
      {reasons.map((reason) => <p className={styles.problem} key={reason}>{reason}</p>)}
    </div>
  );
  const { average, passes, failures, passRate, distribution } = statistics;
  const peak = Math.max(...distribution.map((item) => item.count), 1);
  return (
    <>
    {source === "PREVIEW" && <div className={`${ui.panel} ${styles.unavailable}`}>
      <p>Result preview, calculated from the current released marks. Students cannot see it until the results are published.</p>
      {publication && <p className={publication.ready ? styles.note : styles.problem}>{publication.message}</p>}
    </div>}
    <section className={styles.performance} aria-label="Academic performance">
      <div className={styles.metrics}>
        <PortalMetric compact label="Average final mark" value={average + "%"} icon="chart" tone="blue"/>
        <PortalMetric compact label="Pass rate" value={passRate + "%"} icon="students" tone="teal"/>
        <PortalMetric compact label="Passes" value={passes} icon="check" tone="teal"/>
        <PortalMetric compact label="Failures" value={failures} icon="assessments" tone="amber"/>
      </div>
      <div className={`${ui.panel} ${styles.chart}`}>
        <h2 className={styles.title}>Grade distribution</h2>
        <ol aria-label="Students per grade">
          {distribution.map(({ grade, count }) => (
            <li key={grade}>
              <strong>{grade}</strong>
              <span aria-hidden="true" className={styles.track}><span style={{ height: `${100 * count / peak}%` }}/></span>
              <span>{count}<span className="sr-only"> students</span></span>
            </li>
          ))}
        </ol>
      </div>
    </section>
    </>
  );
}
