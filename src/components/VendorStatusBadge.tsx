export const VENDOR_PENDING_APPROVAL_LABEL = "Pending approval";
export const VENDOR_REAPPROVAL_PENDING_LABEL = "Re-approval pending";

export function getVendorStatusLabel(status: string, lastEditedAt?: string | null): string {
  switch (status) {
    case "live":
      return "Live";
    case "pending":
      return lastEditedAt ? VENDOR_REAPPROVAL_PENDING_LABEL : VENDOR_PENDING_APPROVAL_LABEL;
    case "paused":
      return "Paused";
    case "rejected":
      return "Rejected";
    case "draft":
      return "Draft";
    default:
      return status ? status.charAt(0).toUpperCase() + status.slice(1) : "";
  }
}

export function VendorStatusBadge({
  status,
  lastEditedAt,
  className = "",
}: {
  status: string;
  lastEditedAt?: string | null | undefined;
  className?: string;
}) {
  const label = getVendorStatusLabel(status, lastEditedAt);

  const toneClasses =
    status === "live"
      ? "bg-success-subtle text-success border border-success/30"
      : status === "pending"
        ? "bg-warning/15 text-warning border border-warning/30"
        : status === "rejected"
          ? "bg-destructive-subtle text-destructive border border-destructive/30"
          : "bg-muted text-muted-foreground border border-border";

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold ${toneClasses} ${className}`.trim()}
    >
      {label}
    </span>
  );
}
