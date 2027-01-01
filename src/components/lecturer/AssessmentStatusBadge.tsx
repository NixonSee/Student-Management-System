import type { AssessmentStatus } from "@/lib/lecturer/types";

const statusStyles: Record<AssessmentStatus, string> = {
  DRAFT: "badge b-warn",
  SUBMITTED: "badge b-info",
  RELEASED: "badge b-ok",
};

const statusLabels: Record<AssessmentStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  RELEASED: "Released",
};

export default function AssessmentStatusBadge({ status }: { status: AssessmentStatus }) {
  return <span className={statusStyles[status]}>{statusLabels[status]}</span>;
}
