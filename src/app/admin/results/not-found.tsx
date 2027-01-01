import Link from "next/link";
import { Empty, Icon } from "@/components/ui";

export default function OfferingNotFound() {
  return (
    <section className="panel">
      <Empty title="Module offering unavailable" icon="layers"
        action={<Link href="/admin/results" className="btn btn-secondary"><Icon name="arrowLeft"/>Back to Examination Results</Link>}/>
    </section>
  );
}
