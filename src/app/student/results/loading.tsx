import { PageSkeleton } from "@/components/ui";

export default function Loading() {
  return <PageSkeleton label="Loading examination results…" title="Examination Results" tiles={6}/>;
}
