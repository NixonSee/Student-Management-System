import type { AssessmentStatus } from "@/lib/lecturer/types";
import ui from "@/components/shared/portal-theme.module.css";

const statusStyles: Record<AssessmentStatus, string> = {
  DRAFT: ui.draft,
  SUBMITTED: ui.submitted,
  RELEASED: ui.released,
};

const statusLabels: Record<AssessmentStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  RELEASED: "Released",
};

export default function AssessmentStatusBadge({ status }: { status: AssessmentStatus }) {
  return <span className={`${ui.badge} ${statusStyles[status]}`}>{statusLabels[status]}</span>;
}
