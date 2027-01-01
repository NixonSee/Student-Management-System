"use client";

import { Empty, Icon } from "@/components/ui";

export default function ResultsError({ retry }: { retry: () => void }) {
  return (
    <section className="panel" role="alert">
      <Empty title="Unable to load examination results" icon="alert"
        action={<button type="button" className="btn btn-secondary" onClick={retry}><Icon name="refresh"/>Try again</button>}>
        Please try again. If the problem continues, contact the portal administrator.
      </Empty>
    </section>
  );
}
