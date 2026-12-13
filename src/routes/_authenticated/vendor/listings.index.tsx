import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { getVendorDashboard } from "@/lib/dashboard.functions";
import { updateListingStatus } from "@/lib/vendor.functions";
import { getMyPackages } from "@/lib/packages.functions";
import { VendorShell } from "@/components/VendorShell";
import { usePlatformSettings } from "@/hooks/usePlatformSettings";
import { resolveMediaUrl } from "@/lib/media-url";
import { formatInr, getEditLockStatus, unitLabel } from "@/lib/pricing";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertCircle, Plus, Edit3, Calendar as CalendarIcon, Gift, Loader2, Lock, Pause, Play, RotateCcw, Unlock } from "lucide-react";

export const Route = createFileRoute("/_authenticated/vendor/listings/")({
  component: VendorListingsIndex,
  head: () => ({
    meta: [
      { title: "My listings | Celebratz" },
      { name: "description", content: "Manage your listed venues and services on Celebratz." },
      { property: "og:title", content: "My listings | Celebratz" },
      { property: "og:description", content: "Manage your listed venues and services on Celebratz." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

function VendorListingsIndex() {
  const queryClient = useQueryClient();
  const fetchDashboard = useServerFn(getVendorDashboard);
  const fetchPackages = useServerFn(getMyPackages);
  const setListingStatus = useServerFn(updateListingStatus);

  const { data: dashboardData, isLoading: isDashboardLoading } = useQuery({
    queryKey: ["vendor-dashboard"],
    queryFn: () => fetchDashboard(),
  });

  const { data: packagesData } = useQuery({
    queryKey: ["vendor-packages"],
    queryFn: () => fetchPackages(),
  });
  const { isEditRestrictionEnabled } = usePlatformSettings();

  const [resubmitTarget, setResubmitTarget] = useState<{ id: string; title: string } | null>(null);

  const statusMutation = useMutation({
    mutationFn: (vars: {
      listingId: string;
      status: "draft" | "pending" | "paused";
      fromRejected?: boolean;
    }) => setListingStatus({ data: { listingId: vars.listingId, status: vars.status } }),
    onSuccess: (_, vars) => {
      if (vars.status === "paused") {
        toast.success("Listing paused");
      } else if (vars.status === "pending" && vars.fromRejected) {
        toast.success("Listing resubmitted for admin review");
      } else if (vars.status === "pending") {
        toast.success("Listing resumed — submitted for admin review");
      } else {
        toast.success("Listing status updated");
      }
      setResubmitTarget(null);
      queryClient.invalidateQueries({ queryKey: ["vendor-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["vendor-packages"] });
      queryClient.invalidateQueries({ queryKey: ["listing-edit", vars.listingId] });
      queryClient.invalidateQueries({ queryKey: ["listings"] });
      queryClient.invalidateQueries({ queryKey: ["home"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not update listing status"),
  });

  if (isDashboardLoading) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const listings = dashboardData?.listings ?? [];
  const packages = packagesData?.packages ?? [];

  return (
    <VendorShell>
      <div className="space-y-4">
        {/* Header */}
        <div className="flex justify-between items-center">
          <h2 className="font-serif font-bold text-xl text-foreground">Your Listed Venues & Services</h2>
          <Link
            to="/vendor/listings/new"
            className="px-4 py-2 bg-primary hover:bg-primary-hover text-primary-foreground rounded-xl text-xs font-bold flex items-center gap-1 transition-colors shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Listing</span>
          </Link>
        </div>

        {listings.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground bg-muted/40 rounded-2xl border border-dashed border-border">
            No listings yet. Create your first listing to start receiving customer enquiries!
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {listings.map((listing: any) => {
              // First photo sorted by position
              const sortedMedia = (listing.listing_media ?? [])
                .slice()
                .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0));
              const hasPhotos = sortedMedia.length > 0;
              const coverUrl = sortedMedia[0] ? resolveMediaUrl(sortedMedia[0].storage_path) : null;

              // Count packages including this listing
              const packageCount = packages.filter((pkg: any) =>
                (pkg.package_listings ?? []).some((pl: any) => pl.listing_id === listing.id),
              ).length;

              const areaName = listing.areas?.name || "Pune";
              const categoryName = listing.category?.name || "Service";
              const priceDisplay = formatInr(Number(listing.price_from ?? 0));
              const unitDisplay = unitLabel(listing.price_unit);
              const editLock = getEditLockStatus(
                listing.last_edited_at,
                listing.status,
                isEditRestrictionEnabled,
              );
              const isReapprovalPending =
                listing.status === "pending" && Boolean(listing.last_edited_at);

              return (
                <div
                  key={listing.id}
                  className="bg-card rounded-2xl border border-border p-4 flex flex-col justify-between shadow-xs gap-3"
                >
                  <div className="flex gap-3">
                    {coverUrl ? (
                      <img
                        src={coverUrl}
                        alt=""
                        className="w-24 h-24 rounded-xl object-cover shrink-0 bg-muted"
                      />
                    ) : (
                      <div className="w-24 h-24 rounded-xl bg-muted/70 flex items-center justify-center text-muted-foreground text-[10px] font-semibold shrink-0 text-center px-1">
                        No photo
                      </div>
                    )}

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-1 flex-wrap">
                        <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-muted text-foreground">
                          {categoryName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            isReapprovalPending ? "" : "capitalize "
                          }${
                            listing.status === "live"
                              ? "bg-success-subtle text-success border border-success/30"
                              : listing.status === "pending"
                                ? "bg-warning/15 text-warning border border-warning/30"
                                : listing.status === "rejected"
                                  ? "bg-destructive-subtle text-destructive border border-destructive/30"
                                  : "bg-muted text-muted-foreground border border-border"
                          }`}
                        >
                          {isReapprovalPending ? "Re-approval pending" : listing.status}
                        </span>
                      </div>

                      <h4 className="font-bold text-sm text-foreground truncate">{listing.title}</h4>
                      <p className="text-xs text-muted-foreground">
                        {areaName} &bull; {priceDisplay} {unitDisplay}
                      </p>

                      {isReapprovalPending && (
                        <p className="text-[11px] font-medium text-warning">
                          Hidden from customers until approved by admin.
                        </p>
                      )}

                      {/* 24-Hour Edit Restriction Pill */}
                      {isEditRestrictionEnabled && (
                        <div className="pt-1">
                          {editLock.locked ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-accent-subtle text-accent-dark border border-accent/40">
                              <Lock className="w-2.5 h-2.5 text-accent" />
                              <span>{editLock.label}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-success-subtle text-success border border-success/30">
                              <Unlock className="w-2.5 h-2.5 text-success" />
                              <span>Unlocked (24h window ready)</span>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Rejection notice */}
                  {listing.status === "rejected" && listing.rejection_reason && (
                    <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">Rejection Reason:</span> {listing.rejection_reason}
                      </div>
                    </div>
                  )}

                  {/* Actions Bar */}
                  <div className="pt-2 border-t border-border-subtle flex flex-wrap gap-2.5 items-center justify-between">
                    <div className="flex flex-wrap gap-2.5 items-center">
                      {editLock.locked ? (
                        <button
                          type="button"
                          disabled
                          title={editLock.label}
                          className="text-[11px] font-semibold text-muted-foreground opacity-60 cursor-not-allowed flex items-center gap-1"
                        >
                          <Lock className="w-3 h-3 text-accent" />
                          <span>Edit Listing Details</span>
                        </button>
                      ) : (
                        <Link
                          to="/vendor/listings/$listingId/edit"
                          params={{ listingId: listing.id }}
                          className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3 text-primary" />
                          <span>
                            {listing.status === "rejected" ? "Edit and resubmit" : "Edit Listing Details"}
                          </span>
                        </Link>
                      )}

                      <Link
                        to="/vendor/calendar/$listingId"
                        params={{ listingId: listing.id }}
                        className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <CalendarIcon className="w-3 h-3" />
                        <span>Manage Calendar</span>
                      </Link>

                      <Link
                        to="/vendor/packages"
                        className="text-[11px] font-bold text-accent-dark hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Gift className="w-3 h-3" />
                        <span>Manage Packages ({packageCount})</span>
                      </Link>
                    </div>

                    {/* Pause / Resume / Resubmit Controls */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {listing.status === "rejected" && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={!hasPhotos || statusMutation.isPending}
                            onClick={() => setResubmitTarget({ id: listing.id, title: listing.title })}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors ${
                              hasPhotos
                                ? "bg-primary text-primary-foreground hover:bg-primary-hover cursor-pointer shadow-2xs"
                                : "bg-muted text-muted-foreground opacity-60 cursor-not-allowed border border-border"
                            }`}
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Resubmit for review</span>
                          </button>
                          {!hasPhotos && (
                            <span className="text-[10px] text-muted-foreground">
                              Add at least one photo, use Edit and resubmit
                            </span>
                          )}
                        </div>
                      )}

                      {listing.status === "live" && (
                        <button
                          type="button"
                          disabled={statusMutation.isPending}
                          onClick={() => statusMutation.mutate({ listingId: listing.id, status: "paused" })}
                          className="px-2.5 py-1 rounded-lg border border-border text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors flex items-center gap-1 cursor-pointer"
                        >
                          <Pause className="w-3 h-3" />
                          <span>Pause</span>
                        </button>
                      )}

                      {listing.status === "paused" && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={statusMutation.isPending}
                            onClick={() => statusMutation.mutate({ listingId: listing.id, status: "pending" })}
                            className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground text-[11px] font-bold hover:bg-primary-hover transition-colors flex items-center gap-1 cursor-pointer shadow-2xs"
                          >
                            <Play className="w-3 h-3" />
                            <span>Resume</span>
                          </button>
                          <span className="text-[10px] text-muted-foreground">
                            (Re-queues for admin review)
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <AlertDialog
        open={Boolean(resubmitTarget)}
        onOpenChange={(open) => {
          if (!open && !statusMutation.isPending) setResubmitTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Resubmit listing for admin review?</AlertDialogTitle>
            <AlertDialogDescription>
              {resubmitTarget ? `"${resubmitTarget.title}"` : "This listing"} will be sent for admin review as is, without changes. It will stay hidden from customers until approved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={statusMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={statusMutation.isPending || !resubmitTarget}
              onClick={(e) => {
                e.preventDefault();
                if (!resubmitTarget) return;
                statusMutation.mutate({
                  listingId: resubmitTarget.id,
                  status: "pending",
                  fromRejected: true,
                });
              }}
            >
              {statusMutation.isPending ? "Resubmitting..." : "Resubmit for review"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </VendorShell>
  );
}
