"use client";

import ui from "@/components/shared/portal-theme.module.css";

export default function ResultsError({ retry }: { retry: () => void }) {
  return (
    <section className={`${ui.panel} p-6`} role="alert">
      <h1 className="mb-3 font-semibold">Unable to load examination results</h1>
      <p className="mb-4 text-sm">Please try again. If the problem continues, contact the portal administrator.</p>
      <button type="button" className={ui.secondaryButton} onClick={retry}>Try again</button>
    </section>
  );
}
