"use client";

import Form from "next/form";
import Link from "next/link";
import type { ChangeEvent, ReactNode } from "react";
import PortalIcon from "@/components/shared/PortalIcon";
import ui from "@/components/shared/portal-theme.module.css";
import { pageSizes, resultsHref, statusLabels, type DashboardPage } from "@/lib/results/dashboard";
import styles from "./results.module.css";

function submit(event: ChangeEvent<HTMLSelectElement>) {
  event.currentTarget.form?.requestSubmit();
}

// The semester and page size selectors belong to the same GET form as the filters.
export function FilterSelect({ name, value, children, form = "offering-filters" }: {
  name: string; value: string | number; children: ReactNode; form?: string;
}) {
  return (
    <select key={value} form={form} name={name} className={ui.field} defaultValue={value} onChange={submit}>
      {children}
    </select>
  );
}

export function PageSize({ size, form }: { size: number; form?: string }) {
  return (
    <label className={styles.size}>Rows per page
      <FilterSelect name="size" value={size} form={form}>{pageSizes.map((n) => <option key={n}>{n}</option>)}</FilterSelect>
    </label>
  );
}

export default function DashboardFilters({ filters, options }: Pick<DashboardPage, "filters" | "options">) {
  const reset = resultsHref({ ...filters, q: "", group: "", lecturer: "", status: "", page: 1 });
  return (
    <Form id="offering-filters" action="/admin/results/modules" scroll={false} className={styles.filters}>
      <label>Search modules
        <input key={filters.q} className={ui.field} type="search" name="q" maxLength={200}
          placeholder="Code, name or lecturer" defaultValue={filters.q}/>
      </label>
      <label>Teaching Group
        <FilterSelect name="group" value={filters.group}>
          <option value="">All groups</option>
          {options.groups.map((group) => <option key={group} value={group}>Group {group}</option>)}
        </FilterSelect>
      </label>
      <label>Lecturer
        <FilterSelect name="lecturer" value={filters.lecturer}>
          <option value="">All lecturers</option>
          {options.lecturers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </FilterSelect>
      </label>
      <label>Result status
        <FilterSelect name="status" value={filters.status}>
          <option value="">All statuses</option>
          {Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </FilterSelect>
      </label>
      <div className={styles.actions}>
        <button type="submit" className={ui.primaryButton}><PortalIcon name="search" size={16}/>Search</button>
        <Link className={styles.textLink} href={reset} scroll={false}>Reset filters</Link>
      </div>
    </Form>
  );
}
