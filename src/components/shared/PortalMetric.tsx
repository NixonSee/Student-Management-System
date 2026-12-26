import PortalIcon, { type PortalIconName } from "./PortalIcon";
import ui from "./portal-theme.module.css";

type PortalMetricProps = {
  label: string;
  value: number | string;
  icon: PortalIconName;
  caption?: string;
  compact?: boolean;
  tone?: "neutral" | "blue" | "teal" | "amber";
  progress?: { value: number; max?: number; label: string };
};

export default function PortalMetric({ label, value, icon, caption, compact = false, tone = "neutral", progress }: PortalMetricProps) {
  const iconTone = { neutral: ui.metricToneNeutral, blue: ui.metricToneBlue, teal: ui.metricToneTeal, amber: ui.metricToneAmber }[tone];
  const details = caption || progress ? (
    <div className={ui.metricDetails}>
      {progress && <progress className={ui.progress} value={progress.value} max={progress.max ?? 100} aria-label={progress.label}/>}
      {caption && <p className={ui.metricCaption}>{caption}</p>}
    </div>
  ) : null;

  if (compact) return (
    <article className={`${ui.panel} ${ui.metricCompact} ${details ? ui.metricCompactWithDetails : ""}`}>
      <span className={`${ui.metricCompactIcon} ${iconTone}`}><PortalIcon name={icon} size={24}/></span>
      <div className={ui.metricCompactBody}>
        <p className={ui.metricCompactLabel}>{label}</p>
        <p className={ui.metricCompactValue}>{value}</p>
        {details}
      </div>
    </article>
  );
  return (
    <article className={`${ui.panel} ${ui.metric}`}>
      <div className="flex items-center justify-between gap-2">
        <p className={`text-sm font-medium ${ui.muted}`}>{label}</p>
        <span className={`${ui.metricIcon} ${iconTone}`}><PortalIcon name={icon}/></span>
      </div>
      <p className={`${ui.metricValue} tabular-nums`}>{value}</p>
      {details}
    </article>
  );
}
