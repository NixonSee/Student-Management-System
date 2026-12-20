// Display helpers only; not used to calculate or publish final examination results.
export function assessMarkCompletion(entered: number, total: number): number {
  return total > 0 ? Math.round(entered / total * 100) : 0;
}

export function formatMarkDate(value: string): string {
  return new Intl.DateTimeFormat("en-MY", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date(value)) + " MYT";
}
