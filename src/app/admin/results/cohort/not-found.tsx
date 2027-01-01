import Link from "next/link";
import { Empty, Icon } from "@/components/ui";

export default function SemesterResultsNotFound() {
  return (
    <section className="panel">
      <Empty title="Semester results unavailable" icon="layers"
        action={<Link href="/admin/results" className="btn btn-secondary"><Icon name="arrowLeft"/>Back to Semester Results</Link>}/>
    </section>
  );
}
