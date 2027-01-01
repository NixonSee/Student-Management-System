"use client";

import SelectMenu, { type SelectOption } from "@/components/ui/SelectMenu";
import { pageSizes } from "@/lib/results/dashboard";

// Selectors outside a GET form still belong to it through the form attribute, and submit it on change.
export function FilterSelect({ name, value, options, form, label, variant = "pill" }: {
  name: string; value: string | number; options: readonly SelectOption[]; form: string; label: string; variant?: "pill" | "sm";
}) {
  return (
    <SelectMenu key={String(value)} form={form} name={name} defaultValue={String(value)} options={options}
      label={label} variant={variant} submitOnChange/>
  );
}

export function PageSize({ size, form }: { size: number; form: string }) {
  return (
    <div className="page-size">
      <span aria-hidden="true">Rows per page</span>
      <FilterSelect name="size" value={size} form={form} label="Rows per page" variant="sm"
        options={pageSizes.map((n) => ({ value: String(n), label: String(n) }))}/>
    </div>
  );
}
