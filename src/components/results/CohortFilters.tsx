"use client";

import Form from "next/form";
import Link from "next/link";
import PortalIcon from "@/components/shared/PortalIcon";
import ui from "@/components/shared/portal-theme.module.css";
import type { CohortBoard } from "@/lib/results/cohort-dashboard";
import { cohortForm, cohortStatusLabels, cohortsHref } from "@/lib/results/cohort-links";
import { FilterSelect } from "./DashboardFilters";
import styles from "./results.module.css";

export default function CohortFilters({ filters, options }: Pick<CohortBoard, "filters" | "options">) {
  const reset = cohortsHref({ semester: filters.semester, size: filters.size });
  return (
    <Form id={cohortForm} action="/admin/results" scroll={false} className={styles.filters}>
      <label>Search
        <input key={filters.q} className={ui.field} type="search" name="q" maxLength={200}
          placeholder="Programme, intake or module" defaultValue={filters.q}/>
      </label>
      <label>Programme
        <FilterSelect form={cohortForm} name="programme" value={filters.programme}>
          <option value="">All programmes</option>
          {options.programmes.map((programme) => <option key={programme} value={programme}>{programme}</option>)}
        </FilterSelect>
      </label>
      <label>Intake
        <FilterSelect form={cohortForm} name="intake" value={filters.intake}>
          <option value="">All intakes</option>
          {options.intakes.map((intake) => <option key={intake} value={intake}>{intake}</option>)}
        </FilterSelect>
      </label>
      <label>Status
        <FilterSelect form={cohortForm} name="status" value={filters.status}>
          <option value="">All statuses</option>
          {Object.entries(cohortStatusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </FilterSelect>
      </label>
      <div className={styles.actions}>
        <button type="submit" className={ui.primaryButton}><PortalIcon name="search" size={16}/>Search</button>
        <Link className={styles.textLink} href={reset} scroll={false}>Reset filters</Link>
      </div>
    </Form>
  );
}
