import { STATUS_META, type Status } from "@/lib/types";

export default function StatusPill({ status }: { status: Status | null | undefined }) {
  if (!status) return <span className="pill muted">—</span>;
  return (
    <span className="pill" style={{ ["--c" as string]: STATUS_META[status].color }}>
      {STATUS_META[status].label}
    </span>
  );
}
