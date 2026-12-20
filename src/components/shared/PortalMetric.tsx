import PortalIcon, { type PortalIconName } from "./PortalIcon";
import ui from "./portal-theme.module.css";

export default function PortalMetric({ label, value, icon, caption, compact = false }: { label: string; value: number | string; icon: PortalIconName; caption?: string; compact?: boolean }) {
  if (compact) return (
    <article className={`${ui.panel} ${ui.metricCompact}`}>
      <span className={ui.metricCompactIcon}><PortalIcon name={icon} size={24}/></span>
      <div className="min-w-0">
        <p className={ui.metricCompactLabel}>{label}</p>
        <p className={ui.metricCompactValue}>{value}</p>
        {caption && <p className={`mt-1 text-xs ${ui.muted}`}>{caption}</p>}
      </div>
    </article>
  );
  return (
    <article className={`${ui.panel} ${ui.metric}`}>
      <div className="flex items-center justify-between gap-2">
        <p className={`text-sm font-medium ${ui.muted}`}>{label}</p>
        <span className={ui.metricIcon}><PortalIcon name={icon}/></span>
      </div>
      <p className={`${ui.metricValue} tabular-nums`}>{value}</p>
      {caption && <p className={`mt-1 text-xs ${ui.muted}`}>{caption}</p>}
    </article>
  );
}
