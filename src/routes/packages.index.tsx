import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { addDays, format } from "date-fns";
import { Calendar, Sparkles } from "lucide-react";
import { getPackageAvailabilityForDate, listPackages } from "@/lib/packages.functions";
import { PackageCard, type PackageCardData } from "@/components/PackageCard";

const EVENT_TYPES = [
  { slug: "wedding", name: "Wedding" },
  { slug: "reception", name: "Reception" },
  { slug: "birthday", name: "Birthday" },
  { slug: "engagement", name: "Engagement" },
  { slug: "naming-ceremony", name: "Naming Ceremony" },
  { slug: "corporate", name: "Corporate Event" },
] as const;

const packagesQuery = {
  queryKey: ["packages"],
  queryFn: () => listPackages(),
};

export const Route = createFileRoute("/packages/")({
  component: PackagesIndex,
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(packagesQuery);
  },
  head: () => ({
    meta: [
      { title: "Celebration packages in Pune | Celebratz" },
      {
        name: "description",
        content:
          "Browse bundled celebration packages from Pune vendors — catering, decor, photography and more combined into one offering.",
      },
      { property: "og:title", content: "Celebration packages in Pune | Celebratz" },
      {
        property: "og:description",
        content: "Bundled celebration packages from Pune vendors, with indicative package pricing.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

function PackagesIndex() {
  const { data: packages } = useSuspenseQuery(packagesQuery);
  const [selectedEventType, setSelectedEventType] = useState<string>("all");
  const todayStr = useMemo(() => format(new Date(), "yyyy-MM-dd"), []);
  const [targetDate, setTargetDate] = useState<string>(() =>
    format(addDays(new Date(), 14), "yyyy-MM-dd"),
  );
  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(targetDate);

  const { data: availabilityData } = useQuery({
    queryKey: ["package-availability", targetDate],
    queryFn: () => getPackageAvailabilityForDate({ data: { date: targetDate } }),
    enabled: isValidDate,
    placeholderData: keepPreviousData,
  });

  const filteredPackages = useMemo(() => {
    const list = (packages ?? []) as PackageCardData[];
    if (selectedEventType === "all") return list;
    return list.filter((pkg) => (pkg.event_type_slugs ?? []).includes(selectedEventType));
  }, [packages, selectedEventType]);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 pb-28 pt-6 md:pb-12 md:pt-10">
      {/* Page Header */}
      <div className="space-y-4 rounded-3xl border border-border bg-card p-6 shadow-2xs sm:p-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="max-w-2xl space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-accent">
              <Sparkles className="h-4 w-4 text-accent" />
              <span>Multi-Service Bundles &bull; Pune Verified</span>
            </div>
            <h1 className="font-serif text-2xl font-extrabold leading-tight text-foreground sm:text-3xl lg:text-4xl">
              Curated Vendor Packages
            </h1>
            <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
              Bundle 2+ services from a single verified vendor (e.g. Venue + Decor + Catering) for
              bundled discounts, unified event coordination, and guaranteed synchronized dates.
            </p>
          </div>

          {/* Quick Date Availability Check Bar */}
          <div className="w-full shrink-0 space-y-1.5 self-start rounded-2xl border border-border/90 bg-muted/40 p-3.5 sm:p-4 md:w-auto md:self-auto">
            <label
              htmlFor="package-check-date-input"
              className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-foreground"
            >
              <Calendar className="h-3.5 w-3.5 text-primary" />
              <span>Check Derived Availability:</span>
            </label>
            <input
              id="package-check-date-input"
              type="date"
              value={targetDate}
              min={todayStr}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-full cursor-pointer rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground shadow-2xs focus:border-primary focus:outline-hidden"
            />
            <p className="text-[10px] text-muted-foreground">
              Derives live status across all bundled services for this date
            </p>
          </div>
        </div>

        {/* Event Type Filter Pills */}
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-t border-border-subtle pb-1 pt-2">
          <span className="shrink-0 text-xs font-bold text-muted-foreground">Celebration:</span>
          <button
            type="button"
            onClick={() => setSelectedEventType("all")}
            className={`cursor-pointer whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
              selectedEventType === "all"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "bg-muted text-foreground hover:bg-muted"
            }`}
          >
            All Celebrations
          </button>
          {EVENT_TYPES.map((eventType) => (
            <button
              key={eventType.slug}
              type="button"
              onClick={() => setSelectedEventType(eventType.slug)}
              className={`cursor-pointer whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
                selectedEventType === eventType.slug
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted text-foreground hover:bg-muted"
              }`}
            >
              {eventType.name}
            </button>
          ))}
        </div>
      </div>

      {/* Package Results Count */}
      <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
        <span>
          Showing <strong>{filteredPackages.length}</strong> active bundled package
          {filteredPackages.length === 1 ? "" : "s"}
        </span>
        <span className="hidden text-[11px] text-muted-foreground sm:inline">
          Prices computed at read time &bull; Ratings rolled up from component services
        </span>
      </div>

      {/* Packages Grid */}
      {filteredPackages.length === 0 ? (
        <div className="mx-auto max-w-md space-y-4 rounded-3xl border border-border bg-card p-12 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-subtle text-2xl text-accent">
            📦
          </div>
          <h3 className="font-serif text-xl font-bold text-foreground">
            No Bundled Packages Found
          </h3>
          {(packages ?? []).length === 0 ? (
            <>
              <p className="text-xs leading-relaxed text-muted-foreground">
                There are currently no active bundled packages available. Explore individual Pune
                vendor listings for your celebration.
              </p>
              <Link
                to="/search"
                className="inline-block rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-xs transition-colors hover:bg-primary-dark"
              >
                Browse vendor listings
              </Link>
            </>
          ) : (
            <>
              <p className="text-xs leading-relaxed text-muted-foreground">
                There are currently no active packages for the selected celebration filter. Try
                selecting &quot;All Celebrations&quot; or explore individual vendor services.
              </p>
              <button
                type="button"
                onClick={() => setSelectedEventType("all")}
                className="cursor-pointer rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-xs transition-colors hover:bg-primary-dark"
              >
                View All Packages
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredPackages.map((pkg) => (
            <PackageCard
              key={pkg.id}
              pkg={pkg}
              availabilityStatus={
                isValidDate ? availabilityData?.statuses?.[pkg.id] : undefined
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
