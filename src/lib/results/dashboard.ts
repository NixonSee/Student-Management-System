// Shared results list helpers. No server or database dependencies, so client components may import them.
export const statusLabels = { BLOCKED: "Blocked", READY: "Ready", DRAFT: "Draft", PUBLISHED: "Published" } as const;
export const pageSizes = [10, 25, 50];
export type SearchParams = Record<string, string | string[] | undefined>;
export type Lecturer = { id: string; name: string };

export function normalizeSearch(text: string) {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

export function pageRange(total: number, requested: number, size: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.max(1, requested));
  const offset = (page - 1) * size;
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  return {
    total, page, pages, offset, end: Math.min(total, offset + size),
    numbers: Array.from({ length: Math.min(5, pages) }, (_, index) => start + index),
  };
}
