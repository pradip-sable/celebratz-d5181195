import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import {
  getAdminOverview,
  setListingFeatured,
  setListingStatusAdmin,
  setPackageStatusAdmin,
  setReviewStatus,
  setVendorStatus,
} from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Clock,
  ExternalLink,
  FolderTree,
  Inbox,
  Loader2,
  Package,
  ShieldAlert,
  Star,
} from "lucide-react";
import { BrandName } from "@/components/BrandName";
import { useModalScrollLock } from "@/hooks/useModalScrollLock";
import { computePackagePrice, formatInr, unitLabel } from "@/lib/pricing";

export const Route = createFileRoute("/_authenticated/admin")({
  component: AdminPanel,
  head: () => ({
    meta: [
      { title: "Admin panel | Celebratz" },
      { name: "description", content: "Approve vendors, moderate listings and reviews across Celebratz." },
      { property: "og:title", content: "Admin panel | Celebratz" },
      { property: "og:description", content: "Approve vendors, moderate listings and reviews across Celebratz." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

function AdminPanel() {
  const queryClient = useQueryClient();
  const fetchOverview = useServerFn(getAdminOverview);
  const vendorStatus = useServerFn(setVendorStatus);
  const listingStatus = useServerFn(setListingStatusAdmin);
  const listingFeatured = useServerFn(setListingFeatured);
  const packageStatus = useServerFn(setPackageStatusAdmin);
  const reviewStatus = useServerFn(setReviewStatus);

  const [activeTab, setActiveTab] = useState<
    "approvals" | "packages" | "all_listings" | "requests" | "reviews" | "categories"
  >("approvals");
  const [rejectModalData, setRejectModalData] = useState<{
    kind: "package" | "listing";
    id: string;
    title: string;
  } | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");

  useModalScrollLock(Boolean(rejectModalData), () => setRejectModalData(null));

  const { data, isLoading, error } = useQuery({ queryKey: ["admin-overview"], queryFn: () => fetchOverview() });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
  const onError = (e: any) => toast.error(e?.message ?? "Action failed");

  const vendorMutation = useMutation({
    mutationFn: (vars: { vendorId: string; status: "approved" | "rejected" }) => vendorStatus({ data: vars }),
    onSuccess: () => {
      toast.success("Vendor updated");
      invalidate();
    },
    onError,
  });
  const listingMutation = useMutation({
    mutationFn: (vars: { listingId: string; status: "live" | "rejected" | "paused"; reason?: string }) =>
      listingStatus({ data: vars }),
    onSuccess: () => {
      toast.success("Listing updated");
      invalidate();
      setRejectModalData(null);
      setRejectionReason("");
    },
    onError,
  });
  const featuredMutation = useMutation({
    mutationFn: (vars: { listingId: string; isFeatured: boolean }) => listingFeatured({ data: vars }),
    onSuccess: () => {
      toast.success("Featured status updated");
      invalidate();
    },
    onError,
  });
  const packageMutation = useMutation({
    mutationFn: (vars: { packageId: string; status: "live" | "rejected" | "paused"; reason?: string }) =>
      packageStatus({ data: vars }),
    onSuccess: () => {
      toast.success("Package updated");
      invalidate();
      setRejectModalData(null);
      setRejectionReason("");
    },
    onError,
  });
  const reviewMutation = useMutation({
    mutationFn: (vars: { reviewId: string; status: "approved" | "rejected" }) => reviewStatus({ data: vars }),
    onSuccess: () => {
      toast.success("Review updated");
      invalidate();
    },
    onError,
  });

  const handleConfirmRejection = () => {
    if (!rejectModalData) return;
    const reason = rejectionReason.trim() || "Submission does not meet quality and verification standards.";
    if (rejectModalData.kind === "listing") {
      listingMutation.mutate({
        listingId: rejectModalData.id,
        status: "rejected",
        reason,
      });
    } else {
      packageMutation.mutate({
        packageId: rejectModalData.id,
        status: "rejected",
        reason,
      });
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-muted-foreground" />
        <h1 className="mt-4 font-serif text-xl font-semibold">Admins only</h1>
        <p className="mt-2 text-sm text-muted-foreground">This area is restricted to Celebratz administrators.</p>
      </div>
    );
  }

  const allVendors = data?.vendors ?? [];
  const allListings = data?.listings ?? [];
  const allPackages = data?.packages ?? [];
  const allRequests = data?.requests ?? [];
  const allReviews = data?.reviews ?? [];
  const allCategories = data?.categories ?? [];

  const pendingVendors = allVendors.filter((v: any) => v.status === "pending");
  const pendingListings = allListings.filter((l: any) => l.status === "pending");
  const pendingPackages = allPackages.filter((p: any) => p.status === "pending");
  const pendingReviews = allReviews.filter((r: any) => r.status === "pending");

  const totalPendingQueueCount =
    pendingVendors.length + pendingListings.length + pendingPackages.length + pendingReviews.length;

  const isRejecting = listingMutation.isPending || packageMutation.isPending;

  const tabs: {
    key: typeof activeTab;
    label: string;
    count: number;
    icon: React.ReactNode;
  }[] = [
    { key: "approvals", label: "Approvals", count: totalPendingQueueCount, icon: <Clock className="w-3.5 h-3.5 text-warning" /> },
    { key: "packages", label: "Packages", count: allPackages.length, icon: <Package className="w-3.5 h-3.5 text-accent" /> },
    { key: "all_listings", label: "All Listings", count: allListings.length, icon: <Building2 className="w-3.5 h-3.5 text-primary" /> },
    { key: "requests", label: "Requests", count: allRequests.length, icon: <Inbox className="w-3.5 h-3.5 text-info" /> },
    { key: "reviews", label: "Reviews", count: allReviews.length, icon: <Star className="w-3.5 h-3.5 text-accent" /> },
    { key: "categories", label: "Categories", count: allCategories.length, icon: <FolderTree className="w-3.5 h-3.5 text-primary" /> },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 pb-24 md:py-12 space-y-6">
      {/* Admin Header */}
      <div className="bg-primary-dark text-surface-dark-foreground rounded-3xl p-6 sm:p-8 shadow-xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-accent text-accent-foreground">
              Platform Admin Console
            </span>
            <span className="text-xs text-accent-light/80">&bull; Pune Operations</span>
          </div>
          <h1 className="font-serif font-bold text-2xl sm:text-3xl text-accent-light flex items-center gap-2 flex-wrap">
            <span className="bg-card px-2.5 py-1.5 rounded-xl inline-flex items-center gap-2 shadow-xs">
              <BrandName size="xl" weight="black" />
            </span>
            <span>Operations &amp; Moderation</span>
          </h1>
          <p className="text-xs sm:text-sm text-accent-light/70 font-light mt-1">
            Moderate multi-service packages, approve vendor accounts, inspect new listings, and audit marketplace activity.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-primary/90 px-4 py-2.5 rounded-2xl border border-primary-light/40 text-xs shadow-inner">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                totalPendingQueueCount > 0 ? "bg-accent animate-ping" : "bg-success"
              }`}
            />
            <span className="font-bold">
              {totalPendingQueueCount === 0
                ? "Queue Clear"
                : `${totalPendingQueueCount} Items Awaiting Review`}
            </span>
          </div>
        </div>
      </div>

      {/* Admin Tabs */}
      <div className="flex flex-wrap gap-2 p-1.5 bg-muted rounded-2xl text-xs font-semibold">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === tab.key
                ? "bg-card text-primary shadow-xs font-bold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.icon}
            <span>
              {tab.label} ({tab.count})
            </span>
          </button>
        ))}
      </div>

      {activeTab === "approvals" && (
        <div className="space-y-10">
          <section>
            <h2 className="font-serif text-xl font-semibold">Vendors pending approval ({pendingVendors.length})</h2>
        <div className="mt-4 space-y-3">
          {pendingVendors.length === 0 && <Empty>No vendors waiting.</Empty>}
          {pendingVendors.map((v: any) => (
            <Card key={v.id}>
              <div>
                <p className="font-medium">{v.business_name}</p>
                <p className="text-sm text-muted-foreground">
                  {v.contact_phone} {v.contact_email ? `• ${v.contact_email}` : ""}
                </p>
                {v.about && <p className="mt-2 text-sm text-muted-foreground">{v.about}</p>}
              </div>
              <div className="flex gap-2">
                <Button size="sm" className="rounded-xl" onClick={() => vendorMutation.mutate({ vendorId: v.id, status: "approved" })}>
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-xl"
                  onClick={() => vendorMutation.mutate({ vendorId: v.id, status: "rejected" })}
                >
                  Reject
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="font-serif text-xl font-semibold">Listings pending review ({pendingListings.length})</h2>
        <div className="mt-4 space-y-3">
          {pendingListings.length === 0 && <Empty>No listings waiting.</Empty>}
          {pendingListings.map((l: any) => (
            <Card key={l.id}>
              <div className="space-y-1.5 flex-1 min-w-0 pr-3">
                <p className="font-medium">{l.title}</p>
                <p className="text-sm text-muted-foreground">
                  {l.vendor?.business_name} • {l.category?.name}
                </p>
                <RejectionNotice label="Previous rejection reason" reason={l.rejection_reason} />
              </div>
              <div className="flex gap-2 shrink-0">
                <Button
                  size="sm"
                  className="rounded-xl"
                  disabled={listingMutation.isPending}
                  onClick={() => listingMutation.mutate({ listingId: l.id, status: "live" })}
                >
                  Publish
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-xl"
                  disabled={listingMutation.isPending}
                  onClick={() => {
                    setRejectModalData({ kind: "listing", id: l.id, title: l.title });
                    setRejectionReason("");
                  }}
                >
                  Reject
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="font-serif text-xl font-semibold">Packages pending review ({pendingPackages.length})</h2>
        <div className="mt-4 space-y-3">
          {pendingPackages.length === 0 && <Empty>No packages waiting.</Empty>}
          {pendingPackages.map((pkg: any) => {
            const price = computePackagePrice(pkg.components, pkg.discount_type, pkg.discount_value);
            return (
              <Card key={pkg.id}>
                <div className="space-y-1.5 flex-1 min-w-0 pr-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-foreground">{pkg.name}</p>
                    <span className="rounded-full bg-warning/10 px-2 py-0.5 text-[10px] font-bold text-warning border border-warning/20 capitalize">
                      Pending
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {pkg.vendor?.business_name} • {pkg.components?.length || 0} services bundled
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-foreground">{formatInr(price.total)}</span>
                    {price.discount > 0 && (
                      <>
                        <span className="line-through text-muted-foreground text-[11px]">{formatInr(price.base)}</span>
                        <span className="text-[11px] font-bold text-success">
                          Save {formatInr(price.discount)} (
                          {pkg.discount_type === "percentage"
                            ? `${pkg.discount_value}%`
                            : `${price.base > 0 ? Math.round((price.discount / price.base) * 100) : 0}%`}{" "}
                          OFF)
                        </span>
                      </>
                    )}
                  </div>
                  <RejectionNotice label="Previous rejection reason" reason={pkg.rejection_reason} />
                  {pkg.components && pkg.components.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {pkg.components.map((c: any) => (
                        <span key={c.id} className="rounded-lg bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                          {c.categories?.name ? `${c.categories.name}: ` : ""}
                          {c.title}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    className="rounded-xl"
                    disabled={packageMutation.isPending}
                    onClick={() => packageMutation.mutate({ packageId: pkg.id, status: "live" })}
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-xl"
                    disabled={packageMutation.isPending}
                    onClick={() => {
                      setRejectModalData({ kind: "package", id: pkg.id, title: pkg.name });
                      setRejectionReason("");
                    }}
                  >
                    Reject
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="font-serif text-xl font-semibold">Reviews to moderate ({pendingReviews.length})</h2>
        <div className="mt-4 space-y-3">
          {pendingReviews.length === 0 && <Empty>No reviews waiting.</Empty>}
          {pendingReviews.map((r: any) => (
            <Card key={r.id}>
              <div>
                <p className="font-medium">
                  {r.rating}★ — {r.listing?.title}
                </p>
                {r.body && <p className="mt-1 text-sm text-muted-foreground">“{r.body}”</p>}
              </div>
              <div className="flex gap-2">
                <Button size="sm" className="rounded-xl" onClick={() => reviewMutation.mutate({ reviewId: r.id, status: "approved" })}>
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-xl"
                  onClick={() => reviewMutation.mutate({ reviewId: r.id, status: "rejected" })}
                >
                  Reject
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </section>
        </div>
      )}

      {activeTab === "all_listings" && (
        <section>
          <h2 className="font-serif text-xl font-semibold">All listings ({allListings.length})</h2>
          <div className="mt-4 space-y-3">
            {allListings.length === 0 && <Empty>No listings found.</Empty>}
            {allListings.map((l: any) => (
              <Card key={l.id}>
                <div className="space-y-1.5 flex-1 min-w-0 pr-3">
                  <p className="font-medium">{l.title}</p>
                  <p className="text-sm capitalize text-muted-foreground">
                    {l.vendor?.business_name} • {l.status}
                  </p>
                  <RejectionNotice
                    label={l.status === "pending" ? "Previous rejection reason" : "Rejection reason"}
                    reason={l.rejection_reason}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={featuredMutation.isPending}
                    onClick={() =>
                      featuredMutation.mutate({ listingId: l.id, isFeatured: !l.is_featured })
                    }
                    className={`rounded-xl px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer border flex items-center gap-1 ${
                      l.is_featured
                        ? "bg-accent text-accent-foreground border-accent shadow-xs"
                        : "bg-muted/60 text-muted-foreground border-border hover:bg-muted"
                    }`}
                    title={l.is_featured ? "Featured on home" : "Set as featured on home"}
                  >
                    <Star className={`h-3 w-3 ${l.is_featured ? "fill-current" : ""}`} />
                    {l.is_featured ? "Featured" : "Set Featured"}
                  </button>
                  {l.status === "live" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-xl"
                      disabled={listingMutation.isPending}
                      onClick={() => listingMutation.mutate({ listingId: l.id, status: "paused" })}
                    >
                      Pause
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {activeTab === "packages" && (
        <section>
          <h2 className="font-serif text-xl font-semibold">All packages ({allPackages.length})</h2>
          <div className="mt-4 space-y-3">
            {allPackages.length === 0 && <Empty>No packages found.</Empty>}
            {allPackages.map((pkg: any) => {
            const price = computePackagePrice(pkg.components, pkg.discount_type, pkg.discount_value);
            return (
              <Card key={pkg.id}>
                <div className="space-y-1.5 flex-1 min-w-0 pr-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{pkg.name}</p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold border capitalize ${
                        pkg.status === "live"
                          ? "bg-success/10 text-success border-success/20"
                          : pkg.status === "pending"
                          ? "bg-warning/10 text-warning border-warning/20"
                          : pkg.status === "rejected"
                          ? "bg-destructive/10 text-destructive border-destructive/20"
                          : "bg-muted text-muted-foreground border-border"
                      }`}
                    >
                      {pkg.status}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {pkg.vendor?.business_name} • {pkg.components?.length || 0} services bundled
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-foreground">{formatInr(price.total)}</span>
                    {price.discount > 0 && (
                      <>
                        <span className="line-through text-muted-foreground text-[11px]">{formatInr(price.base)}</span>
                        <span className="text-[11px] font-bold text-success">
                          Save {formatInr(price.discount)} (
                          {pkg.discount_type === "percentage"
                            ? `${pkg.discount_value}%`
                            : `${price.base > 0 ? Math.round((price.discount / price.base) * 100) : 0}%`}{" "}
                          OFF)
                        </span>
                      </>
                    )}
                  </div>
                  <RejectionNotice label="Rejection reason" reason={pkg.rejection_reason} />
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {pkg.status === "live" && pkg.slug && (
                    <Button asChild size="sm" variant="ghost" className="rounded-xl text-xs">
                      <Link to="/packages/$slug" params={{ slug: pkg.slug }} target="_blank">
                        <ExternalLink className="mr-1 h-3.5 w-3.5" /> View Live
                      </Link>
                    </Button>
                  )}
                  {pkg.status === "live" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-xl"
                      disabled={packageMutation.isPending}
                      onClick={() => packageMutation.mutate({ packageId: pkg.id, status: "paused" })}
                    >
                      Pause
                    </Button>
                  )}
                  {pkg.status === "paused" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-xl"
                      disabled={packageMutation.isPending}
                      onClick={() => packageMutation.mutate({ packageId: pkg.id, status: "live" })}
                    >
                      Resume
                    </Button>
                  )}
                  {pkg.status === "pending" && (
                    <>
                      <Button
                        size="sm"
                        className="rounded-xl"
                        disabled={packageMutation.isPending}
                        onClick={() => packageMutation.mutate({ packageId: pkg.id, status: "live" })}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-xl"
                        disabled={packageMutation.isPending}
                        onClick={() => {
                          setRejectModalData({ kind: "package", id: pkg.id, title: pkg.name });
                          setRejectionReason("");
                        }}
                      >
                        Reject
                      </Button>
                    </>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </section>
      )}

      {activeTab === "requests" && (
        <section>
          <h2 className="font-serif text-xl font-semibold">Recent requests ({allRequests.length})</h2>
          <div className="mt-4 space-y-3">
            {allRequests.length === 0 && <Empty>No recent requests.</Empty>}
            {allRequests.map((r: any) => (
              <Card key={r.id}>
                <div>
                  <p className="font-medium">{r.listing?.title ?? r.package?.name}</p>
                  <p className="text-sm capitalize text-muted-foreground">
                    {String(r.kind).replace("_", " ")} • {r.status} {r.event_date ? `• ${r.event_date}` : ""}
                  </p>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {activeTab === "reviews" && (
        <section>
          <h2 className="font-serif text-xl font-semibold">Verified reviews ({allReviews.length})</h2>
          <div className="mt-4 space-y-3">
            {allReviews.length === 0 && <Empty>No reviews found.</Empty>}
            {allReviews.map((r: any) => (
              <Card key={r.id}>
                <div className="space-y-1 flex-1 min-w-0 pr-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">
                      {r.rating}★ — {r.listing?.title}
                    </p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold border capitalize ${
                        r.status === "approved"
                          ? "bg-success/10 text-success border-success/20"
                          : r.status === "pending"
                            ? "bg-warning/10 text-warning border-warning/20"
                            : "bg-destructive/10 text-destructive border-destructive/20"
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                  {r.body && <p className="text-sm text-muted-foreground">“{r.body}”</p>}
                </div>
                {r.status === "pending" && (
                  <div className="flex gap-2 shrink-0">
                    <Button
                      size="sm"
                      className="rounded-xl"
                      onClick={() => reviewMutation.mutate({ reviewId: r.id, status: "approved" })}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-xl"
                      onClick={() => reviewMutation.mutate({ reviewId: r.id, status: "rejected" })}
                    >
                      Reject
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        </section>
      )}

      {activeTab === "categories" && (
        <section className="space-y-4">
          <div>
            <h2 className="font-serif text-xl font-semibold">Phase 1 Service Categories ({allCategories.length})</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Read-only category definitions and default pricing units.
            </p>
          </div>
          {allCategories.length === 0 ? (
            <Empty>No categories found.</Empty>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {allCategories.map((c: any) => (
                <div key={c.id} className="p-4 bg-card rounded-2xl border border-border space-y-1">
                  <div className="font-bold text-sm text-foreground">{c.name}</div>
                  {c.description && <p className="text-xs text-muted-foreground">{c.description}</p>}
                  <span className="text-[10px] font-bold text-primary block pt-1">
                    Pricing unit: {unitLabel(c.default_pricing_unit) || "—"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Rejection Reason Modal (Packages & Listings) */}
      {rejectModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-surface-dark/60 backdrop-blur-xs">
          <div className="bg-card rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-border animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="font-serif font-bold text-lg text-foreground">
                Reject {rejectModalData.kind === "listing" ? "Listing" : "Package"}
              </h3>
            </div>

            <p className="text-xs text-muted-foreground">
              Please provide feedback for <span className="font-bold text-foreground">"{rejectModalData.title}"</span>. The vendor will receive this note to fix and resubmit.
            </p>

            <div className="space-y-2">
              <label className="text-xs font-bold text-foreground block">Feedback / Reason for Rejection:</label>
              <textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder={
                  rejectModalData.kind === "listing"
                    ? "e.g. Missing venue capacity details, unclear photos, or unverified phone number."
                    : "e.g. Inaccurate pricing calculation, incomplete package inclusions, or phone number unverified."
                }
                rows={3}
                className="w-full p-3 rounded-xl border border-input text-xs text-foreground focus:outline-hidden focus:ring-2 focus:ring-destructive"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <span className="text-[10px] text-muted-foreground block w-full">Quick Preset Reasons:</span>
              {[
                "Missing component breakdown",
                "Discount calculation disparity",
                "Incomplete feature bullets",
                "Unverified vendor contacts",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setRejectionReason(preset)}
                  className="px-2 py-1 bg-muted hover:bg-muted/80 text-[10px] text-foreground rounded-lg cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border/60">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setRejectModalData(null)}
                className="rounded-xl text-xs font-semibold"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={handleConfirmRejection}
                disabled={isRejecting}
                className="rounded-xl text-xs font-bold shadow-xs"
              >
                {isRejecting && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Confirm Rejection
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RejectionNotice({ label, reason }: { label: string; reason?: string | null }) {
  if (!reason) return null;
  return (
    <div className="mt-2 rounded-xl border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive flex items-start gap-1.5">
      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
      <div>
        <span className="font-bold">{label}:</span> {reason}
      </div>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-border/60 bg-card p-4 shadow-sm">
      {children}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-2xl border border-dashed border-border p-6 text-center text-muted-foreground">{children}</p>
  );
}
