"use client";

import Link from "next/link";
import { useState } from "react";
import { Empty, Icon, Progress } from "@/components/ui";
import SelectMenu from "@/components/ui/SelectMenu";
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
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/lecturer/marks/overview">Overview</Link><Icon name="chevronRight" size={14}/><span aria-current="page">My Courses</span>
      </nav>
      <header className="ph">
        <div>
          <h1>My Courses</h1>
          <p>Manage assessments for each assigned course offering. <strong>{courses.length} assigned course{courses.length === 1 ? "" : "s"}</strong></p>
        </div>
      </header>
      <section className="panel mb" aria-label="Course filters">
        <div className="toolbar">
          <label className="searchbox">
            <span className="sr-only">Search courses</span>
            <Icon name="search"/>
            <input className="input" type="search" placeholder="Course name, code or group" value={search} onChange={(event) => setSearch(event.target.value)}/>
          </label>
          <SelectMenu variant="pill" label="Semester" value={semester} onChange={setSemester}
            options={[{ value: "all", label: "All semesters" }, ...semesters.map((item) => ({ value: item, label: item }))]}/>
          <span className="grow"/>
          <p role="status" className="hint">Showing {filtered.length} of {courses.length} courses</p>
        </div>
      </section>
      {filtered.length ? (
        <section aria-label="Assigned courses" className="cards">
          {filtered.map((course) => {
            const items = assessments.filter((assessment) => assessment.courseId === course.id);
            const weight = totalWeight(items);
            const draftCount = items.filter((item) => item.status === "DRAFT").length;
            return (
              <article key={course.id} className="ccard" data-accent={courseAccent(course.id)}>
                <div className="c-top">
                  <span className="sq"><Icon name="book" size={22}/></span>
                  <div>
                    <span className="code">{course.code}</span>
                    <h2>{course.name}</h2>
                  </div>
                  {draftCount ? <span className="badge b-warn">{draftCount} draft{draftCount === 1 ? "" : "s"}</span> : <span className="badge b-ok">No drafts</span>}
                </div>
                <div className="meta">
                  <span><Icon name="users" size={16}/>{course.enrolledStudents} enrolments</span>
                  <span><Icon name="layers" size={16}/>{items.length} assessment{items.length === 1 ? "" : "s"}</span>
                  <span><Icon name="building" size={16}/>Group {course.groupNumber}</span>
                  <span><Icon name="calendar" size={16}/>Semester {course.semester}</span>
                </div>
                <div>
                  <div className="prog-head"><small>Allocated weight</small><span>{weight.toFixed(2)}%</span></div>
                  <Progress value={weight} label={`Allocated weight of ${course.name}`} tone={weight === 100 ? "ok" : "warn"}/>
                  <p className="hint" style={{ marginTop: 8 }}>{draftCount} draft assessment{draftCount === 1 ? "" : "s"}</p>
                </div>
                <div className="foot">
                  <Link href={`/lecturer/marks/${course.id}`} className="btn btn-primary btn-block">Manage assessments <Icon name="chevronRight" size={16}/></Link>
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <section className="panel">
          <Empty title={courses.length ? "No matching courses" : "No assigned courses"} icon="book">
            {courses.length ? "No courses match your filters." : "No courses have been assigned to you yet."}
          </Empty>
        </section>
      )}
    </>
  );
}
