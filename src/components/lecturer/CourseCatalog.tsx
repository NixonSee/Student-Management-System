"use client";

import Link from "next/link";
import { useState } from "react";
import PortalIcon from "@/components/shared/PortalIcon";
import ui from "@/components/shared/portal-theme.module.css";
import styles from "./course-catalog.module.css";
import { courseAccent } from "@/lib/lecturer/course-accent";
import { totalWeight } from "@/lib/lecturer/assessment-validation";

import type { Course, Assessment } from "@/lib/lecturer/types";

export default function CourseCatalog({ courses, assessments }: { courses: Course[]; assessments: Assessment[] }) {
  const semesters = [...new Set(courses.map((course) => course.semester))];
  const [search, setSearch] = useState("");
  const [semester, setSemester] = useState("all");
  const query = search.trim().toLowerCase();
  const filtered = courses.filter((course) => (semester === "all" || course.semester === semester) &&
    `${course.code} ${course.name} Group ${course.groupNumber}`.toLowerCase().includes(query));

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className={ui.heading}>My Courses</h1>
          <p className={`mt-2 text-sm ${ui.muted}`}>Manage assessments for each assigned course offering.</p>
        </div>
        <span className={`${ui.term} ${styles.group}`}>{courses.length} assigned course{courses.length === 1 ? "" : "s"}</span>
      </header>
      <section className={`${ui.panel} ${ui.filterBar} ${ui.standaloneFilter}`} aria-label="Course filters">
        <label className="text-sm font-medium">Search courses
          <input className={ui.field} type="search" placeholder="Course name, code or group" value={search} onChange={(event) => setSearch(event.target.value)}/>
        </label>
        <label className="text-sm font-medium">Semester
          <select className={ui.field} value={semester} onChange={(event) => setSemester(event.target.value)}>
            <option value="all">All semesters</option>
            {semesters.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      </section>
      <section aria-label="Assigned courses" className={ui.courseGrid}>
        {filtered.map((course) => {
          const items = assessments.filter((assessment) => assessment.courseId === course.id);
          const weight = totalWeight(items);
          const draftCount = items.filter((item) => item.status === "DRAFT").length;
          return (
            <article key={course.id} className={`${ui.panel} ${ui.courseCard} ${styles.card}`} data-accent={courseAccent(course.id)}>
              <div className="flex justify-between items-center gap-2">
                <span className={`${ui.metricIcon} ${styles.courseIcon}`}><PortalIcon name="course"/></span>
                <span className={`${ui.term} ${styles.group}`}>Group {course.groupNumber}</span>
              </div>
              <div>
                <p className={`text-xs font-semibold ${ui.brandText}`}>{course.code}</p>
                <h2 className={`mt-2 ${ui.courseCardTitle} ${styles.courseName}`}>{course.name}</h2>
                <p className={`mt-2 text-xs ${ui.muted}`}>Semester {course.semester}</p>
              </div>
              <div className={styles.stats}>
                <div className={styles.stat}>
                  <p className={styles.statLabel}><PortalIcon name="students" size={16}/> Enrolments</p>
                  <p className={styles.statValue}>{course.enrolledStudents}</p>
                </div>
                <div className={styles.stat}>
                  <p className={styles.statLabel}><PortalIcon name="assessments" size={16}/> Assessments</p>
                  <p className={styles.statValue}>{items.length}</p>
                </div>
              </div>
              <div>
                <div className="flex justify-between gap-2 text-xs"><span className={ui.muted}>Allocated weight</span><strong>{weight.toFixed(2)}%</strong></div>
                <progress value={weight} max={100} className={`${ui.progress} mt-2`} aria-label={`Allocated weight of ${course.name}`}/>
                <p className={`text-xs ${ui.muted} ${styles.draftLabel}`}>
                  <span className={styles.draftDot} data-empty={draftCount === 0} aria-hidden="true"/>
                  {draftCount} draft assessment{draftCount === 1 ? "" : "s"}
                </p>
              </div>
              <div className={ui.courseCardFooter}>
                <Link href={`/lecturer/marks/${course.id}`} className={`${ui.primaryButton} w-full`}>Manage assessments <PortalIcon name="arrow" size={16}/></Link>
              </div>
            </article>
          );
        })}
        {!filtered.length && <p className={`${ui.panel} p-6 text-sm ${ui.muted}`}>{courses.length ? "No courses match your filters." : "No courses have been assigned to you yet."}</p>}
      </section>
      <p role="status" className={`text-xs ${ui.muted}`}>Showing {filtered.length} of {courses.length} courses</p>
    </>
  );
}
