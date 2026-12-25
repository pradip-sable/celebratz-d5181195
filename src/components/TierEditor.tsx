import { Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { unitLabel } from "@/lib/pricing";

export type TierDraft = {
  id?: string;
  name: string;
  description: string;
  price: string;
  features: string[];
};

export type TierFieldError = {
  name?: string;
  price?: string;
};

export type TierValidationErrors = Record<number, TierFieldError>;

export const emptyTier = (): TierDraft => ({ name: "", description: "", price: "", features: [] });

export function validateTiers(tiers: TierDraft[]): {
  errors: TierValidationErrors;
  firstErrorMessage: string | null;
  firstErrorElementId: string | null;
} {
  const errors: TierValidationErrors = {};
  let firstErrorMessage: string | null = null;
  let firstErrorElementId: string | null = null;

  for (const [index, tier] of tiers.entries()) {
    const fieldError: TierFieldError = {};

    if (!tier.name.trim()) {
      fieldError.name = "Tier name is required.";
      if (!firstErrorMessage) {
        firstErrorMessage = `Tier ${index + 1} needs a name`;
        firstErrorElementId = `tier-${index}-name`;
      }
    }

    const trimmedPrice = tier.price.trim();
    const numericPrice = Number(trimmedPrice);
    if (!trimmedPrice || Number.isNaN(numericPrice) || numericPrice < 0) {
      fieldError.price = "Enter a valid price (₹0 or more).";
      if (!firstErrorMessage) {
        firstErrorMessage = `Tier ${index + 1} needs a valid price`;
        firstErrorElementId = `tier-${index}-price`;
      }
    }

    if (fieldError.name || fieldError.price) {
      errors[index] = fieldError;
    }
  }

  return { errors, firstErrorMessage, firstErrorElementId };
}

export function focusFirstTierError(elementId: string | null): void {
  if (!elementId || typeof document === "undefined") return;
  const target = document.getElementById(elementId);
  if (!target) return;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.focus({ preventScroll: true });
}

/**
 * Optional "Package Tiers" section for a single listing. Empty = flat pricing.
 * Supports 1 or more tiers; tiers share the listing's price unit.
 */
export function TierEditor({
  tiers,
  priceUnit,
  onChange,
  errors,
  onErrorsChange,
  disabled = false,
}: {
  tiers: TierDraft[];
  priceUnit: string;
  onChange: (tiers: TierDraft[]) => void;
  errors?: TierValidationErrors;
  onErrorsChange?: (errors: TierValidationErrors) => void;
  disabled?: boolean;
}) {
  const update = (index: number, patch: Partial<TierDraft>) => {
    onChange(tiers.map((tier, i) => (i === index ? { ...tier, ...patch } : tier)));

    if (!onErrorsChange || !errors || !errors[index]) return;
    const currentError = errors[index];
    const nextFieldError: TierFieldError = { ...currentError };
    let changed = false;

    if ("name" in patch && currentError.name) {
      delete nextFieldError.name;
      changed = true;
    }
    if ("price" in patch && currentError.price) {
      delete nextFieldError.price;
      changed = true;
    }

    if (!changed) return;
    const nextErrors: TierValidationErrors = { ...errors };
    if (nextFieldError.name || nextFieldError.price) {
      nextErrors[index] = nextFieldError;
    } else {
      delete nextErrors[index];
    }
    onErrorsChange(nextErrors);
  };

  const handleRemoveTier = (index: number) => {
    onChange(tiers.filter((_, i) => i !== index));
    if (!onErrorsChange || !errors) return;

    const reindexed: TierValidationErrors = {};
    for (const [key, val] of Object.entries(errors)) {
      const i = Number(key);
      if (i < index) reindexed[i] = val;
      else if (i > index) reindexed[i - 1] = val;
    }
    onErrorsChange(reindexed);
  };

  return (
    <div className="rounded-2xl border border-border/60 bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-semibold">Package Tiers (optional)</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Add one or more price points for this listing, all {unitLabel(priceUnit)}. Leave empty to keep flat pricing.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-xl"
          disabled={disabled}
          onClick={() => onChange([...tiers, emptyTier()])}
        >
          <Plus className="mr-1.5 h-4 w-4" /> Add tier
        </Button>
      </div>

      <div className="mt-4 space-y-4">
        {tiers.map((tier, index) => {
          const tierError = errors?.[index];
          return (
            <div key={index} className="rounded-2xl border border-border/60 p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium">Tier {index + 1}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="rounded-xl text-destructive"
                  disabled={disabled}
                  onClick={() => handleRemoveTier(index)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor={`tier-${index}-name`}>Tier name</Label>
                  <Input
                    id={`tier-${index}-name`}
                    value={tier.name}
                    placeholder="Basic / Premium / Deluxe"
                    disabled={disabled}
                    aria-invalid={Boolean(tierError?.name)}
                    className={tierError?.name ? "border-destructive focus-visible:ring-destructive" : undefined}
                    onChange={(e) => update(index, { name: e.target.value })}
                  />
                  {tierError?.name && (
                    <p className="mt-1 text-xs font-medium text-destructive">{tierError.name}</p>
                  )}
                </div>
                <div>
                  <Label htmlFor={`tier-${index}-price`}>Price (₹ {unitLabel(priceUnit)})</Label>
                  <Input
                    id={`tier-${index}-price`}
                    inputMode="numeric"
                    value={tier.price}
                    disabled={disabled}
                    aria-invalid={Boolean(tierError?.price)}
                    className={tierError?.price ? "border-destructive focus-visible:ring-destructive" : undefined}
                    onChange={(e) => update(index, { price: e.target.value })}
                  />
                  {tierError?.price && (
                    <p className="mt-1 text-xs font-medium text-destructive">{tierError.price}</p>
                  )}
                </div>
              </div>

              <div className="mt-3">
                <Label htmlFor={`tier-${index}-description`}>Short description (optional)</Label>
                <Textarea
                  id={`tier-${index}-description`}
                  rows={2}
                  disabled={disabled}
                  value={tier.description}
                  onChange={(e) => update(index, { description: e.target.value })}
                />
              </div>

              <div className="mt-3" role="group" aria-labelledby={`tier-${index}-features-label`}>
                <Label id={`tier-${index}-features-label`}>What's included</Label>
                <div className="mt-2 space-y-2">
                  {tier.features.map((feature, featureIndex) => (
                    <div key={featureIndex} className="flex items-center gap-2">
                      <Input
                        value={feature}
                        disabled={disabled}
                        placeholder="e.g. 8 hours coverage"
                        onChange={(e) =>
                          update(index, {
                            features: tier.features.map((f, i) => (i === featureIndex ? e.target.value : f)),
                          })
                        }
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="rounded-xl"
                        disabled={disabled}
                        onClick={() =>
                          update(index, { features: tier.features.filter((_, i) => i !== featureIndex) })
                        }
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2 rounded-xl"
                  disabled={disabled}
                  onClick={() => update(index, { features: [...tier.features, ""] })}
                >
                  <Plus className="mr-1.5 h-4 w-4" /> Add feature
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function tiersToPayload(tiers: TierDraft[]) {
  return tiers.map((tier) => ({
    ...(tier.id ? { id: tier.id } : {}),
    name: tier.name.trim(),
    description: tier.description.trim() || undefined,
    price: tier.price,
    features: tier.features.map((f) => f.trim()).filter(Boolean),
  }));
}
