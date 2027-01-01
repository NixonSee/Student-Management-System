import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs, StatusBadge } from "@/components/results/ResultsNav";
import Readiness from "@/components/results/Readiness";
import Performance from "@/components/results/Performance";
import StudentBreakdown from "@/components/results/StudentBreakdown";
import ui from "@/components/shared/portal-theme.module.css";
import styles from "@/components/results/results.module.css";
import { reviewBackHref } from "@/lib/results/cohort-links";
import type { SearchParams } from "@/lib/results/dashboard";
import { prepareReview } from "@/lib/results/review";
import { getOfferingReadiness } from "@/lib/results/server";
import { ReadinessServiceError } from "@/lib/results/server/service";

export default async function OfferingReview({ params, searchParams }: {
  params: Promise<{ courseId: string }>; searchParams: Promise<SearchParams>;
}) {
  const { courseId } = await params;
  const detail = await getOfferingReadiness(courseId).catch((error: unknown) => {
    if (error instanceof ReadinessServiceError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  const { summary, lecturers } = detail;
  const review = prepareReview(detail);
  // Rebuilt from known fields: the Semester Review tab and Examination Results state it was opened from.
  const semester = reviewBackHref(await searchParams);
  const origin = semester ?? { href: "/admin/results", label: "Examination Results", board: "/admin/results" };
  const back = origin.href;
  return (
    <>
      <Breadcrumbs back={origin.board} middle={semester ?? undefined} code={summary.code}/>
      <header className={styles.header}>
        <div>
          <div className={styles.headingRow}><h1 className={ui.heading}>{summary.name}</h1><StatusBadge status={summary.status}/></div>
          <p>{summary.code} · Semester {summary.semester} · Teaching Group {summary.groupNumber}</p>
        </div>
        <Link href={back} className={ui.secondaryButton}>← Back to {origin.label}</Link>
      </header>
      <dl className={`${ui.panel} ${styles.facts}`}>
        <div><dt>Assigned lecturers</dt><dd>{lecturers.join(", ") || "Unassigned"}</dd></div>
        <div><dt>Enrolled students</dt><dd>{summary.enrolmentCount}</dd></div>
        <div><dt>Assessments</dt><dd>{summary.assessmentCount}</dd></div>
      </dl>
      <Readiness detail={detail} review={review}/>
      <Performance display={review.display}/>
      <StudentBreakdown key={courseId} students={review.students} columns={review.columns.map(({ name, maxMark }) => ({ name, maxMark }))}/>
    </>
  );
}
