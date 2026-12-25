import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { getVendorFormOptions, getListingForEdit, updateListing, setListingMedia } from "@/lib/vendor.functions";
import { getEditLockStatus } from "@/lib/pricing";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertCircle, Loader2, Lock } from "lucide-react";
import {
  TierEditor,
  focusFirstTierError,
  tiersToPayload,
  validateTiers,
  type TierDraft,
  type TierValidationErrors,
} from "@/components/TierEditor";
import { ListingPhotoUploader, type MediaItem } from "@/components/ListingPhotoUploader";
import {
  SubmissionConfirmationModal,
  buildListingSubmissionDetails,
  formatEditLockError,
  type ListingSubmissionOutcome,
} from "@/components/SubmissionConfirmationModal";
import { VendorShell } from "@/components/VendorShell";
import { PLATFORM_SETTINGS_QUERY_KEY, usePlatformSettings } from "@/hooks/usePlatformSettings";

export const Route = createFileRoute("/_authenticated/vendor/listings/$listingId/edit")({
  component: EditListing,
  head: () => ({
    meta: [
      { title: "Edit listing | Celebratz" },
      { name: "description", content: "Update your venue or service listing details on Celebratz." },
      { property: "og:title", content: "Edit listing | Celebratz" },
      { property: "og:description", content: "Update your venue or service listing details on Celebratz." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

const PRICE_UNITS = [
  { value: "per_day", label: "per day" },
  { value: "per_plate", label: "per plate" },
  { value: "per_event", label: "per event" },
  { value: "per_hour", label: "per hour" },
];

type ComparableTier = {
  name: string;
  description: string | null;
  price: number;
  features: string[];
};

function normalizeExistingTiers(
  rawTiers:
    | ReadonlyArray<{
        name?: string | null;
        description?: string | null;
        price?: number | string | null;
        features?: string[] | null;
        sort_order?: number | null;
        is_active?: boolean | null;
      }>
    | null
    | undefined,
): ComparableTier[] {
  return (rawTiers ?? [])
    .filter((t) => t.is_active !== false)
    .slice()
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((t) => ({
      name: t.name ?? "",
      description: t.description || null,
      price: Number(t.price),
      features: Array.isArray(t.features) ? t.features : [],
    }));
}

function normalizeNextTiers(tiers: TierDraft[]): ComparableTier[] {
  return tiersToPayload(tiers).map((t) => ({
    name: t.name,
    description: t.description || null,
    price: Number(t.price),
    features: t.features,
  }));
}

/**
 * Mirrors the server-side material-change check in src/lib/vendor.functions.ts (updateListing).
 * Compares the exact title and effective price_from that will be submitted, price_unit, and
 * active tiers by name, description (empty = null), numeric price, and features in order,
 * ignoring tier ids and sort_order fields.
 */
function hasMaterialListingChange(params: {
  listing: {
    title?: string | null;
    price_from?: number | string | null;
    price_unit?: string | null;
    listing_tiers?:
      | ReadonlyArray<{
          name?: string | null;
          description?: string | null;
          price?: number | string | null;
          features?: string[] | null;
          sort_order?: number | null;
          is_active?: boolean | null;
        }>
      | null;
  };
  sentTitle: string;
  sentPriceFrom: string | number;
  sentPriceUnit: string;
  tiers: TierDraft[];
}): boolean {
  const { listing, sentTitle, sentPriceFrom, sentPriceUnit, tiers } = params;
  const previousTiers = normalizeExistingTiers(listing.listing_tiers);
  const nextTiers = normalizeNextTiers(tiers);

  return (
    listing.title !== sentTitle ||
    Number(listing.price_from ?? 0) !== Number(sentPriceFrom) ||
    listing.price_unit !== sentPriceUnit ||
    JSON.stringify(previousTiers) !== JSON.stringify(nextTiers)
  );
}

function getEditIntroCopy(status?: string | null): string {
  switch (status) {
    case "rejected":
      return "Saving resubmits this listing for admin review. It stays hidden from customers until approved.";
    case "pending":
      return "This listing is still awaiting first approval. Changes you save stay in the same approval queue.";
    case "paused":
      return "Saving updates keeps this listing paused and hidden from customers until you resume it.";
    case "live":
    default:
      return "Updates to description, photos, location, and attributes go live immediately. Changes to title, price, pricing unit, or tiers require admin re-approval.";
  }
}

function EditListing() {
  const { listingId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fetchOptions = useServerFn(getVendorFormOptions);
  const fetchListing = useServerFn(getListingForEdit);
  const save = useServerFn(updateListing);
  const saveMedia = useServerFn(setListingMedia);

  const { data: options } = useQuery({ queryKey: ["vendor-form-options"], queryFn: () => fetchOptions() });
  const { data: listing, isLoading } = useQuery({
    queryKey: ["listing-edit", listingId],
    queryFn: () => fetchListing({ data: { listingId } }),
  });
  const { isEditRestrictionEnabled } = usePlatformSettings();

  const [form, setForm] = useState({
    title: "",
    area_id: "",
    description: "",
    price_from: "",
    price_unit: "per_event",
    address: "",
    google_maps_url: "",
  });
  const [attributes, setAttributes] = useState<Record<string, unknown>>({});
  const [eventTypeIds, setEventTypeIds] = useState<string[]>([]);
  const [tiers, setTiers] = useState<TierDraft[]>([]);
  const [tierErrors, setTierErrors] = useState<TierValidationErrors>({});
  const [photos, setPhotos] = useState<MediaItem[]>([]);
  const [removedPhotoPaths, setRemovedPhotoPaths] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [userId, setUserId] = useState<string>("");
  const [isConfirmationOpen, setIsConfirmationOpen] = useState<boolean>(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) setUserId(data.user.id);
    });
  }, []);

  useEffect(() => {
    if (!listing) return;
    setForm({
      title: listing.title ?? "",
      area_id: listing.area_id ?? "",
      description: listing.description ?? "",
      price_from: listing.price_from != null ? String(listing.price_from) : "",
      price_unit: listing.price_unit ?? "per_event",
      address: listing.address ?? "",
      google_maps_url: listing.google_maps_url ?? "",
    });
    setAttributes(
      Object.fromEntries((listing.listing_attributes ?? []).map((a: any) => [a.field_key, a.value])),
    );
    setEventTypeIds((listing.listing_event_types ?? []).map((e: any) => e.event_type_id));
    const activeListingTiers = (listing.listing_tiers ?? [])
      .filter((t: any) => t.is_active !== false)
      .slice()
      .sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((t: any): TierDraft => ({
        id: t.id,
        name: t.name ?? "",
        description: t.description ?? "",
        price: t.price != null ? String(t.price) : "",
        features: Array.isArray(t.features) ? t.features : [],
      }));
    setTiers(activeListingTiers);

    const sortedMedia = (listing.listing_media ?? [])
      .slice()
      .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0))
      .map((m: any) => ({ path: m.storage_path }));
    setPhotos(sortedMedia);
  }, [listing]);

  const categoryFields = useMemo(
    () => (options?.fields ?? []).filter((f: any) => f.category_id === listing?.category_id),
    [options, listing],
  );

  const hasTiers = tiers.length >= 1;
  const lowestTierPrice = useMemo(() => {
    if (!hasTiers) return null;
    const prices = tiers
      .map((t) => (t.price.trim() === "" ? NaN : Number(t.price)))
      .filter((p) => !isNaN(p) && p >= 0);
    return prices.length > 0 ? Math.min(...prices) : null;
  }, [tiers, hasTiers]);

  const isRejectedListing = listing?.status === "rejected";

  const sentPriceFrom = hasTiers ? (lowestTierPrice ?? Number(form.price_from) ?? 0) : form.price_from;

  const submissionOutcome: ListingSubmissionOutcome = useMemo(() => {
    if (!listing) return "live_material";
    if (listing.status === "rejected") return "rejected";
    if (listing.status === "pending") return "pending";
    if (listing.status === "paused") return "paused";
    if (listing.status === "live") {
      const material = hasMaterialListingChange({
        listing,
        sentTitle: form.title,
        sentPriceFrom,
        sentPriceUnit: form.price_unit,
        tiers,
      });
      return material ? "live_material" : "live_non_material";
    }
    return "live_material";
  }, [listing, form.title, sentPriceFrom, form.price_unit, tiers]);

  const editLock = useMemo(
    () => getEditLockStatus(listing?.last_edited_at, listing?.status, isEditRestrictionEnabled),
    [listing?.last_edited_at, listing?.status, isEditRestrictionEnabled],
  );

  const confirmationDetails = useMemo(
    () =>
      buildListingSubmissionDetails({
        type: isRejectedListing ? "resubmit_listing" : "edit_listing",
        outcome: submissionOutcome,
        title: form.title,
        categoryName: (options?.categories ?? []).find((c: any) => c.id === listing?.category_id)?.name,
        areaName: (options?.areas ?? []).find((a: any) => a.id === form.area_id)?.name,
        price: Number(sentPriceFrom) || 0,
        pricingUnit: form.price_unit,
        tiersCount: tiers.length,
        photosCount: photos.length,
        eventTypeNames: (options?.eventTypes ?? [])
          .filter((et: any) => eventTypeIds.includes(et.id))
          .map((et: any) => et.name),
        editRestrictionEnabled: isEditRestrictionEnabled,
      }),
    [
      isRejectedListing,
      submissionOutcome,
      options?.categories,
      options?.areas,
      options?.eventTypes,
      listing?.category_id,
      form.area_id,
      form.title,
      sentPriceFrom,
      form.price_unit,
      eventTypeIds,
      tiers.length,
      photos.length,
      isEditRestrictionEnabled,
    ],
  );

  const mutation = useMutation({
    mutationFn: async () => {
      const gMaps = form.google_maps_url.trim();
      const result = await save({
        data: {
          listingId,
          title: form.title,
          area_id: form.area_id,
          description: form.description,
          price_from: hasTiers ? (lowestTierPrice ?? Number(form.price_from) ?? 0) : form.price_from,
          price_unit: form.price_unit as any,
          address: form.address || undefined,
          google_maps_url: gMaps || undefined,
          attributes,
          event_type_ids: eventTypeIds,
          tiers: tiersToPayload(tiers),
        },
      });

      await saveMedia({
        data: {
          listingId,
          media: photos.map((p) => ({ storage_path: p.path })),
        },
      });

      if (removedPhotoPaths.length > 0 && userId) {
        const pathsToDelete = removedPhotoPaths.filter(
          (p) => !p.startsWith("http://") && !p.startsWith("https://") && p.startsWith(`${userId}/`),
        );
        if (pathsToDelete.length > 0) {
          await supabase.storage.from("listing-media").remove(pathsToDelete).catch(() => {});
        }
      }

      return result;
    },
    onSuccess: (result) => {
      setIsConfirmationOpen(false);
      queryClient.invalidateQueries({ queryKey: ["vendor-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["vendor-packages"] });
      queryClient.invalidateQueries({ queryKey: ["listing-edit", listingId] });
      queryClient.invalidateQueries({ queryKey: ["listings"] });
      queryClient.invalidateQueries({ queryKey: ["listing"] });
      queryClient.invalidateQueries({ queryKey: ["home"] });
      queryClient.invalidateQueries({ queryKey: ["packages"] });

      if (result?.resubmitted) {
        toast.success("Resubmitted for admin review.");
      } else if (result?.sentBackToReview) {
        toast.success("Sent to admin for re-approval. The listing is hidden from customers until approved.");
      } else if (result?.status === "live") {
        toast.success("Changes are live.");
      } else if (result?.status === "pending") {
        toast.success("Saved. Still awaiting admin approval.");
      } else {
        toast.success("Changes saved.");
      }

      navigate({ to: "/vendor" });
    },
    onError: (e: any) => {
      setIsConfirmationOpen(false);
      toast.error(formatEditLockError(e, "Could not update listing"));
      if (String(e?.message ?? "").includes("EDIT_LOCKED")) {
        queryClient.invalidateQueries({ queryKey: ["vendor-dashboard"] });
        queryClient.invalidateQueries({ queryKey: ["vendor-packages"] });
        queryClient.invalidateQueries({ queryKey: ["listing-edit", listingId] });
        queryClient.invalidateQueries({ queryKey: PLATFORM_SETTINGS_QUERY_KEY });
      }
    },
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <VendorShell>
      <div className="bg-card rounded-2xl border border-border p-6 shadow-2xs space-y-4">
        <div>
          <h2 className="font-serif text-2xl font-semibold">Edit listing</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {getEditIntroCopy(listing?.status)}
          </p>
        </div>

        {isRejectedListing && (
          <div className="p-4 bg-destructive/10 border border-destructive/30 rounded-2xl flex items-start gap-3 text-xs text-destructive">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">Listing Rejected by Admin</p>
              <p className="leading-relaxed">
                {listing?.rejection_reason
                  ? listing.rejection_reason
                  : "This listing was rejected. Review and update your details below, then save to resubmit for admin review."}
              </p>
            </div>
          </div>
        )}

        {editLock.locked && (
          <div className="p-4 bg-accent-subtle border border-accent/40 rounded-2xl flex items-start gap-3 text-xs text-accent-dark">
            <div className="w-8 h-8 rounded-xl bg-accent/20 border border-accent/30 flex items-center justify-center text-accent-dark shrink-0 mt-0.5">
              <Lock className="w-4 h-4" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-accent-dark">24-Hour Edit Restriction Active</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-accent/20 text-accent-dark">
                  {editLock.label}
                </span>
              </div>
              <p className="text-[11px] text-accent-dark leading-relaxed">
                To ensure accurate pricing for active client enquiries, vendors can submit listing &amp; package revisions only once every 24 hours.
              </p>
            </div>
          </div>
        )}

        <form
          className="mt-6 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (editLock.locked) {
              toast.error(`24-hour edit restriction active. ${editLock.label}.`);
              return;
            }
            if (photos.length === 0) {
              setPhotoError("Please add at least one photo before saving.");
              toast.error("Please add at least one photo");
              setTimeout(() => {
                const el = document.getElementById("listing-photos-section");
                el?.scrollIntoView({ behavior: "smooth", block: "center" });
              }, 0);
              return;
            }
            if (!eventTypeIds.length) {
              toast.error("Select at least one event type");
              return;
            }
            const tierValidation = validateTiers(tiers);
            if (tierValidation.firstErrorMessage) {
              setTierErrors(tierValidation.errors);
              toast.error(tierValidation.firstErrorMessage);
              setTimeout(() => focusFirstTierError(tierValidation.firstErrorElementId), 0);
              return;
            }
            setTierErrors({});
            if (form.google_maps_url.trim() && !form.google_maps_url.trim().startsWith("https://")) {
              toast.error("Google Maps link must be a valid https:// URL");
              return;
            }
            setIsConfirmationOpen(true);
          }}
        >
          <div>
            <Label htmlFor="title">Listing title</Label>
            <Input
              id="title"
              required
              disabled={editLock.locked}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>

          <div>
            <Label htmlFor="area">Area in Pune</Label>
            <select
              id="area"
              required
              disabled={editLock.locked}
              className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50"
              value={form.area_id}
              onChange={(e) => setForm({ ...form, area_id: e.target.value })}
            >
              <option value="">Select an area</option>
              {(options?.areas ?? []).map((a: any) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          {/* Full Address & Google Maps Link */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="address">Address (optional)</Label>
              <Input
                id="address"
                disabled={editLock.locked}
                placeholder="e.g. Survey No. 42/1, Pancard Club Road, Baner"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>

            <div>
              <Label htmlFor="google_maps_url">Google Maps link / share URL (optional)</Label>
              <Input
                id="google_maps_url"
                type="url"
                disabled={editLock.locked}
                placeholder="e.g. https://maps.app.goo.gl/... or https://goo.gl/maps/..."
                value={form.google_maps_url}
                onChange={(e) => setForm({ ...form, google_maps_url: e.target.value })}
              />
              <span className="text-[10px] text-muted-foreground mt-1 block">
                Paste Google Maps location link to enable 1-tap navigation
              </span>
            </div>
          </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="price">Starting price (₹)</Label>
            <Input
              id="price"
              required={!hasTiers}
              disabled={hasTiers || editLock.locked}
              inputMode="numeric"
              value={hasTiers ? (lowestTierPrice != null ? String(lowestTierPrice) : "") : form.price_from}
              onChange={(e) => setForm({ ...form, price_from: e.target.value })}
            />
            {hasTiers && (
              <p className="mt-1 text-xs text-muted-foreground">
                Automatically set by your lowest tier
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="unit">
              Price unit {hasTiers && <span className="text-xs text-muted-foreground font-normal">(applies to all tiers)</span>}
            </Label>
            <select
              id="unit"
              disabled={editLock.locked}
              className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50"
              value={form.price_unit}
              onChange={(e) => setForm({ ...form, price_unit: e.target.value })}
            >
              {PRICE_UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <TierEditor
          tiers={tiers}
          priceUnit={form.price_unit}
          onChange={setTiers}
          errors={tierErrors}
          onErrorsChange={setTierErrors}
          disabled={editLock.locked}
        />

        <ListingPhotoUploader
          value={photos}
          onChange={(newPhotos) => {
            setPhotos(newPhotos);
            if (newPhotos.length > 0) setPhotoError(null);
          }}
          onRemovePhoto={(removedPath) => setRemovedPhotoPaths((prev) => [...prev, removedPath])}
          folderId={listingId}
          userId={userId}
          error={photoError}
          disabled={mutation.isPending || editLock.locked}
        />

        <div>
          <Label htmlFor="description">
            Description{" "}
            <span className="text-destructive" aria-hidden="true">
              *
            </span>
            <span className="sr-only">(required)</span>
          </Label>
          <Textarea
            id="description"
            required
            disabled={editLock.locked}
            rows={5}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>

        <div>
          <Label id="event-types-label">
            Event types{" "}
            <span className="text-destructive" aria-hidden="true">
              *
            </span>
            <span className="sr-only">(required)</span>
          </Label>
          <div
            role="group"
            aria-labelledby="event-types-label"
            aria-required="true"
            className="mt-2 flex flex-wrap gap-3"
          >
            {(options?.eventTypes ?? []).map((et: any) => (
              <label
                key={et.id}
                className={`flex items-center gap-2 rounded-xl border border-border/60 px-3 py-2 text-sm ${
                  editLock.locked ? "cursor-not-allowed opacity-50" : ""
                }`}
              >
                <Checkbox
                  disabled={editLock.locked}
                  checked={eventTypeIds.includes(et.id)}
                  onCheckedChange={(checked) =>
                    setEventTypeIds((prev) => (checked ? [...prev, et.id] : prev.filter((id) => id !== et.id)))
                  }
                />
                {et.name}
              </label>
            ))}
          </div>
        </div>

        {categoryFields.length > 0 && (
          <div className="rounded-2xl border border-border/60 bg-card p-4">
            <h2 className="font-serif text-lg font-semibold">Category details</h2>
            <div className="mt-4 space-y-4">
              {categoryFields.map((field: any) => (
                <CategoryField
                  key={field.id}
                  field={field}
                  value={attributes[field.key]}
                  disabled={editLock.locked}
                  onChange={(value) => setAttributes((prev) => ({ ...prev, [field.key]: value }))}
                />
              ))}
            </div>
          </div>
        )}

        <Button type="submit" className="w-full rounded-xl" disabled={mutation.isPending || editLock.locked}>
          {editLock.locked ? (
            <>
              <Lock className="mr-2 h-4 w-4 text-accent" />
              {editLock.label}
            </>
          ) : (
            <>
              {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isRejectedListing ? "Save and resubmit for review" : "Save changes"}
            </>
          )}
        </Button>
      </form>
    </div>

    <SubmissionConfirmationModal
      isOpen={isConfirmationOpen}
      onClose={() => setIsConfirmationOpen(false)}
      onConfirm={() => mutation.mutate()}
      details={confirmationDetails}
      isSubmitting={mutation.isPending}
      editRestrictionEnabled={isEditRestrictionEnabled}
    />
    </VendorShell>
  );
}

function CategoryField({
  field,
  value,
  onChange,
  disabled = false,
}: {
  field: any;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
}) {
  const options: string[] = Array.isArray(field.options) ? field.options : [];
  const label = field.unit ? `${field.label} (${field.unit})` : field.label;
  const fieldId = `attr-${String(field.key)}`;

  if (field.field_type === "bool") {
    return (
      <label
        htmlFor={fieldId}
        className={`flex items-center gap-2 text-sm ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
      >
        <Checkbox
          id={fieldId}
          disabled={disabled}
          checked={Boolean(value)}
          onCheckedChange={(checked) => onChange(Boolean(checked))}
        />
        {label}
      </label>
    );
  }

  if (field.field_type === "enum") {
    return (
      <div>
        <Label htmlFor={fieldId}>{label}</Label>
        <select
          id={fieldId}
          disabled={disabled}
          className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">Select</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </div>
    );
  }

  if (field.field_type === "multi") {
    const selected: string[] = Array.isArray(value) ? (value as string[]) : [];
    const groupLabelId = `${fieldId}-label`;
    return (
      <div>
        <Label id={groupLabelId}>{label}</Label>
        <div role="group" aria-labelledby={groupLabelId} className="mt-2 flex flex-wrap gap-2">
          {options.map((o) => (
            <label
              key={o}
              className={`flex items-center gap-2 rounded-xl border border-border/60 px-3 py-1.5 text-sm ${
                disabled ? "cursor-not-allowed opacity-50" : ""
              }`}
            >
              <Checkbox
                disabled={disabled}
                checked={selected.includes(o)}
                onCheckedChange={(checked) => onChange(checked ? [...selected, o] : selected.filter((s) => s !== o))}
              />
              {o}
            </label>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      <Label htmlFor={fieldId}>{label}</Label>
      <Input
        id={fieldId}
        disabled={disabled}
        inputMode={field.field_type === "number" ? "numeric" : "text"}
        value={(value as string) ?? ""}
        onChange={(e) => onChange(field.field_type === "number" ? Number(e.target.value) : e.target.value)}
      />
    </div>
  );
}
