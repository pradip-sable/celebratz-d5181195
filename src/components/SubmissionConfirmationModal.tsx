import React, { useEffect, useRef, useState } from "react";
import { ShieldCheck, Clock, CheckCircle2, X, Building2, Gift, MapPin } from "lucide-react";
import { formatInr, getEditLockStatus, unitLabel } from "@/lib/pricing";
import { useModalScrollLock } from "@/hooks/useModalScrollLock";

export function formatEditLockError(error: unknown, fallback = "Could not save changes"): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown } | null)?.message === "string"
        ? String((error as { message: string }).message)
        : "";

  const match = message.match(/EDIT_LOCKED:\s*next edit available at\s+(\S+)/i);
  if (!match) {
    return message || fallback;
  }

  const nextEditMs = Date.parse(match[1]!);
  if (!Number.isFinite(nextEditMs)) {
    return "Editing is locked for 24 hours after the last edit.";
  }

  const derivedLastEditedAt = new Date(nextEditMs - 24 * 60 * 60 * 1000).toISOString();
  const lockStatus = getEditLockStatus(derivedLastEditedAt);
  return lockStatus.locked
    ? `24-hour edit restriction active. ${lockStatus.label}.`
    : "Editing is locked for 24 hours after the last edit.";
}

export type ListingSubmissionOutcome =
  | "new_listing"
  | "live_material"
  | "live_non_material"
  | "pending"
  | "rejected"
  | "paused";

function getModerationPolicyLabel(
  outcome: ListingSubmissionOutcome,
): string {
  switch (outcome) {
    case "live_material":
      return "Sent for re-approval, hidden from customers until approved";
    case "live_non_material":
      return "Goes live immediately";
    case "pending":
      return "Stays in the approval queue";
    case "rejected":
      return "Resubmitted for admin approval";
    case "paused":
      return "Saved, listing stays paused";
    case "new_listing":
    default:
      return "Queued for Admin Approval";
  }
}

function resolveDetailsOutcome(details: SubmissionDetails): ListingSubmissionOutcome | null {
  if (details.outcome) return details.outcome;
  if (details.type === "new_listing") return "new_listing";
  if (details.type === "resubmit_listing") return "rejected";
  if (details.type === "edit_listing") return "live_material";
  return null;
}

export function buildListingSubmissionDetails(params: {
  type: "new_listing" | "edit_listing" | "resubmit_listing";
  outcome?: ListingSubmissionOutcome | undefined;
  title: string;
  categoryName?: string | undefined;
  areaName?: string | undefined;
  price: number;
  pricingUnit: string;
  tiersCount: number;
  photosCount: number;
  eventTypeNames: string[];
  editRestrictionEnabled?: boolean | undefined;
}): SubmissionDetails {
  const hasTiers = params.tiersCount >= 1;
  const editRestrictionEnabled = params.editRestrictionEnabled ?? true;
  const effectiveOutcome: ListingSubmissionOutcome =
    params.outcome ??
    (params.type === "resubmit_listing"
      ? "rejected"
      : params.type === "edit_listing"
        ? "live_material"
        : "new_listing");

  return {
    type: params.type,
    outcome: effectiveOutcome,
    title: params.title.trim() || (params.type === "new_listing" ? "New Listing" : "Listing"),
    category: params.categoryName || undefined,
    locality: params.areaName ? `${params.areaName}, Pune` : "Pune",
    price: params.price,
    pricingUnit: params.pricingUnit,
    packagesCount: params.tiersCount,
    photosCount: params.photosCount,
    customDetails: [
      { label: "Event Types", value: params.eventTypeNames.join(", ") || "Selected" },
      {
        label: "Pricing Structure",
        value: hasTiers
          ? `${params.tiersCount} Active Tier${params.tiersCount === 1 ? "" : "s"}`
          : "Flat Starting Price",
      },
      {
        label: "Moderation Policy",
        value: getModerationPolicyLabel(effectiveOutcome),
      },
      ...(editRestrictionEnabled ? [{ label: "Edit Lock", value: "24-Hour Cooldown Activated" }] : []),
    ],
  };
}

export interface SubmissionDetails {
  type: "new_listing" | "edit_listing" | "resubmit_listing" | "add_tier" | "delete_tier" | "combo_package";
  outcome?: ListingSubmissionOutcome | undefined;
  title: string;
  category?: string | undefined;
  locality?: string | undefined;
  price?: number | undefined;
  pricingUnit?: string | undefined;
  packagesCount?: number | undefined;
  photosCount?: number | undefined;
  customDetails?: { label: string; value: string }[] | undefined;
}

export interface SubmissionConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  details: SubmissionDetails;
  isSubmitting?: boolean | undefined;
  editRestrictionEnabled?: boolean | undefined;
}

