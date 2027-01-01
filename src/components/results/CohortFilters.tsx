"use client";

import Form from "next/form";
import Link from "next/link";
import { Icon } from "@/components/ui";
import type { CohortBoard } from "@/lib/results/cohort-dashboard";
import { cohortForm, cohortStatusLabels, cohortsHref } from "@/lib/results/cohort-links";
import { FilterSelect } from "./DashboardFilters";

export default function CohortFilters({ filters, options }: Pick<CohortBoard, "filters" | "options">) {
  const reset = cohortsHref({ semester: filters.semester, size: filters.size });
  return (
    <Form id={cohortForm} action="/admin/results" scroll={false} className="toolbar" role="search">
      <label className="searchbox">
        <span className="sr-only">Search</span>
        <Icon name="search"/>
        <input key={filters.q} className="input" type="search" name="q" maxLength={200}
          placeholder="Programme, intake or module" defaultValue={filters.q}/>
      </label>
      <FilterSelect form={cohortForm} name="programme" value={filters.programme} label="Programme"
        options={[{ value: "", label: "All programmes" }, ...options.programmes.map((value) => ({ value, label: value }))]}/>
      <FilterSelect form={cohortForm} name="intake" value={filters.intake} label="Intake"
        options={[{ value: "", label: "All intakes" }, ...options.intakes.map((value) => ({ value, label: value }))]}/>
      <FilterSelect form={cohortForm} name="status" value={filters.status} label="Status"
        options={[{ value: "", label: "All statuses" }, ...Object.entries(cohortStatusLabels).map(([value, label]) => ({ value, label }))]}/>
      <button type="submit" className="btn btn-secondary"><Icon name="search" size={16}/>Search</button>
      <span className="grow"/>
      <Link className="btn btn-ghost btn-sm" href={reset} scroll={false}>
        <Icon name="refresh" size={16}/>Reset filters
      </Link>
    </Form>
  );
}
