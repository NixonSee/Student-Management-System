import PortalMetric from "@/components/shared/PortalMetric";
import ui from "@/components/shared/portal-theme.module.css";
import type { ModuleReview } from "@/lib/results/review";
import styles from "./results.module.css";

export default function Performance({ statistics }: Pick<ModuleReview, "statistics">) {
  if (!statistics) return (
    <p className={`${ui.panel} ${styles.unavailable}`}>
      Result statistics are available once the module has a complete, valid set of draft or published results.
    </p>
  );
  const { average, passes, failures, passRate, distribution } = statistics;
  const peak = Math.max(...distribution.map((item) => item.count), 1);
  return (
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
  );
}
