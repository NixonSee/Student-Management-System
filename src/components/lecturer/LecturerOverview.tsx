"use client";

import Link from "next/link";
import PortalIcon from "@/components/shared/PortalIcon";
import PortalMetric from "@/components/shared/PortalMetric";
import ui from "@/components/shared/portal-theme.module.css";
import styles from "./overview.module.css";
import { buildOverviewSummary } from "@/lib/lecturer/portal-summary";
import AssessmentStatusBadge from "./AssessmentStatusBadge";

const statusColors = { DRAFT: "#e5a217", SUBMITTED: "#3183df", RELEASED: "#2e9b55" } as const;
const statusLabels = { DRAFT: "Draft", SUBMITTED: "Submitted", RELEASED: "Released" } as const;

import type { Course, Assessment, Mark } from "@/lib/lecturer/types";

export default function LecturerOverview({ courses, assessments, marks }: { courses: Course[]; assessments: Assessment[]; marks: Mark[] }) {
  const summary = buildOverviewSummary(assessments, courses, marks);
  const assessmentTotal = summary.rows.length;
  const statuses = (["DRAFT", "SUBMITTED", "RELEASED"] as const).map((status) => ({
    status,
    label: statusLabels[status],
    count: summary.statusCounts[status],
    color: statusColors[status],
  }));
  const draftEnd = assessmentTotal ? summary.statusCounts.DRAFT / assessmentTotal * 100 : 0;
  const submittedEnd = assessmentTotal ? (summary.statusCounts.DRAFT + summary.statusCounts.SUBMITTED) / assessmentTotal * 100 : 0;
  const ringBackground = assessmentTotal === 0 ? "#e9e5f1" :
    `conic-gradient(${statusColors.DRAFT} 0% ${draftEnd}%, ${statusColors.SUBMITTED} ${draftEnd}% ${submittedEnd}%, ${statusColors.RELEASED} ${submittedEnd}% 100%)`;

  return (
    <div className={styles.dashboard}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb"><span className={ui.brandText}>Lecturer</span><span aria-hidden="true">/</span><span aria-current="page">Overview</span></nav>
      <header className={styles.pageIntro}>
        <div>
          <h1 className={styles.title}>Overview</h1>
          <p className={styles.subtitle}>Track assessment and mark submission progress.</p>
        </div>
        <Link href="/lecturer/marks/submissions" className={ui.primaryButton}>Mark submissions <PortalIcon name="arrow" size={17}/></Link>
      </header>
      <section className={styles.metrics} aria-label="Academic summary">
        <PortalMetric label="Assigned courses" value={courses.length} icon="course" compact/>
        <PortalMetric label="Assessments" value={assessmentTotal} icon="assessments" compact/>
        <PortalMetric label="Saved marks" value={`${summary.savedMarks} / ${summary.requiredMarks}`} icon="chart" compact/>
        <PortalMetric label="Awaiting release" value={summary.statusCounts.SUBMITTED} icon="clock" compact/>
      </section>

      <div className={styles.chartGrid}>
        <section className={`${ui.panel} ${styles.chartPanel}`} aria-labelledby="course-progress-title">
          <div className={styles.chartHeader}>
            <h2 id="course-progress-title" className={styles.chartTitle}>Mark entry by course</h2>
            <div className={styles.chartLegend}>
              <span className={styles.legendItem}><span className={`${styles.swatch} ${styles.savedSwatch}`} aria-hidden="true"/>Saved</span>
              <span className={styles.legendItem}><span className={`${styles.swatch} ${styles.remainingSwatch}`} aria-hidden="true"/>Remaining</span>
            </div>
          </div>
          <div className={styles.courseRows}>
            {summary.courseProgress.map(({ course, total, entered, remaining, percentage }) => {
              const savedWidth = total > 0 ? Math.min(100, entered / total * 100) : 0;
              const remainingWidth = 100 - savedWidth;
              return (
                <div key={course.id} className={styles.courseRow}>
                  <Link className={styles.courseName} href={`/lecturer/marks/${course.id}`}>{course.name}</Link>
                  <div className={styles.courseBar} role="img" aria-label={`${course.name}: ${entered} saved marks, ${remaining} remaining out of ${total}`}>
                    {total > 0 ? <>
                      <span className={styles.savedSegment} style={{ width: `${savedWidth}%` }}>{savedWidth >= 16 ? entered : ""}</span>
                      <span className={styles.remainingSegment} style={{ width: `${remainingWidth}%` }}>{remainingWidth >= 16 ? remaining : ""}</span>
                    </> : <span className={`${styles.remainingSegment} w-full`}>No assessments</span>}
                  </div>
                  <p className={styles.courseValue}>{entered} / {total} <span>({total ? `${percentage}%` : "—"})</span></p>
                </div>
              );
            })}
            {summary.courseProgress.length === 0 && <p className={`text-sm ${ui.muted}`}>No assigned courses.</p>}
          </div>
          <p className={`mt-2 text-xs leading-relaxed ${ui.muted}`}>Counts include saved marks across all assessments, not final course results.</p>
        </section>

        <section className={`${ui.panel} ${styles.chartPanel}`} aria-labelledby="assessment-status-title">
          <h2 id="assessment-status-title" className={styles.chartTitle}>Assessment status</h2>
          <div className={styles.ring} style={{ background: ringBackground }} role="img" aria-label={`${summary.statusCounts.DRAFT} draft, ${summary.statusCounts.SUBMITTED} submitted and ${summary.statusCounts.RELEASED} released assessments`}>
            <div className={styles.ringHole} aria-hidden="true"><span className={styles.ringValue}>{assessmentTotal}</span><span className={styles.ringLabel}>assessments</span></div>
          </div>
          <ul className={styles.statusLegend}>
            {statuses.map(({ status, label, count, color }) => (
              <li key={status} className={styles.statusLegendRow}>
                <span className={styles.legendItem}><span className={styles.swatch} style={{ background: color }} aria-hidden="true"/>{label}</span>
                <span className={styles.statusValue}><span>{assessmentTotal ? Math.round(count / assessmentTotal * 100) : 0}%</span><strong>{count}</strong></span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className={`${ui.panel} ${styles.attentionPanel}`} aria-labelledby="needs-attention-title">
        <div className={styles.attentionHeader}>
          <h2 id="needs-attention-title" className={styles.chartTitle}>Needs attention</h2>
          <Link href="/lecturer/marks/submissions" className={styles.attentionLink}>View all <PortalIcon name="arrow" size={15}/></Link>
        </div>
        {summary.tasks.length === 0 ? (
          <p className={`px-5 pb-5 text-sm ${ui.muted}`}>No assessments currently require your attention.</p>
        ) : (
          <div className={ui.tableWrap}>
            <table className={`${ui.table} ${styles.attentionTable}`}>
              <thead><tr>{["Assessment", "Course", "Mark entry progress", "Status", "Action"].map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
              <tbody>
                {summary.tasks.slice(0, 5).map(({ assessment, course, entered, total, href }) => (
                  <tr key={assessment.id}>
                    <td className="font-semibold">{assessment.name}</td>
                    <td>{course.name}</td>
                    <td className="tabular-nums whitespace-nowrap">{entered} of {total}</td>
                    <td><AssessmentStatusBadge status={assessment.status}/></td>
                    <td><Link href={href} className={styles.attentionLink}>{assessment.status === "SUBMITTED" ? "Review & release" : "Enter marks"} <PortalIcon name="arrow" size={15}/></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
