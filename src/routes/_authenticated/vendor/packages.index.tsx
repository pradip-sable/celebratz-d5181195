import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  getMyPackages,
  setMyPackageStatus,
} from "@/lib/packages.functions";
import {
  activeTiers,
  computePackagePrice,
  effectiveListingPrice,
  formatInr,
  getEditLockStatus,
  tierCount,
  unitLabel,
} from "@/lib/pricing";
import { Button } from "@/components/ui/button";
import { VendorShell } from "@/components/VendorShell";
import { usePlatformSettings } from "@/hooks/usePlatformSettings";
import {
  Layers,
  Plus,
  Loader2,
  AlertCircle,
  PauseCircle,
  PlayCircle,
  ExternalLink,
  Edit3,
  Gift,
  Lock,
  Unlock,
  CheckCircle2,
} from "lucide-react";

type MyPackagesData = Awaited<ReturnType<typeof getMyPackages>>;
type VendorPackage = MyPackagesData["packages"][number];
type VendorLiveListing = MyPackagesData["liveListings"][number];
type VendorListing = MyPackagesData["vendorListings"][number];

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string"
  ) {
    return (error as { message: string }).message;
  }
  return fallback;
}

export const Route = createFileRoute("/_authenticated/vendor/packages/")({
  component: VendorPackagesIndex,
  head: () => ({
    meta: [
      { title: "My Packages | Celebratz" },
      { name: "description", content: "Manage your multi-service celebration packages on Celebratz." },
      { property: "og:title", content: "My Packages | Celebratz" },
      { property: "og:description", content: "Manage your multi-service celebration packages on Celebratz." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

function VendorPackagesIndex() {
  const queryClient = useQueryClient();
  const fetchPackages = useServerFn(getMyPackages);
  const updateStatus = useServerFn(setMyPackageStatus);
  const [packagesSubTab, setPackagesSubTab] = useState<"combos" | "tiers">("combos");
  const { isEditRestrictionEnabled } = usePlatformSettings();

  const { data, isLoading } = useQuery({
    queryKey: ["vendor-packages"],
    queryFn: () => fetchPackages(),
  });

  const statusMutation = useMutation({
    mutationFn: (vars: { packageId: string; status: "draft" | "pending" | "paused" }) =>
      updateStatus({ data: vars }),
    onSuccess: (_, vars) => {
      const label =
        vars.status === "paused"
          ? "Package paused"
          : vars.status === "pending"
          ? "Package submitted for review"
          : "Status updated";
      toast.success(label);
      queryClient.invalidateQueries({ queryKey: ["vendor-packages"] });
    },
    onError: (e: unknown) => toast.error(getErrorMessage(e, "Could not update package status")),
  });

  const packages: VendorPackage[] = data?.packages ?? [];
  const liveListings: VendorLiveListing[] = data?.liveListings ?? [];
  const vendorListings: VendorListing[] = data?.vendorListings ?? [];

  const intraListingTierCount = useMemo(
    () => vendorListings.reduce((sum, listing) => sum + tierCount(listing), 0),
    [vendorListings],
  );

  if (isLoading) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const canCreate = liveListings.length >= 2;

  const liveCount = packages.filter((p) => p.status === "live").length;
  const pendingCount = packages.filter((p) => p.status === "pending").length;
  const pausedCount = packages.filter((p) => p.status === "paused").length;

  return (
    <VendorShell>
      <div className="space-y-6">
        {/* Sub-Tab Navigation */}
        <div className="flex border-b border-border text-xs font-bold gap-6 overflow-x-auto">
          <button
            type="button"
            onClick={() => setPackagesSubTab("combos")}
            className={`pb-3 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              packagesSubTab === "combos"
                ? "border-b-2 border-primary text-primary-dark font-extrabold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Layers className="w-4 h-4 text-accent shrink-0" />
            <span>Multi-Service Combo Packages ({packages.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setPackagesSubTab("tiers")}
            className={`pb-3 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              packagesSubTab === "tiers"
                ? "border-b-2 border-primary text-primary-dark font-extrabold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Gift className="w-4 h-4 text-primary shrink-0" />
            <span>Intra-Listing Tier Packages ({intraListingTierCount})</span>
          </button>
        </div>

        {packagesSubTab === "combos" && (
          <>
            {/* Header Row */}
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-serif text-2xl font-bold">My Packages</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Multi-service bundles offering seamless celebration solutions across Pune.
                </p>
              </div>

              <div className="flex flex-col items-end gap-1.5">
                {canCreate ? (
                  <Button asChild className="rounded-xl font-bold">
                    <Link to="/vendor/packages/new">
                      <Plus className="mr-1.5 h-4 w-4" /> Create Package
                    </Link>
                  </Button>
                ) : (
                  <Button disabled className="rounded-xl opacity-60 cursor-not-allowed">
                    <Plus className="mr-1.5 h-4 w-4" /> Create Package
                  </Button>
                )}

                {!canCreate && (
                  <span className="text-[11px] text-muted-foreground">
                    Requires min. 2 live listings (currently {liveListings.length})
                  </span>
                )}
              </div>
            </div>

            {/* Stats Summary */}
            <div className="mt-8 grid gap-4 grid-cols-2 sm:grid-cols-4">
              <StatCard label="Total Packages" value={packages.length} />
              <StatCard label="Live Packages" value={liveCount} highlight="success" />
              <StatCard label="Pending Review" value={pendingCount} highlight="warning" />
              <StatCard label="Paused" value={pausedCount} />
            </div>

            {/* Packages List */}
            <section className="mt-10 space-y-4">
              {packages.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-border p-10 text-center bg-card">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                    <Layers className="h-6 w-6" />
                  </div>
                  <h3 className="mt-4 font-serif text-lg font-bold">No packages yet</h3>
                  <p className="mt-1 text-sm text-muted-foreground max-w-md mx-auto">
                    Bundle your banquet hall, catering, decor, or photography into an attractive all-in-one
                    package for event hosts.
                  </p>
                  {canCreate ? (
                    <Button asChild className="mt-6 rounded-xl font-bold">
                      <Link to="/vendor/packages/new">
                        <Plus className="mr-1.5 h-4 w-4" /> Create First Package
                      </Link>
                    </Button>
                  ) : (
                    <p className="mt-4 text-xs font-semibold text-accent">
                      Publish at least 2 active listings to unlock package bundling.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {packages.map((pkg) => {
                    const discountType =
                      pkg.discount_type === "percentage" ? "percentage" : "fixed_amount";
                    const price = computePackagePrice(pkg.components, discountType, pkg.discount_value);
                    const isLive = pkg.status === "live";
                    const isPaused = pkg.status === "paused";
                    const isRejected = pkg.status === "rejected";
                    const editLock = getEditLockStatus(
                      pkg.last_edited_at,
                      pkg.status,
                      isEditRestrictionEnabled,
                    );

                    return (
                      <div
                        key={pkg.id}
                        className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs transition hover:border-border space-y-4"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          <div className="flex items-start gap-4">
                            {/* Thumbnail */}
                            <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-xl overflow-hidden bg-muted border border-border shrink-0">
                              {pkg.cover_image ? (
                                <img
                                  src={pkg.cover_image}
                                  alt={pkg.name}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="h-full w-full flex items-center justify-center text-muted-foreground">
                                  <Layers className="h-6 w-6" />
                                </div>
                              )}
                            </div>

                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-serif text-base sm:text-lg font-bold leading-tight">
                                  {pkg.name}
                                </h3>
                                <StatusBadge status={pkg.status} />
                              </div>

                              {pkg.description && (
                                <p className="text-xs text-muted-foreground line-clamp-2 max-w-xl">
                                  {pkg.description}
                                </p>
                              )}

                              {/* Components tag line */}
                              <div className="flex items-center gap-1.5 text-xs text-muted-foreground pt-1">
                                <Gift className="h-3.5 w-3.5 text-primary shrink-0" />
                                <span className="font-medium text-foreground">Bundled Services:</span>
                                <span className="line-clamp-1">
                                  {(pkg.components ?? [])
                                    .map((c) => c.categories?.name ?? c.title)
                                    .filter(Boolean)
                                    .join(" + ")}
                                </span>
                              </div>

                              {editLock.locked && (
                                <div className="pt-1">
                                  <span className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent-subtle px-2.5 py-0.5 text-[10px] font-bold text-accent-dark">
                                    <Lock className="h-2.5 w-2.5 text-accent" />
                                    <span>{editLock.label}</span>
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Price Block */}
                          <div className="sm:text-right shrink-0">
                            <div className="text-xs text-muted-foreground line-through font-semibold">
                              {formatInr(price.base)}
                            </div>
                            <div className="font-serif text-lg sm:text-xl font-bold text-foreground">
                              {formatInr(price.total)}
                            </div>
                            <div className="text-[11px] font-semibold text-success">
                              Save {formatInr(price.discount)} (
                              {discountType === "percentage"
                                ? `${pkg.discount_value}%`
                                : `${price.base > 0 ? Math.round((price.discount / price.base) * 100) : 0}%`}{" "}
                              OFF)
                            </div>
                          </div>
                        </div>

                        {/* Rejection notice */}
                        {isRejected && pkg.rejection_reason && (
                          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive flex items-start gap-2">
                            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                            <div>
                              <span className="font-bold">Rejection Reason:</span> {pkg.rejection_reason}
                            </div>
                          </div>
                        )}

                        {/* Actions Row */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border/60">
                          <span className="text-[11px] text-muted-foreground">
                            Created on{" "}
                            {new Date(pkg.created_at).toLocaleDateString("en-IN", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </span>

                          <div className="flex flex-wrap items-center gap-2">
                            {/* View live public page */}
                            {isLive && pkg.slug && (
                              <Button asChild variant="ghost" size="sm" className="rounded-xl text-xs">
                                <Link to="/packages/$slug" params={{ slug: pkg.slug }} target="_blank">
                                  <ExternalLink className="mr-1.5 h-3.5 w-3.5" /> View Live
                                </Link>
                              </Button>
                            )}

                            {/* Pause / Resume action */}
                            {isLive && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={statusMutation.isPending}
                                onClick={() => statusMutation.mutate({ packageId: pkg.id, status: "paused" })}
                                className="rounded-xl text-xs"
                              >
                                <PauseCircle className="mr-1.5 h-3.5 w-3.5" /> Pause
                              </Button>
                            )}

                            {isPaused && (
                              <div className="flex items-center gap-1.5">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={statusMutation.isPending}
                                  onClick={() => statusMutation.mutate({ packageId: pkg.id, status: "pending" })}
                                  className="rounded-xl text-xs"
                                >
                                  <PlayCircle className="mr-1.5 h-3.5 w-3.5" /> Resume
                                </Button>
                                <span className="text-[10px] text-muted-foreground">
                                  (Re-queues for admin review)
                                </span>
                              </div>
                            )}

                            {/* Edit action */}
                            {editLock.locked ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled
                                title={editLock.label}
                                className="rounded-xl text-xs font-semibold opacity-50 cursor-not-allowed"
                              >
                                <Lock className="mr-1.5 h-3.5 w-3.5 text-accent" /> Edit
                              </Button>
                            ) : (
                              <Button asChild variant="outline" size="sm" className="rounded-xl text-xs font-semibold">
                                <Link to="/vendor/packages/$id/edit" params={{ id: pkg.id }}>
                                  <Edit3 className="mr-1.5 h-3.5 w-3.5" /> Edit
                                </Link>
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {packagesSubTab === "tiers" && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
              Add 1 or more pricing tiers per listing so customers see clear package options. Even if you have just 1 listing, you can add and manage tiers for it here.
            </div>

            {vendorListings.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-border p-10 text-center bg-card">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                  <Gift className="h-6 w-6" />
                </div>
                <h3 className="mt-4 font-serif text-lg font-bold">No listings yet</h3>
                <p className="mt-1 text-sm text-muted-foreground max-w-md mx-auto">
                  Create a listing first to configure intra-listing pricing tiers (1 or more tiers per listing).
                </p>
                <Button asChild className="mt-6 rounded-xl font-bold">
                  <Link to="/vendor/listings/new">
                    <Plus className="mr-1.5 h-4 w-4" /> Create Listing
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="space-y-5">
                {vendorListings.map((listing) => {
                  const tiers = activeTiers(listing.listing_tiers);
                  const hasTiers = tiers.length >= 1;
                  const isLiveListing = listing.status === "live";
                  const isRejectedListing = listing.status === "rejected";
                  const editLock = getEditLockStatus(
                    listing.last_edited_at,
                    listing.status,
                    isEditRestrictionEnabled,
                  );
                  const basePrice = effectiveListingPrice(listing);
                  const unitText = listing.price_unit ? unitLabel(listing.price_unit) : "";

                  return (
                    <div
                      key={listing.id}
                      className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {listing.categories?.name && (
                              <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-muted text-foreground">
                                {listing.categories.name}
                              </span>
                            )}
                            <StatusBadge status={listing.status} pendingLabel="Pending approval" />
                            {isEditRestrictionEnabled &&
                              (editLock.locked ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-accent-subtle text-accent-dark border border-accent/40">
                                  <Lock className="w-2.5 h-2.5 text-accent" />
                                  <span>{editLock.label}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-success-subtle text-success border border-success/30">
                                  <Unlock className="w-2.5 h-2.5 text-success" />
                                  <span>Unlocked (24h window ready)</span>
                                </span>
                              ))}
                          </div>

                          <h3 className="font-serif text-base sm:text-lg font-bold text-foreground break-words">
                            {listing.title}
                          </h3>

                          <p className="text-xs text-muted-foreground">
                            Starting from{" "}
                            <strong className="text-foreground">
                              {formatInr(basePrice)}
                              {basePrice != null && unitText ? ` ${unitText}` : ""}
                            </strong>
                          </p>
                        </div>

                        <div className="shrink-0">
                          {editLock.locked ? (
                            <button
                              type="button"
                              disabled
                              title={editLock.label}
                              className="text-[11px] font-semibold text-muted-foreground opacity-60 cursor-not-allowed flex items-center gap-1"
                            >
                              <Lock className="w-3 h-3 text-accent" />
                              <span>Manage tiers</span>
                            </button>
                          ) : (
                            <Link
                              to="/vendor/listings/$listingId/edit"
                              params={{ listingId: listing.id }}
                              className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3 text-primary" />
                              <span>{isRejectedListing ? "Fix and resubmit" : "Manage tiers"}</span>
                            </Link>
                          )}
                        </div>
                      </div>

                      {isRejectedListing && (
                        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive flex items-start gap-2">
                          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                          <div>
                            <span className="font-bold">Rejection Reason:</span>{" "}
                            {listing.rejection_reason ||
                              "Listing was rejected by admin. Update details and resubmit for review."}
                          </div>
                        </div>
                      )}

                      {!isLiveListing && !isRejectedListing && hasTiers && (
                        <div className="rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs font-medium text-warning">
                          Tiers become visible to customers after admin approval.
                        </div>
                      )}

                      {hasTiers ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          {tiers.map((tier) => (
                            <div
                              key={tier.id}
                              className="rounded-2xl border border-border bg-muted/30 p-4 flex flex-col justify-between space-y-3"
                            >
                              <div className="space-y-2.5">
                                <h4 className="font-serif font-bold text-base text-foreground break-words">
                                  {tier.name}
                                </h4>

                                <div className="font-serif font-extrabold text-xl text-primary-dark">
                                  {formatInr(tier.price)}
                                  {tier.price != null && unitText && (
                                    <span className="text-xs font-normal text-muted-foreground font-sans ml-1">
                                      {unitText}
                                    </span>
                                  )}
                                </div>

                                {tier.description && (
                                  <p className="text-xs text-muted-foreground leading-relaxed break-words">
                                    {tier.description}
                                  </p>
                                )}

                                {Array.isArray(tier.features) && tier.features.length > 0 && (
                                  <div className="space-y-1.5 pt-2 border-t border-border-subtle">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                                      Included Features:
                                    </span>
                                    <ul className="space-y-1 text-xs text-foreground">
                                      {tier.features.map((feat, fIdx) => (
                                        <li key={`${tier.id}_f_${fIdx}`} className="flex items-start gap-1.5 min-w-0">
                                          <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" />
                                          <span className="min-w-0 break-words">{feat}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-dashed border-border bg-muted/30 p-5 flex flex-wrap items-center justify-between gap-3">
                          <span className="text-xs text-muted-foreground font-medium">
                            {isRejectedListing
                              ? "Flat pricing, no tiers — update details and resubmit for review"
                              : isLiveListing
                                ? "Flat pricing, no tiers"
                                : "Flat pricing, no tiers — tiers added here become visible to customers after admin approval"}
                          </span>
                          {editLock.locked ? (
                            <button
                              type="button"
                              disabled
                              title={editLock.label}
                              className="text-[11px] font-semibold text-muted-foreground opacity-60 cursor-not-allowed flex items-center gap-1"
                            >
                              <Lock className="w-3 h-3 text-accent" />
                              <span>Add tiers</span>
                            </button>
                          ) : (
                            <Link
                              to="/vendor/listings/$listingId/edit"
                              params={{ listingId: listing.id }}
                              className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3 text-primary" />
                              <span>{isRejectedListing ? "Fix and resubmit" : "Add tiers"}</span>
                            </Link>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </VendorShell>
  );
}

function StatCard({
  label,
  value,
  highlight,
}: {
  label: string;
  value: number;
  highlight?: "success" | "warning";
}) {
  return (
    <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-xs">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p
        className={`mt-1 font-serif text-2xl font-bold ${
          highlight === "success"
            ? "text-success"
            : highlight === "warning"
            ? "text-warning"
            : "text-foreground"
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function StatusBadge({
  status,
  pendingLabel = "Pending Review",
}: {
  status: string;
  pendingLabel?: string;
}) {
  switch (status) {
    case "live":
      return (
        <span className="rounded-full bg-success/10 px-2.5 py-0.5 text-[11px] font-bold text-success border border-success/20">
          Live
        </span>
      );
    case "pending":
      return (
        <span className="rounded-full bg-warning/10 px-2.5 py-0.5 text-[11px] font-bold text-warning border border-warning/20">
          {pendingLabel}
        </span>
      );
    case "paused":
      return (
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground border border-border">
          Paused
        </span>
      );
    case "draft":
      return (
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground border border-border">
          Draft
        </span>
      );
    case "rejected":
      return (
        <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-[11px] font-bold text-destructive border border-destructive/20">
          Rejected
        </span>
      );
    default:
      return (
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground capitalize">
          {status}
        </span>
      );
  }
}
