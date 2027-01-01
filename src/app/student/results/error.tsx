"use client";

import { Empty } from "@/components/ui";

export default function ResultsError() {
  return (
    <>
      <header className="ph"><div><h1>Examination Results</h1></div></header>
      <section className="panel" role="alert">
        <Empty title="Results unavailable" icon="alert">We couldn’t load your results. Please refresh the page or try again later.</Empty>
      </section>
    </>
  );
}
