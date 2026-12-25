import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { getVendorFormOptions, setListingMedia } from "@/lib/vendor.functions";
import { createListing } from "@/lib/dashboard.functions";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2 } from "lucide-react";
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
} from "@/components/SubmissionConfirmationModal";
import { VendorShell } from "@/components/VendorShell";
import { usePlatformSettings } from "@/hooks/usePlatformSettings";

export const Route = createFileRoute("/_authenticated/vendor/listings/new")({
  component: NewListing,
  head: () => ({
    meta: [
      { title: "Add a listing | Celebratz" },
      { name: "description", content: "Create a new venue or service listing on Celebratz." },
      { property: "og:title", content: "Add a listing | Celebratz" },
      { property: "og:description", content: "Create a new venue or service listing on Celebratz." },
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

function NewListing() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fetchOptions = useServerFn(getVendorFormOptions);
  const create = useServerFn(createListing);
  const saveMedia = useServerFn(setListingMedia);
  const { data: options, isLoading } = useQuery({ queryKey: ["vendor-form-options"], queryFn: () => fetchOptions() });

  const [form, setForm] = useState({
    title: "",
    category_id: "",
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
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [draftFolderId] = useState(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).substring(2, 15),
  );
  const [userId, setUserId] = useState<string>("");
  const [isConfirmationOpen, setIsConfirmationOpen] = useState<boolean>(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) setUserId(data.user.id);
    });
  }, []);

  const { isEditRestrictionEnabled } = usePlatformSettings();

  const categoryFields = useMemo(
    () => (options?.fields ?? []).filter((f: any) => f.category_id === form.category_id),
    [options, form.category_id],
  );

  const hasTiers = tiers.length >= 1;
  const lowestTierPrice = useMemo(() => {
    if (!hasTiers) return null;
    const prices = tiers
      .map((t) => (t.price.trim() === "" ? NaN : Number(t.price)))
      .filter((p) => !isNaN(p) && p >= 0);
    return prices.length > 0 ? Math.min(...prices) : null;
  }, [tiers, hasTiers]);

  const confirmationDetails = useMemo(
    () =>
      buildListingSubmissionDetails({
        type: "new_listing",
        title: form.title,
        categoryName: (options?.categories ?? []).find((c: any) => c.id === form.category_id)?.name,
        areaName: (options?.areas ?? []).find((a: any) => a.id === form.area_id)?.name,
        price: hasTiers ? (lowestTierPrice ?? (Number(form.price_from) || 0)) : Number(form.price_from) || 0,
        pricingUnit: form.price_unit,
        tiersCount: tiers.length,
        photosCount: photos.length,
        eventTypeNames: (options?.eventTypes ?? [])
          .filter((et: any) => eventTypeIds.includes(et.id))
          .map((et: any) => et.name),
        editRestrictionEnabled: isEditRestrictionEnabled,
      }),
    [
      options?.categories,
      options?.areas,
      options?.eventTypes,
      form.category_id,
      form.area_id,
      form.title,
      form.price_from,
      form.price_unit,
      eventTypeIds,
      hasTiers,
      lowestTierPrice,
      tiers.length,
      photos.length,
      isEditRestrictionEnabled,
    ],
  );

  const mutation = useMutation({
    mutationFn: async () => {
      const gMaps = form.google_maps_url.trim();
      const res = await create({
        data: {
          title: form.title,
          category_id: form.category_id,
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

      if (!res?.listingId) {
        throw new Error("Could not create listing");
      }
      const newListingId = res.listingId;

      try {
        await saveMedia({
          data: {
            listingId: newListingId,
            media: photos.map((p) => ({ storage_path: p.path })),
          },
        });
      } catch (mediaErr: any) {
        setIsConfirmationOpen(false);
        queryClient.invalidateQueries({ queryKey: ["vendor-dashboard"] });
        queryClient.invalidateQueries({ queryKey: ["vendor-packages"] });
        queryClient.invalidateQueries({ queryKey: ["listings"] });
        queryClient.invalidateQueries({ queryKey: ["home"] });
        toast.error("Listing created, but photo upload failed. Please add photos on the edit page.");
        navigate({
          to: "/vendor/listings/$listingId/edit",
          params: { listingId: newListingId },
        });
        return;
      }

      setIsConfirmationOpen(false);
      queryClient.invalidateQueries({ queryKey: ["vendor-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["vendor-packages"] });
      queryClient.invalidateQueries({ queryKey: ["listings"] });
      queryClient.invalidateQueries({ queryKey: ["home"] });
      toast.success("Listing submitted for review");
      navigate({ to: "/vendor" });
    },
    onError: (e: any) => {
      setIsConfirmationOpen(false);
      toast.error(e?.message ?? "Could not create listing");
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
          <h2 className="font-serif text-2xl font-semibold">Add a listing</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Pick a category and the form adapts to the details couples and planners look for.
          </p>
        </div>

        <form
          className="mt-6 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (photos.length === 0) {
              setPhotoError("Please add at least one photo before submitting.");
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
            <Label htmlFor="category">Category</Label>
            <select
              id="category"
              required
              className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={form.category_id}
              onChange={(e) => {
                setForm({ ...form, category_id: e.target.value });
                setAttributes({});
              }}
            >
              <option value="">Select a category</option>
              {(options?.categories ?? []).map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label htmlFor="title">Listing title</Label>
            <Input id="title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>

          <div>
            <Label htmlFor="area">Area in Pune</Label>
            <select
              id="area"
              required
              className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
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
              disabled={hasTiers}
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
              className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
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
        />

        <ListingPhotoUploader
          value={photos}
          onChange={(newPhotos) => {
            setPhotos(newPhotos);
            if (newPhotos.length > 0) setPhotoError(null);
          }}
          folderId={draftFolderId}
          userId={userId}
          error={photoError}
          disabled={mutation.isPending}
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
              <label key={et.id} className="flex items-center gap-2 rounded-xl border border-border/60 px-3 py-2 text-sm">
                <Checkbox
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
                  onChange={(value) => setAttributes((prev) => ({ ...prev, [field.key]: value }))}
                />
              ))}
            </div>
          </div>
        )}

        <Button type="submit" className="w-full rounded-xl" disabled={mutation.isPending}>
          {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Submit for review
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
}: {
  field: any;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const options: string[] = Array.isArray(field.options) ? field.options : [];
  const label = field.unit ? `${field.label} (${field.unit})` : field.label;
  const fieldId = `attr-${String(field.key)}`;

  if (field.field_type === "bool") {
    return (
      <label htmlFor={fieldId} className="flex items-center gap-2 text-sm">
        <Checkbox id={fieldId} checked={Boolean(value)} onCheckedChange={(checked) => onChange(Boolean(checked))} />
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
          className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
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
            <label key={o} className="flex items-center gap-2 rounded-xl border border-border/60 px-3 py-1.5 text-sm">
              <Checkbox
                checked={selected.includes(o)}
                onCheckedChange={(checked) =>
                  onChange(checked ? [...selected, o] : selected.filter((s) => s !== o))
                }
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
        inputMode={field.field_type === "number" ? "numeric" : "text"}
        value={(value as string) ?? ""}
        onChange={(e) => onChange(field.field_type === "number" ? Number(e.target.value) : e.target.value)}
      />
    </div>
  );
}
