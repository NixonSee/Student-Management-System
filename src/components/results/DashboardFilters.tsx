"use client";

import type { ChangeEvent, ReactNode } from "react";
import ui from "@/components/shared/portal-theme.module.css";
import { pageSizes } from "@/lib/results/dashboard";
import styles from "./results.module.css";

function submit(event: ChangeEvent<HTMLSelectElement>) {
  event.currentTarget.form?.requestSubmit();
}

// Selectors outside a GET form still belong to it through the form attribute.
export function FilterSelect({ name, value, children, form }: {
  name: string; value: string | number; children: ReactNode; form: string;
}) {
  return (
    <select key={value} form={form} name={name} className={ui.field} defaultValue={value} onChange={submit}>
      {children}
    </select>
  );
}

export function PageSize({ size, form }: { size: number; form: string }) {
  return (
    <label className={styles.size}>Rows per page
      <FilterSelect name="size" value={size} form={form}>{pageSizes.map((n) => <option key={n}>{n}</option>)}</FilterSelect>
    </label>
  );
}
