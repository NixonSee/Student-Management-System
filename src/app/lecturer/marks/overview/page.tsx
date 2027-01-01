import LecturerOverview from "@/components/lecturer/LecturerOverview";
import { getLecturerWorkspace } from "@/lib/lecturer/server/workspace";

const zone = "Asia/Kuala_Lumpur";

export default async function OverviewPage() {
  const { lecturer, courses, assessments, marks } = await getLecturerWorkspace();
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: zone }).format(now));
  const salutation = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return <LecturerOverview courses={courses} assessments={assessments} marks={marks}
    greeting={`${salutation}, ${lecturer.name}`}
    today={new Intl.DateTimeFormat("en-MY", { dateStyle: "full", timeZone: zone }).format(now)}/>;
}
