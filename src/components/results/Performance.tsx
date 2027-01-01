import type { CSSProperties } from "react";
import { Icon, Tile } from "@/components/ui";
import type { ModuleReview } from "@/lib/results/review";
import { gradingScale } from "@/lib/results/grading";

const failing = new Set<string>(gradingScale.filter((band) => band.outcome === "FAIL").map((band) => band.grade));

export default function Performance({ display }: Pick<ModuleReview, "display">) {
  const { statistics, source, reasons } = display;
  if (!statistics) return (
    <div className="note mb">
      <Icon name="chart"/>
      <div>
        <p>{source === "PREVIEW"
          ? "A result preview is available once every released mark is complete and valid."
          : "Result statistics are available once the module has a complete, valid set of published results."}</p>
        {reasons.map((reason) => <p style={{ color: "var(--bad)" }} key={reason}>{reason}</p>)}
      </div>
    </div>
  );
  const { average, passes, failures, passRate, distribution } = statistics;
  const peak = Math.max(...distribution.map((item) => item.count), 1);
  const columns = { "--n": distribution.length } as CSSProperties;
  return (
    <>
      {source === "PREVIEW" && <p className="note warn mb"><Icon name="eyeOff"/>
        <span>Result preview, calculated from the current released marks. Students cannot see it until the results are published.</span></p>}
      <section aria-label="Academic performance">
        <div className="tiles">
          <Tile tone="feature" label="Average final mark" value={<>{average}<small>%</small></>} icon="chart"/>
          <Tile tone="sage" label="Pass rate" value={<>{passRate}<small>%</small></>} icon="checkCircle"/>
          <Tile tone="sky" label="Passes" value={passes} icon="users"/>
          <Tile tone="peach" label="Failures" value={failures} icon="alert"/>
        </div>
        <div className="panel mb">
          <div className="panel-h"><div><h2>Grade distribution</h2><p>Students per grade</p></div></div>
          <ol className="bars" style={columns} aria-label="Students per grade">
            {distribution.map(({ grade, count }, index) => (
              <li key={grade} className="b" style={{ "--v": count / peak * 80, "--i": index } as CSSProperties}>
                <em>{count}<span className="sr-only"> students with grade {grade}</span></em>
                <span aria-hidden="true" style={{ "--c": failing.has(grade) ? "#D98B7A" : "var(--ivy)" } as CSSProperties}/>
              </li>
            ))}
          </ol>
          <div className="bars-x" style={columns} aria-hidden="true">{distribution.map(({ grade }) => <span key={grade}>{grade}</span>)}</div>
        </div>
      </section>
    </>
  );
}