export const SubmissionConfirmationModal: React.FC<SubmissionConfirmationModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  details,
  isSubmitting = false,
  editRestrictionEnabled = true,
}) => {
  const [hasConfirmed, setHasConfirmed] = useState<boolean>(false);
  const wasSubmittingRef = useRef<boolean>(false);

  const handleClose = () => {
    setHasConfirmed(false);
    onClose();
  };

  useModalScrollLock(isOpen, handleClose, {
    scrollToTopOnClose:
      hasConfirmed &&
      (details.type === "new_listing" ||
        details.type === "edit_listing" ||
        details.type === "resubmit_listing"),
    restoreScroll: !hasConfirmed,
  });

  useEffect(() => {
    if (!isOpen) {
      setHasConfirmed(false);
      wasSubmittingRef.current = false;
      return;
    }
    if (wasSubmittingRef.current && !isSubmitting) {
      setHasConfirmed(false);
    }
    wasSubmittingRef.current = isSubmitting;
  }, [isOpen, isSubmitting]);

  const handleConfirmAction = () => {
    setHasConfirmed(true);
    onConfirm();
  };

  if (!isOpen) return null;

  const getTypeHeading = () => {
    switch (details.type) {
      case "new_listing":
        return "Confirm New Listing Submission";
      case "edit_listing":
        return "Confirm Listing Modifications";
      case "resubmit_listing":
        return "Confirm Listing Resubmission";
      case "add_tier":
        return "Confirm Package Tier Submission";
      case "delete_tier":
        return "Confirm Package Tier Removal";
      case "combo_package":
        return "Confirm Combo Package Submission";
      default:
        return "Confirm Submission";
    }
  };

  const formattedUnit = details.pricingUnit
    ? unitLabel(details.pricingUnit) || details.pricingUnit.replace("per_", "")
    : "";

  const outcome = resolveDetailsOutcome(details);
  const requiresReview = outcome !== "live_non_material" && outcome !== "paused";

  const headingSubtitle = (() => {
    if (outcome === "live_non_material") {
      return editRestrictionEnabled
        ? "Please review your changes and the 24-hour edit policy below. Updates go live immediately."
        : "Please review your changes below. Updates go live immediately.";
    }
    if (outcome === "paused") {
      return editRestrictionEnabled
        ? "Please review your changes and the 24-hour edit policy below. This listing stays paused."
        : "Please review your changes below. This listing stays paused.";
    }
    if (outcome === "pending") {
      return editRestrictionEnabled
        ? "Please review your changes and the 24-hour edit policy below. Updates stay in the approval queue."
        : "Please review your changes below. Updates stay in the approval queue.";
    }
    if (outcome === "live_material") {
      return editRestrictionEnabled
        ? "Please review your changes and the 24-hour edit policy below. This listing will be sent for re-approval."
        : "Please review your changes below. This listing will be sent for re-approval.";
    }
    return editRestrictionEnabled
      ? "Please review the submission requirements and 24-hour edit policy below."
      : "Please review the submission requirements below before confirming.";
  })();

  const calloutCopy = (() => {
    if (outcome === "live_non_material") {
      return {
        title: "Goes Live Immediately",
        body: "These updates do not change your title, price, price unit, or tiers, so they will appear live to customers right away.",
        containerClass: "bg-success-subtle border-success/30",
        iconWrapClass: "bg-success/15 text-success",
        titleClass: "text-success",
        kind: "live" as const,
      };
    }
    if (outcome === "paused") {
      return {
        title: "Saved While Paused",
        body: "Your updates will be saved and this listing will remain paused and hidden from customers until you resume it.",
        containerClass: "bg-muted/60 border-border",
        iconWrapClass: "bg-muted text-muted-foreground",
        titleClass: "text-foreground",
        kind: "paused" as const,
      };
    }
    if (outcome === "pending") {
      return {
        title: "Stays in the Approval Queue",
        body: "Your listing is still awaiting first approval. These changes will stay in the same Celebratz moderation queue.",
        containerClass: "bg-accent-subtle border-accent/40",
        iconWrapClass: "bg-accent/20 text-accent-dark",
        titleClass: "text-accent-dark",
        kind: "review" as const,
      };
    }
    if (outcome === "live_material") {
      return {
        title: "Sent for Re-approval",
        body: "Because your title, price, price unit, or tiers changed, this listing will be hidden from customers until approved by the Celebratz moderation team.",
        containerClass: "bg-accent-subtle border-accent/40",
        iconWrapClass: "bg-accent/20 text-accent-dark",
        titleClass: "text-accent-dark",
        kind: "review" as const,
      };
    }
    if (outcome === "rejected") {
      return {
        title: "Resubmitted for Admin Approval",
        body: "Your updated listing will be resubmitted to the Celebratz moderation team and remain hidden from customers until approved.",
        containerClass: "bg-accent-subtle border-accent/40",
        iconWrapClass: "bg-accent/20 text-accent-dark",
        titleClass: "text-accent-dark",
        kind: "review" as const,
      };
    }
    return {
      title: "Placed in Admin Approval Queue",
      body: "Your listing and pricing packages will be reviewed by the Celebratz moderation team before appearing live to customers.",
      containerClass: "bg-accent-subtle border-accent/40",
      iconWrapClass: "bg-accent/20 text-accent-dark",
      titleClass: "text-accent-dark",
      kind: "review" as const,
    };
  })();

  const confirmButtonLabel = (() => {
    switch (outcome) {
      case "live_non_material":
      case "paused":
        return "Confirm & Save Changes";
      case "pending":
        return "Confirm & Save to Queue";
      case "live_material":
        return "Confirm & Send for Re-approval";
      case "rejected":
        return "Confirm & Resubmit for Review";
      default:
        return "Confirm & Submit for Approval";
    }
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-surface-dark/60 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-card rounded-3xl border border-border shadow-2xl max-w-lg w-full overflow-hidden text-left animate-in fade-in zoom-in-95 duration-200">
        {/* Modal Header */}
        <div className="bg-primary text-primary-foreground p-5 sm:p-6 relative">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="absolute top-4 right-4 p-1.5 rounded-full text-primary-foreground/80 hover:text-primary-foreground hover:bg-primary-foreground/10 transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>

          {requiresReview && (
            <div className="flex items-center gap-2 mb-1.5">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-accent text-accent-foreground">
                Admin Verification Required
              </span>
            </div>
          )}

          <h3 className="font-serif font-bold text-xl sm:text-2xl text-primary-foreground pr-8">
            {getTypeHeading()}
          </h3>
          <p className="text-xs text-primary-foreground/80 font-light mt-1">
            {headingSubtitle}
          </p>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Submission Preview Card */}
          <div className="bg-muted/50 rounded-2xl border border-border p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                {details.category && (
                  <span className="px-2 py-0.5 rounded text-[9px] font-extrabold uppercase bg-primary-subtle text-primary inline-block mb-1">
                    {details.category}
                  </span>
                )}
                <h4 className="font-serif font-bold text-base text-foreground leading-snug">
                  {details.title}
                </h4>
              </div>
              {details.price !== undefined && (
                <div className="text-right shrink-0">
                  <div className="font-serif font-extrabold text-sm sm:text-base text-primary">
                    {formatInr(details.price)}
                  </div>
                  {formattedUnit && (
                    <div className="text-[10px] text-muted-foreground font-medium">
                      /{formattedUnit}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Quick Metrics */}
            <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-border-subtle text-xs text-muted-foreground">
              {details.locality && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-muted-foreground" />
                  {details.locality}
                </span>
              )}
              {details.packagesCount !== undefined && (
                <span className="inline-flex items-center gap-1">
                  <Gift className="w-3 h-3 text-accent" />
                  {details.packagesCount} Package Tier{details.packagesCount !== 1 ? "s" : ""}
                </span>
              )}
              {details.photosCount !== undefined && (
                <span className="inline-flex items-center gap-1">
                  <Building2 className="w-3 h-3 text-primary" />
                  {details.photosCount} Photo{details.photosCount !== 1 ? "s" : ""}
                </span>
              )}
            </div>

            {details.customDetails && details.customDetails.length > 0 && (
              <div className="pt-2 border-t border-border-subtle space-y-1">
                {details.customDetails.map((cd, idx) => (
                  <div key={idx} className="flex justify-between text-xs">
                    <span className="text-muted-foreground">{cd.label}:</span>
                    <span className="font-semibold text-foreground">{cd.value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Policy Callout 1: Real Outcome */}
          <div className={`p-3.5 rounded-2xl border flex gap-3 text-left ${calloutCopy.containerClass}`}>
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${calloutCopy.iconWrapClass}`}>
              {calloutCopy.kind === "live" ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : calloutCopy.kind === "paused" ? (
                <Clock className="w-4 h-4" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
            </div>
            <div className="space-y-0.5 text-xs">
              <p className={`font-bold ${calloutCopy.titleClass}`}>
                {editRestrictionEnabled ? `1. ${calloutCopy.title}` : calloutCopy.title}
              </p>
              <p className="text-foreground leading-relaxed font-normal">
                {calloutCopy.body}
              </p>
            </div>
          </div>

          {/* Policy Callout 2: 24-Hour Edit Restriction (only shown when enabled by admin) */}
          {editRestrictionEnabled && (
            <div className="p-3.5 rounded-2xl bg-primary-subtle border border-border-subtle flex gap-3 text-left">
              <div className="w-8 h-8 rounded-xl bg-primary/20 text-primary flex items-center justify-center shrink-0 mt-0.5">
                <Clock className="w-4 h-4 text-primary" />
              </div>
              <div className="space-y-0.5 text-xs text-primary">
                <p className="font-bold text-primary">2. 24-Hour Edit Restriction</p>
                <p className="text-foreground leading-relaxed font-normal">
                  To ensure pricing consistency and prevent listing churn,{" "}
                  <strong>you can only edit this listing and its packages once every 24 hours</strong>
                  . Further modifications will unlock 24 hours from submission.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Modal Actions */}
        <div className="p-4 sm:p-5 bg-muted/30 border-t border-border flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel & Review Again
          </button>
          <button
            type="button"
            onClick={handleConfirmAction}
            disabled={isSubmitting}
            className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-primary-foreground font-bold text-xs shadow-md transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
                <span>Submitting for Approval...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4 text-accent" />
                <span>{confirmButtonLabel}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
