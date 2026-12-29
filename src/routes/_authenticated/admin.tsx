import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  getAdminOverview,
  getListingForAdminReview,
  setListingFeatured,
  setListingStatusAdmin,
  setPackageStatusAdmin,
  setReviewStatus,
  setVendorStatus,
} from "@/lib/admin.functions";
import { setEditRestriction } from "@/lib/settings.functions";
import { PLATFORM_SETTINGS_QUERY_KEY, usePlatformSettings } from "@/hooks/usePlatformSettings";
import { Button } from "@/components/ui/button";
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
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FolderTree,
  ImageOff,
  Inbox,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Star,
  Unlock,
  X,
} from "lucide-react";
import { BrandName } from "@/components/BrandName";
import { getDaysAgoText } from "@/components/ListingCard";
import { useModalScrollLock } from "@/hooks/useModalScrollLock";
import { resolveMediaUrl } from "@/lib/media-url";
import { computePackagePrice, formatInr, unitLabel } from "@/lib/pricing";

type AdminListingMedia = {
  id?: string;
  storage_path: string;
  type?: string | null;
  position?: number | null;
  alt_text?: string | null;
};

type AdminListingTier = {
  id: string;
  name: string;
  description?: string | null;
  price: number | null;
  features?: string[] | null;
  sort_order?: number | null;
  is_active?: boolean | null;
};

type AdminOverviewListing = {
  id: string;
  title: string;
  slug?: string | null;
  status: string;
  rejection_reason?: string | null;
  is_featured?: boolean | null;
  price_from?: number | null;
  price_unit?: string | null;
  created_at?: string | null;
  category?: { name: string | null } | null;
  area?: { name: string | null } | null;
  vendor?: { business_name: string | null; contact_phone?: string | null } | null;
  listing_tiers?: AdminListingTier[] | null;
  listing_media?: AdminListingMedia[] | null;
};

type AdminRecentlyEditedListing = {
  id: string;
  title: string;
  slug?: string | null;
  category?: { name: string | null } | null;
  vendor?: { business_name: string | null } | null;
  last_edited_at?: string | null;
};

type AdminListingReview = {
  id: string;
  title: string;
  slug?: string | null;
  description?: string | null;
  status: string;
  rejection_reason?: string | null;
  address?: string | null;
  google_maps_url?: string | null;
  price_from?: number | null;
  price_unit?: string | null;
  is_featured?: boolean | null;
  created_at?: string | null;
  last_edited_at?: string | null;
  category?: { name: string | null; slug?: string | null } | null;
  area?: { name: string | null } | null;
  vendor?: {
    id: string;
    business_name: string | null;
    about?: string | null;
    contact_phone?: string | null;
    contact_email?: string | null;
    status?: string | null;
  } | null;
  listing_attributes?: Array<{ field_key: string; value: unknown }> | null;
  listing_event_types?: Array<{ event_types?: { name: string | null; slug?: string | null } | null }> | null;
  listing_tiers?: AdminListingTier[] | null;
  listing_media?: AdminListingMedia[] | null;
};

function getCoverImageUrl(media?: AdminListingMedia[] | null): string | null {
  if (!media || media.length === 0) return null;
  const sorted = media
    .slice()
    .sort((a, b) => (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER));
  for (const item of sorted) {
    const url = resolveMediaUrl(item.storage_path);
    if (url) return url;
  }
  return null;
}

function getStatusBadgeClasses(status: string): string {
  switch (status) {
    case "live":
      return "bg-success-subtle text-success border-success/30";
    case "pending":
      return "bg-warning/10 text-warning border-warning/20";
    case "rejected":
      return "bg-destructive/10 text-destructive border-destructive/20";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
}

function formatAttributeLabel(fieldKey: string): string {
  return fieldKey
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatAttributeValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    const items = value
      .map((item) => (item === null || item === undefined ? "" : String(item).trim()))
      .filter(Boolean);
    return items.length > 0 ? items.join(", ") : null;
  }
  const str = String(value).trim();
  return str.length > 0 ? str : null;
}

function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return trimmed.startsWith("https://") || trimmed.startsWith("http://");
}

function formatEditDateTimeIn(isoString: string | null | undefined): string | null {
  if (!isoString) return null;
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(parsed);
}

