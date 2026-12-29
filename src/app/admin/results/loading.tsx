import ui from "@/components/shared/portal-theme.module.css";

export default function Loading() {
  return <p role="status" className={`${ui.panel} p-6 text-sm`}>Loading examination results…</p>;
}
