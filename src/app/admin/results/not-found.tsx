import Link from "next/link";
import ui from "@/components/shared/portal-theme.module.css";

export default function OfferingNotFound() {
  return (
    <section className={`${ui.panel} p-6`}>
      <h1 className="mb-4 text-lg font-semibold">Module offering unavailable</h1>
      <Link href="/admin/results" className={ui.secondaryButton}>Back to Examination Results</Link>
    </section>
  );
}