const EDIT_RESTRICTION_SCOPE_TILES = [
  {
    title: "Listing Edits",
    description:
      "Title, price, and tier changes on a live listing need re-approval. Other edits go live right away. The 24-hour lock limits how often any edit can be saved.",
  },
  {
    title: "Service Package Tiers",
    description:
      "Changing tiers on a live listing sends it for re-approval, and saving counts toward the 24-hour edit lock when enabled.",
  },
  {
    title: "Combined Bundles",
    description:
      "Edits to a live bundle return it for re-approval, and saving counts toward the 24-hour edit lock when enabled.",
  },
] as const;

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
  const fetchListingReview = useServerFn(getListingForAdminReview);
  const vendorStatus = useServerFn(setVendorStatus);
  const listingStatus = useServerFn(setListingStatusAdmin);
  const listingFeatured = useServerFn(setListingFeatured);
  const packageStatus = useServerFn(setPackageStatusAdmin);
  const reviewStatus = useServerFn(setReviewStatus);
  const updateEditRestriction = useServerFn(setEditRestriction);

  const [activeTab, setActiveTab] = useState<
    "approvals" | "packages" | "all_listings" | "requests" | "reviews" | "categories" | "platform"
  >("approvals");
  const [rejectModalData, setRejectModalData] = useState<{
    kind: "package" | "listing";
    id: string;
    title: string;
  } | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [reviewListingId, setReviewListingId] = useState<string | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [pendingEditRestriction, setPendingEditRestriction] = useState<boolean | null>(null);

  useModalScrollLock(Boolean(rejectModalData), () => setRejectModalData(null));
  useModalScrollLock(Boolean(reviewListingId), () => {
    if (!rejectModalData) {
      setReviewListingId(null);
    }
  });

  useEffect(() => {
    setActivePhotoIndex(0);
  }, [reviewListingId]);

  const { data, isLoading, error } = useQuery({ queryKey: ["admin-overview"], queryFn: () => fetchOverview() });
  const {
    editRestrictionEnabled,
    isLoaded: isSettingsLoaded,
    isError: isSettingsError,
    isFetching: isSettingsFetching,
    refetch: refetchSettings,
  } = usePlatformSettings();
  const {
    data: reviewListing,
    isLoading: isReviewLoading,
    error: reviewError,
  } = useQuery<AdminListingReview>({
    queryKey: ["admin-listing-review", reviewListingId],
    queryFn: (): Promise<AdminListingReview> =>
      fetchListingReview({ data: { listingId: reviewListingId! } }),
    enabled: Boolean(reviewListingId),
    staleTime: 0,
  });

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
    onSuccess: (_data, vars) => {
      const msg =
        vars.status === "live"
          ? "Listing published"
          : vars.status === "rejected"
            ? "Listing rejected"
            : vars.status === "paused"
              ? "Listing paused"
              : "Listing updated";
      toast.success(msg);
      invalidate();
      queryClient.invalidateQueries({ queryKey: ["admin-listing-review", vars.listingId] });
      queryClient.invalidateQueries({ queryKey: ["admin-listing-review"] });
      setRejectModalData(null);
      setRejectionReason("");
      setReviewListingId(null);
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
    onSuccess: (_data, vars) => {
      const msg =
        vars.status === "live"
          ? "Package published"
          : vars.status === "rejected"
            ? "Package rejected"
            : vars.status === "paused"
              ? "Package paused"
              : "Package updated";
      toast.success(msg);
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
  const editRestrictionMutation = useMutation({
    mutationFn: (enabled: boolean) => updateEditRestriction({ data: { enabled } }),
    onSuccess: (result) => {
      setPendingEditRestriction(null);
      queryClient.setQueryData(PLATFORM_SETTINGS_QUERY_KEY, result);
      queryClient.invalidateQueries({ queryKey: PLATFORM_SETTINGS_QUERY_KEY });
      toast.success(
        result.editRestrictionEnabled
          ? "24-hour vendor edit restriction enabled"
          : "24-hour vendor edit restriction disabled",
      );
    },
    onError: (e: unknown) => {
      setPendingEditRestriction(null);
      const message =
        e instanceof Error && e.message
          ? e.message
          : "Could not update edit restriction setting";
      toast.error(message);
      queryClient.invalidateQueries({ queryKey: PLATFORM_SETTINGS_QUERY_KEY });
    },
  });

  const handleToggleEditRestriction = () => {
    if (!isSettingsLoaded || isSettingsError || editRestrictionMutation.isPending) return;
    setPendingEditRestriction(!editRestrictionEnabled);
  };

  const handleConfirmRejection = () => {
    const reason = rejectionReason.trim();
    if (!rejectModalData || !reason) return;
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
  const allListings: AdminOverviewListing[] = data?.listings ?? [];
  const allPackages = data?.packages ?? [];
  const allRequests = data?.requests ?? [];
  const allReviews = data?.reviews ?? [];
  const allCategories = data?.categories ?? [];
  const recentlyEdited: AdminRecentlyEditedListing[] = data?.recentlyEdited ?? [];

  const pendingVendors = allVendors.filter((v: any) => v.status === "pending");
  const pendingListings = allListings.filter((l) => l.status === "pending");
  const pendingPackages = allPackages.filter((p: any) => p.status === "pending");
  const pendingReviews = allReviews.filter((r: any) => r.status === "pending");

  const totalPendingQueueCount =
    pendingVendors.length + pendingListings.length + pendingPackages.length + pendingReviews.length;

  const isRejecting = listingMutation.isPending || packageMutation.isPending;
  const trimmedRejectionReason = rejectionReason.trim();
  const canConfirmRejection = trimmedRejectionReason.length > 0 && !isRejecting;

  const tabs: {
    key: typeof activeTab;
    label: string;
    count?: number;
    icon: React.ReactNode;
  }[] = [
    { key: "approvals", label: "Approvals", count: totalPendingQueueCount, icon: <Clock className="w-3.5 h-3.5 text-warning" /> },
    { key: "packages", label: "Packages", count: allPackages.length, icon: <Package className="w-3.5 h-3.5 text-accent" /> },
    { key: "all_listings", label: "All Listings", count: allListings.length, icon: <Building2 className="w-3.5 h-3.5 text-primary" /> },
    { key: "requests", label: "Requests", count: allRequests.length, icon: <Inbox className="w-3.5 h-3.5 text-info" /> },
    { key: "reviews", label: "Reviews", count: allReviews.length, icon: <Star className="w-3.5 h-3.5 text-accent" /> },
    { key: "categories", label: "Categories", count: allCategories.length, icon: <FolderTree className="w-3.5 h-3.5 text-primary" /> },
    { key: "platform", label: "Platform", icon: <Settings className="w-3.5 h-3.5 text-primary" /> },
  ];

  const canToggleRestriction =
    isSettingsLoaded && !isSettingsError && !editRestrictionMutation.isPending;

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

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            role="switch"
            aria-checked={isSettingsLoaded && !isSettingsError ? editRestrictionEnabled : undefined}
            disabled={!canToggleRestriction}
            onClick={handleToggleEditRestriction}
            title="Toggle 24-hour vendor edit restriction across all listings, tiers, and combos"
            className={`flex items-center gap-2 px-3.5 py-2.5 rounded-2xl border text-xs font-bold transition-all shadow-inner disabled:opacity-60 disabled:cursor-not-allowed ${
              canToggleRestriction ? "cursor-pointer" : ""
            } ${
              isSettingsLoaded && !isSettingsError && editRestrictionEnabled
                ? "bg-accent text-accent-foreground border-accent-light/50 hover:opacity-95"
                : "bg-primary/90 text-surface-dark-foreground border-primary-light/40 hover:bg-primary"
            }`}
          >
            {!isSettingsLoaded || editRestrictionMutation.isPending ? (
              <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
            ) : isSettingsError ? (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-accent-light" />
            ) : editRestrictionEnabled ? (
              <Lock className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Unlock className="w-3.5 h-3.5 shrink-0 text-accent-light" />
            )}
            <span>
              24h Edit Lock:{" "}
              {!isSettingsLoaded
                ? "..."
                : isSettingsError
                  ? "Error"
                  : editRestrictionEnabled
                    ? "ON"
                    : "OFF"}
            </span>
          </button>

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
              {tab.label}
              {tab.count !== undefined ? ` (${tab.count})` : ""}
            </span>
            {tab.key === "platform" && isSettingsLoaded && !isSettingsError && (
              <span
                className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${
                  editRestrictionEnabled
                    ? "bg-accent-subtle text-accent-dark"
                    : "bg-success-subtle text-success"
                }`}
              >
                {editRestrictionEnabled ? "ON" : "OFF"}
              </span>
            )}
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-xl font-semibold">Listings pending review ({pendingListings.length})</h2>
          <span className="text-xs text-muted-foreground">Verify pricing, photos, location and contact numbers</span>
        </div>
        <div className="mt-4 space-y-4">
          {pendingListings.length === 0 && <Empty>No listings waiting.</Empty>}
          {pendingListings.map((l) => {
            const coverUrl = getCoverImageUrl(l.listing_media);
            const tierCount = (l.listing_tiers ?? []).length;
            const unitText = unitLabel(l.price_unit);
            const areaLabel = l.area?.name ? `${l.area.name}, Pune` : "Pune";

            return (
              <div
                key={l.id}
                className="bg-card rounded-3xl border border-accent/40 p-5 shadow-xs flex flex-col md:flex-row gap-4 items-start md:items-center justify-between"
              >
                <div className="flex gap-4 flex-1 min-w-0">
                  {coverUrl ? (
                    <img
                      src={coverUrl}
                      alt={l.title}
                      className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover shrink-0 border border-border bg-muted"
                    />
                  ) : (
                    <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl shrink-0 border border-border bg-muted flex flex-col items-center justify-center text-muted-foreground text-[10px] font-medium gap-1">
                      <ImageOff className="w-4 h-4" />
                      <span>No photo</span>
                    </div>
                  )}

                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {l.category?.name && (
                        <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-accent-subtle text-accent-dark">
                          {l.category.name}
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground">&bull; {areaLabel}</span>
                      {tierCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-primary-subtle text-primary">
                          {tierCount} Package Tier{tierCount === 1 ? "" : "s"} Attached
                        </span>
                      )}
                    </div>

                    <h4 className="font-bold text-base text-foreground">{l.title}</h4>

                    <p className="text-xs text-muted-foreground">
                      Vendor:{" "}
                      <span className="font-semibold text-foreground">
                        {l.vendor?.business_name || "Unknown vendor"}
                      </span>
                      {l.vendor?.contact_phone ? ` (${l.vendor.contact_phone})` : ""} &bull;{" "}
                      {formatInr(l.price_from)}
                      {unitText ? ` ${unitText}` : ""}
                    </p>

                    <RejectionNotice label="Previously rejected" reason={l.rejection_reason} />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="rounded-xl text-xs font-semibold"
                    onClick={() => setReviewListingId(l.id)}
                  >
                    <Eye className="mr-1.5 h-3.5 w-3.5" />
                    Review details
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="rounded-xl text-xs font-semibold text-destructive border-destructive/30 hover:bg-destructive/10"
                    disabled={listingMutation.isPending}
                    onClick={() => {
                      setRejectModalData({ kind: "listing", id: l.id, title: l.title });
                      setRejectionReason("");
                    }}
                  >
                    Reject
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="rounded-xl text-xs font-bold bg-success hover:bg-success/90 text-success-foreground shadow-xs"
                    disabled={listingMutation.isPending}
                    onClick={() => listingMutation.mutate({ listingId: l.id, status: "live" })}
                  >
                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                    Publish
                  </Button>
                </div>
              </div>
            );
          })}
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
        <div className="space-y-8">
          {recentlyEdited.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-xl font-semibold">
                  Recently edited live listings (last 7 days) ({recentlyEdited.length})
                </h2>
                <span className="text-xs text-muted-foreground">
                  Spot-check non-material updates that went live immediately
                </span>
              </div>
              <div className="space-y-3">
                {recentlyEdited.map((item) => {
                  const relativeTime = getDaysAgoText(item.last_edited_at).text;
                  const exactDateTime = formatEditDateTimeIn(item.last_edited_at);

                  return (
                    <Card key={item.id}>
                      <div className="space-y-1 flex-1 min-w-0 pr-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {item.category?.name && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-accent-subtle text-accent-dark">
                              {item.category.name}
                            </span>
                          )}
                          <span className="text-xs text-muted-foreground">
                            {relativeTime}
                            {exactDateTime ? ` • ${exactDateTime}` : ""}
                          </span>
                        </div>
                        <p className="font-medium break-words">{item.title}</p>
                        <p className="text-xs text-muted-foreground">
                          Vendor: {item.vendor?.business_name || "Unknown vendor"}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {item.slug && (
                          <Button asChild size="sm" variant="ghost" className="rounded-xl text-xs">
                            <Link to="/listing/$slug" params={{ slug: item.slug }} target="_blank">
                              <ExternalLink className="mr-1 h-3.5 w-3.5" /> View listing
                            </Link>
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={listingMutation.isPending}
                          onClick={() => {
                            setRejectModalData({ kind: "listing", id: item.id, title: item.title });
                            setRejectionReason("");
                          }}
                          className="rounded-xl text-xs font-semibold text-destructive border-destructive/30 hover:bg-destructive/10"
                        >
                          Take down
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </section>
          )}

          <section>
            <h2 className="font-serif text-xl font-semibold">All listings ({allListings.length})</h2>
            <div className="mt-4 space-y-3">
            {allListings.length === 0 && <Empty>No listings found.</Empty>}
            {allListings.map((l) => (
              <Card key={l.id}>
                <div className="space-y-1.5 flex-1 min-w-0 pr-3">
                  <p className="font-medium">{l.title}</p>
                  <p className="text-sm capitalize text-muted-foreground">
                    {l.vendor?.business_name} • {l.status}
                  </p>
                  <RejectionNotice
                    label={l.status === "pending" ? "Previously rejected" : "Rejection reason"}
                    reason={l.rejection_reason}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="rounded-xl text-xs font-semibold"
                    onClick={() => setReviewListingId(l.id)}
                  >
                    <Eye className="mr-1.5 h-3.5 w-3.5" />
                    Review details
                  </Button>
                  {(l.status === "live" || Boolean(l.is_featured)) && (
                    <button
                      type="button"
                      disabled={featuredMutation.isPending}
                      onClick={() =>
                        featuredMutation.mutate({
                          listingId: l.id,
                          isFeatured: l.status === "live" ? !l.is_featured : false,
                        })
                      }
                      className={`rounded-xl px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer border flex items-center gap-1 ${
                        l.is_featured
                          ? "bg-accent text-accent-foreground border-accent shadow-xs"
                          : "bg-muted/60 text-muted-foreground border-border hover:bg-muted"
                      }`}
                      title={
                        l.status !== "live"
                          ? "Remove featured status from this non-live listing"
                          : l.is_featured
                            ? "Featured on home"
                            : "Set as featured on home"
                      }
                    >
                      <Star className={`h-3 w-3 ${l.is_featured ? "fill-current" : ""}`} />
                      {l.is_featured ? "Featured" : "Set Featured"}
                    </button>
                  )}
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
        </div>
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

      {activeTab === "platform" && (
        <section className="space-y-6">
          <div>
            <h2 className="font-serif font-bold text-xl text-foreground flex items-center gap-2">
              <Settings className="w-5 h-5 text-primary" />
              <span>Platform Policies &amp; Moderation Controls</span>
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Configure marketplace governance rules in real time. Changes apply immediately to all vendor dashboards.
            </p>
          </div>

          {isSettingsError && (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  Could not load current platform settings. Toggling is disabled to avoid overwriting an unknown state.
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isSettingsFetching}
                onClick={() => refetchSettings()}
                className="rounded-xl text-xs"
              >
                <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isSettingsFetching ? "animate-spin" : ""}`} />
                Retry
              </Button>
            </div>
          )}

          {/* 24-Hour Edit Restriction Policy Card */}
          <div className="bg-card rounded-3xl border border-border p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-border-subtle">
              <div className="flex items-start gap-3.5">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                    !isSettingsLoaded
                      ? "bg-muted text-muted-foreground border-border"
                      : editRestrictionEnabled
                        ? "bg-accent-subtle text-accent-dark border-accent/40"
                        : "bg-success-subtle text-success border-success/30"
                  }`}
                >
                  {!isSettingsLoaded ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : editRestrictionEnabled ? (
                    <Lock className="w-5 h-5" />
                  ) : (
                    <Unlock className="w-5 h-5" />
                  )}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-serif font-bold text-lg text-foreground">
                      24-Hour Vendor Edit Restriction
                    </h3>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${
                        !isSettingsLoaded
                          ? "bg-muted text-muted-foreground border-border"
                          : editRestrictionEnabled
                            ? "bg-accent-subtle text-accent-dark border-accent/40"
                            : "bg-success-subtle text-success border-success/30"
                      }`}
                    >
                      {!isSettingsLoaded
                        ? "Loading..."
                        : editRestrictionEnabled
                          ? "Enabled (Enforced)"
                          : "Disabled (Open Editing)"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground max-w-2xl leading-relaxed">
                    When enabled, vendors can save any edit to a listing, its tiers, or a combo bundle only once every 24 hours. Disable this to remove the cooldown between saves.
                  </p>
                </div>
              </div>

              {/* Accessible Switch Control */}
              <div className="flex items-center gap-3 shrink-0 self-start sm:self-center">
                <span className="text-xs font-bold text-foreground">
                  {!isSettingsLoaded ? "Loading..." : editRestrictionEnabled ? "Enabled" : "Disabled"}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isSettingsLoaded && !isSettingsError ? editRestrictionEnabled : undefined}
                  aria-label="Enable or disable 24-hour vendor edit restriction"
                  disabled={!canToggleRestriction}
                  onClick={handleToggleEditRestriction}
                  className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors focus:outline-hidden focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed ${
                    canToggleRestriction ? "cursor-pointer" : ""
                  } ${
                    isSettingsLoaded && !isSettingsError && editRestrictionEnabled
                      ? "bg-primary"
                      : "bg-muted-foreground/40"
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-card shadow-sm transition-transform ${
                      isSettingsLoaded && !isSettingsError && editRestrictionEnabled
                        ? "translate-x-6"
                        : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Scope & Impact Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {EDIT_RESTRICTION_SCOPE_TILES.map((tile) => (
                <div key={tile.title} className="p-4 rounded-2xl bg-muted/40 border border-border space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">{tile.title}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        !isSettingsLoaded
                          ? "bg-muted text-muted-foreground"
                          : editRestrictionEnabled
                            ? "bg-accent-subtle text-accent-dark"
                            : "bg-success-subtle text-success"
                      }`}
                    >
                      {!isSettingsLoaded ? "..." : editRestrictionEnabled ? "24h Lock" : "Unrestricted"}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">{tile.description}</p>
                </div>
              ))}
            </div>

            {/* Status Footer */}
            <div className="p-4 rounded-2xl bg-primary-subtle/60 border border-primary/20 flex items-start gap-2.5 text-xs">
              <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <p className="text-foreground leading-relaxed">
                <strong>Note:</strong> Re-approval rules always stay on regardless of this toggle: price, title, and tier changes on a live listing return it to review, while other edits go live immediately. Rejected items are always exempt so vendors can fix and resubmit right away.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Listing Review Modal */}
      {reviewListingId && (
        <ListingReviewModal
          listing={reviewListing}
          isLoading={isReviewLoading}
          error={reviewError}
          activePhotoIndex={activePhotoIndex}
          onSelectPhoto={setActivePhotoIndex}
          isMutating={listingMutation.isPending}
          onClose={() => setReviewListingId(null)}
          onPublish={() => {
            if (!reviewListing) return;
            listingMutation.mutate({ listingId: reviewListing.id, status: "live" });
          }}
          onReject={() => {
            if (!reviewListing) return;
            setRejectModalData({ kind: "listing", id: reviewListing.id, title: reviewListing.title });
            setRejectionReason("");
          }}
        />
      )}

      {/* Rejection Reason Modal (Packages & Listings) */}
      {rejectModalData && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-surface-dark/60 backdrop-blur-xs">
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
              <label className="text-xs font-bold text-foreground block">
                Feedback / Reason for Rejection:
              </label>
              <textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                required
                placeholder={
                  rejectModalData.kind === "listing"
                    ? "e.g. Missing venue capacity details, unclear photos, or unverified phone number."
                    : "e.g. Inaccurate pricing calculation, incomplete package inclusions, or phone number unverified."
                }
                rows={3}
                className="w-full p-3 rounded-xl border border-input text-xs text-foreground focus:outline-hidden focus:ring-2 focus:ring-destructive"
              />
              {!trimmedRejectionReason && (
                <p className="text-[11px] text-muted-foreground">
                  Enter a reason above or select a preset before confirming.
                </p>
              )}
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
                disabled={!canConfirmRejection}
                className="rounded-xl text-xs font-bold shadow-xs"
              >
                {isRejecting && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Confirm Rejection
              </Button>
            </div>
          </div>
        </div>
      )}

      <AlertDialog
        open={pendingEditRestriction !== null}
        onOpenChange={(open) => {
          if (!open && !editRestrictionMutation.isPending) {
            setPendingEditRestriction(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingEditRestriction
                ? "Enable 24-hour edit restriction for all vendors?"
                : "Disable 24-hour edit restriction for all vendors?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingEditRestriction
                ? "All vendors will only be able to save any edit to a listing, its tiers, or a combo bundle once every 24 hours. Rejected items stay exempt so vendors can fix and resubmit right away."
                : "All vendors will be able to save consecutive edits without waiting 24 hours. Price, title, and tier changes on live listings will still require admin re-approval."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={editRestrictionMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={editRestrictionMutation.isPending || pendingEditRestriction === null}
              onClick={(e) => {
                e.preventDefault();
                if (pendingEditRestriction === null) return;
                editRestrictionMutation.mutate(pendingEditRestriction);
              }}
            >
              {editRestrictionMutation.isPending
                ? "Updating..."
                : pendingEditRestriction
                  ? "Enable 24h Lock"
                  : "Disable 24h Lock"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function RejectionNotice({ label, reason }: { label: string; reason?: string | null | undefined }) {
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

function ListingReviewModal({
  listing,
  isLoading,
  error,
  activePhotoIndex,
  onSelectPhoto,
  isMutating,
  onClose,
  onPublish,
  onReject,
}: {
  listing: AdminListingReview | undefined;
  isLoading: boolean;
  error: unknown;
  activePhotoIndex: number;
  onSelectPhoto: (idx: number) => void;
  isMutating: boolean;
  onClose: () => void;
  onPublish: () => void;
  onReject: () => void;
}) {
  const gallery = (listing?.listing_media ?? [])
    .slice()
    .sort((a, b) => (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER))
    .map((m) => ({
      url: resolveMediaUrl(m.storage_path),
      alt: m.alt_text || listing?.title || "Listing photo",
    }))
    .filter((item): item is { url: string; alt: string } => Boolean(item.url));

  const safePhotoIndex = activePhotoIndex < gallery.length ? activePhotoIndex : 0;
  const activePhoto = gallery[safePhotoIndex];
  const eventTypes = (listing?.listing_event_types ?? [])
    .map((entry) => entry.event_types?.name)
    .filter((name): name is string => Boolean(name && name.trim().length > 0));
  const attributes = (listing?.listing_attributes ?? [])
    .map((attr) => ({
      key: attr.field_key,
      label: formatAttributeLabel(attr.field_key),
      value: formatAttributeValue(attr.value),
    }))
    .filter((attr): attr is { key: string; label: string; value: string } => Boolean(attr.value));
  const tiers = (listing?.listing_tiers ?? [])
    .slice()
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const unitText = unitLabel(listing?.price_unit);
  const isPending = listing?.status === "pending";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Listing review details"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-surface-dark/60 backdrop-blur-xs"
    >
      <div className="bg-card rounded-2xl sm:rounded-3xl w-full max-w-4xl h-[94vh] sm:h-auto sm:max-h-[92vh] flex flex-col shadow-2xl border border-border overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Sticky Header */}
        <div className="shrink-0 sticky top-0 z-10 px-4 py-3.5 sm:px-6 border-b border-border bg-card flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-primary-subtle text-primary">
              Admin Listing Review
            </span>
            {listing?.category?.name && (
              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-accent-subtle text-accent-dark">
                {listing.category.name}
              </span>
            )}
            {listing?.status && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold border capitalize ${getStatusBadgeClasses(
                  listing.status,
                )}`}
              >
                {listing.status}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review modal"
            className="p-2 rounded-xl bg-muted hover:bg-muted/80 text-foreground transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-2 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="text-xs">Loading listing details...</span>
            </div>
          ) : error || !listing ? (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-6 text-center space-y-2">
              <AlertCircle className="h-6 w-6 text-destructive mx-auto" />
              <p className="text-sm font-semibold text-destructive">Could not load listing details.</p>
              <p className="text-xs text-muted-foreground">Please close and try again.</p>
            </div>
          ) : (
            <>
              {/* Title, Area, Price & Rejection Reason */}
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="font-serif text-xl sm:text-2xl font-bold text-foreground">
                      {listing.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-muted-foreground flex items-center gap-1.5 flex-wrap">
                      <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span>{listing.area?.name ? `${listing.area.name}, Pune` : "Pune"}</span>
                    </p>
                  </div>
                  <div className="sm:text-right shrink-0">
                    <div className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground">
                      Starting Price
                    </div>
                    <div className="font-serif text-xl font-bold text-primary">
                      {formatInr(listing.price_from)}
                      {unitText ? (
                        <span className="text-xs font-sans font-normal text-muted-foreground"> {unitText}</span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <RejectionNotice
                  label={listing.status === "pending" ? "Previously rejected" : "Rejection reason"}
                  reason={listing.rejection_reason}
                />
              </div>

              {/* Photo Gallery */}
              <div className="space-y-3">
                {activePhoto ? (
                  <div className="relative h-56 sm:h-72 rounded-2xl overflow-hidden border border-border bg-muted">
                    <img
                      src={activePhoto.url}
                      alt={activePhoto.alt}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-surface-dark/70 text-surface-dark-foreground text-[11px] font-semibold backdrop-blur-xs">
                      Photo {safePhotoIndex + 1} of {gallery.length}
                    </div>
                  </div>
                ) : (
                  <div className="h-44 rounded-2xl border border-dashed border-border bg-muted/40 flex flex-col items-center justify-center gap-1.5 text-muted-foreground">
                    <ImageOff className="w-6 h-6" />
                    <span className="text-xs font-medium">No photos uploaded</span>
                  </div>
                )}

                {gallery.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {gallery.map((photo, idx) => (
                      <button
                        key={`${photo.url}_${idx}`}
                        type="button"
                        onClick={() => onSelectPhoto(idx)}
                        className={`w-20 h-14 rounded-xl overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                          safePhotoIndex === idx ? "border-primary" : "border-transparent opacity-70 hover:opacity-100"
                        }`}
                      >
                        <img src={photo.url} alt={photo.alt} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Description */}
              <div className="rounded-2xl border border-border bg-muted/30 p-4 space-y-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Description</h4>
                <p className="text-sm text-foreground leading-relaxed whitespace-pre-line">
                  {listing.description?.trim() || "No description provided."}
                </p>
              </div>

              {/* Location & Event Types */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-border p-4 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Location &amp; Maps
                  </h4>
                  <p className="text-xs text-foreground">
                    <span className="font-semibold">Area:</span>{" "}
                    {listing.area?.name ? `${listing.area.name}, Pune` : "Pune"}
                  </p>
                  <p className="text-xs text-foreground">
                    <span className="font-semibold">Address:</span>{" "}
                    {listing.address?.trim() || "Not provided"}
                  </p>
                  {isSafeHttpUrl(listing.google_maps_url) ? (
                    <a
                      href={listing.google_maps_url!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Google Maps location</span>
                    </a>
                  ) : (
                    <p className="text-xs text-muted-foreground">Google Maps link: Not provided</p>
                  )}
                </div>

                <div className="rounded-2xl border border-border p-4 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Event Types
                  </h4>
                  {eventTypes.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {eventTypes.map((name) => (
                        <span
                          key={name}
                          className="px-2.5 py-1 rounded-lg bg-muted text-xs font-medium text-foreground"
                        >
                          {name}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">None specified</p>
                  )}
                </div>
              </div>

              {/* Category Attributes */}
              <div className="rounded-2xl border border-border p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Category Attributes
                </h4>
                {attributes.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {attributes.map((attr) => (
                      <div
                        key={attr.key}
                        className="rounded-xl bg-muted/40 border border-border-subtle px-3 py-2 text-xs flex justify-between gap-3"
                      >
                        <span className="text-muted-foreground font-medium">{attr.label}</span>
                        <span className="font-semibold text-foreground text-right">{attr.value}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">No category attributes provided.</p>
                )}
              </div>

              {/* Package Tiers */}
              <div className="rounded-2xl border border-border p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Package Tiers ({tiers.length})
                </h4>
                {tiers.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {tiers.map((tier) => (
                      <div
                        key={tier.id}
                        className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-sm text-foreground">{tier.name}</span>
                            {tier.is_active === false && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-muted text-muted-foreground">
                                Inactive
                              </span>
                            )}
                          </div>
                          <span className="font-serif font-bold text-sm text-primary shrink-0">
                            {formatInr(tier.price)}
                          </span>
                        </div>
                        {tier.description && (
                          <p className="text-xs text-muted-foreground">{tier.description}</p>
                        )}
                        {Array.isArray(tier.features) && tier.features.length > 0 && (
                          <ul className="space-y-1 pt-1 text-xs text-foreground list-disc list-inside">
                            {tier.features.map((feat, idx) => (
                              <li key={`${tier.id}_feat_${idx}`}>{feat}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Flat pricing (no tiers configured).</p>
                )}
              </div>

              {/* Vendor Details (Admin Only) */}
              <div className="rounded-2xl border border-primary/25 bg-primary-subtle p-4 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-primary">
                    Vendor Details (Admin Only)
                  </h4>
                  {listing.vendor?.status && (
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-card text-foreground border border-border">
                      Vendor: {listing.vendor.status}
                    </span>
                  )}
                </div>
                <p className="font-semibold text-sm text-foreground">
                  {listing.vendor?.business_name || "Unknown vendor"}
                </p>
                {listing.vendor?.about && (
                  <p className="text-xs text-muted-foreground leading-relaxed">{listing.vendor.about}</p>
                )}
                <div className="flex flex-wrap gap-4 pt-1 text-xs text-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-primary" />
                    <span>{listing.vendor?.contact_phone || "No phone"}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-primary" />
                    <span>{listing.vendor?.contact_email || "No email"}</span>
                  </span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 sticky bottom-0 z-10 px-4 py-3 sm:px-6 border-t border-border bg-muted/30 flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} className="rounded-xl text-xs">
            Close
          </Button>
          {isPending && listing && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isMutating}
                onClick={onReject}
                className="rounded-xl text-xs font-semibold text-destructive border-destructive/30 hover:bg-destructive/10"
              >
                Reject
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isMutating}
                onClick={onPublish}
                className="rounded-xl text-xs font-bold bg-success hover:bg-success/90 text-success-foreground shadow-xs"
              >
                {isMutating ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                )}
                Publish
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
