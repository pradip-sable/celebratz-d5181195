import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { addMonths, format, getDay, getDaysInMonth, startOfMonth } from "date-fns";
import { toast } from "sonner";
import { getListingAvailability, setAvailability } from "@/lib/vendor.functions";
import { getVendorDashboard } from "@/lib/dashboard.functions";
import { VendorShell } from "@/components/VendorShell";
import { getDaysAgoText } from "@/components/ListingCard";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";

export const Route = createFileRoute("/_authenticated/vendor/calendar/$listingId")({
  component: VendorCalendar,
  head: () => ({
    meta: [
      { title: "Availability calendar | Celebratz" },
      { name: "description", content: "Tap a date to mark it available, tentative or booked for your listing." },
      { property: "og:title", content: "Availability calendar | Celebratz" },
      { property: "og:description", content: "Keep your Celebratz availability calendar up to date." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

const NEXT: Record<string, "available" | "tentative" | "booked"> = {
  available: "tentative",
  tentative: "booked",
  booked: "available",
};

const MAX_FORWARD_MONTHS = 12;

function formatLastUpdatedLabel(text: string): string {
  if (text === "Update pending") return "Pending";
  return text.replace(/^Updated\s+/i, "");
}

const STATE_UI: Record<
  "available" | "tentative" | "booked",
  { cellClass: string; textClass: string; label: string }
> = {
  available: {
    cellClass: "bg-success-subtle text-success hover:bg-success-subtle/80 border-success/20",
    textClass: "text-success",
    label: "Available",
  },
  tentative: {
    cellClass: "bg-accent-subtle text-accent-dark hover:bg-accent-subtle/80 border-accent/30",
    textClass: "text-accent-dark",
    label: "Tentative",
  },
  booked: {
    cellClass: "bg-destructive-subtle text-destructive hover:bg-destructive-subtle/80 border-destructive/20",
    textClass: "text-destructive",
    label: "Booked",
  },
};

function VendorCalendar() {
  const { listingId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fetchAvailability = useServerFn(getListingAvailability);
  const fetchDashboard = useServerFn(getVendorDashboard);
  const save = useServerFn(setAvailability);
  const [monthOffset, setMonthOffset] = useState(0);

  const { data, isLoading } = useQuery({
    queryKey: ["vendor-availability", listingId],
    queryFn: () => fetchAvailability({ data: { listingId } }),
  });

  const { data: dashboardData } = useQuery({
    queryKey: ["vendor-dashboard"],
    queryFn: () => fetchDashboard(),
  });

  const mutation = useMutation({
    mutationFn: (vars: { date: string; state: "available" | "tentative" | "booked" }) =>
      save({ data: { listingId, ...vars } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vendor-availability", listingId] });
      queryClient.invalidateQueries({ queryKey: ["vendor-dashboard"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not update date"),
  });

  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => format(today, "yyyy-MM-dd"), [today]);

  const stateByDate = useMemo(
    () =>
      new Map<string, "available" | "tentative" | "booked">(
        (data?.availability ?? []).map((a: any) => [
          a.date,
          a.state === "booked" || a.state === "tentative" ? a.state : "available",
        ]),
      ),
    [data?.availability],
  );

  const visibleMonthDate = useMemo(
    () => startOfMonth(addMonths(today, monthOffset)),
    [today, monthOffset],
  );
  const monthName = format(visibleMonthDate, "MMMM yyyy");
  const daysInMonth = getDaysInMonth(visibleMonthDate);
  const firstDayIndex = getDay(visibleMonthDate);

  const calendarDays = useMemo(() => {
    const yearMonth = format(visibleMonthDate, "yyyy-MM");
    return Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      const dateStr = `${yearMonth}-${String(dayNum).padStart(2, "0")}`;
      const isPast = dateStr < todayStr;
      const status = stateByDate.get(dateStr) ?? "available";
      return { dayNum, dateStr, isPast, status };
    });
  }, [visibleMonthDate, daysInMonth, todayStr, stateByDate]);

  const activeSummaryCounts = useMemo(() => {
    let available = 0;
    let tentative = 0;
    let booked = 0;
    for (const day of calendarDays) {
      if (day.isPast) continue;
      if (day.status === "booked") booked += 1;
      else if (day.status === "tentative") tentative += 1;
      else available += 1;
    }
    return { available, tentative, booked };
  }, [calendarDays]);

  if (isLoading) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const updatedAt = data?.listing?.availability_updated_at;
  const vendorListings = dashboardData?.listings ?? [];
  const lastUpdatedInfo = getDaysAgoText(updatedAt);

  return (
    <VendorShell>
      <div className="bg-card rounded-3xl border border-border p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-4 border-b border-border-subtle">
          <div>
            <h2 className="font-serif font-bold text-xl text-foreground flex items-center gap-2">
              <CalendarIcon className="w-5 h-5 text-primary shrink-0" />
              <span>Tap-to-Toggle Availability Manager</span>
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Click any calendar date to cycle:{" "}
              <span className="font-bold text-success">Available</span> ➔{" "}
              <span className="font-bold text-accent-dark">Tentative</span> ➔{" "}
              <span className="font-bold text-destructive">Booked</span>. Updates your last-updated timestamp immediately.
            </p>
            {data?.listing?.title && (
              <p className="text-xs text-muted-foreground mt-0.5">
                Active listing: <span className="font-semibold text-foreground">{data.listing.title}</span>
              </p>
            )}
          </div>

          {/* Listing Switcher */}
          {vendorListings.length > 0 && (
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <label htmlFor="calendar-listing-select" className="text-xs font-bold text-muted-foreground shrink-0">
                Listing:
              </label>
              <Select
                value={listingId}
                onValueChange={(nextListingId) =>
                  navigate({
                    to: "/vendor/calendar/$listingId",
                    params: { listingId: nextListingId },
                  })
                }
              >
                <SelectTrigger
                  id="calendar-listing-select"
                  className="w-full sm:w-64 rounded-xl border-border bg-muted/40 text-xs font-semibold text-foreground"
                >
                  <SelectValue placeholder="Select a listing" />
                </SelectTrigger>
                <SelectContent>
                  {vendorListings.map((l: any) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {/* Month Navigation & Quick Summary Counts */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-muted/40 p-3.5 rounded-2xl border border-border">
          <div className="flex items-center justify-between sm:justify-start gap-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={monthOffset <= 0}
                onClick={() => setMonthOffset((prev) => Math.max(0, prev - 1))}
                className="p-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground transition-colors shadow-2xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                title="Previous Month"
                aria-label="Previous Month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-serif font-bold text-base sm:text-lg text-foreground px-2 min-w-[140px] text-center">
                {monthName}
              </span>
              <button
                type="button"
                disabled={monthOffset >= MAX_FORWARD_MONTHS}
                onClick={() => setMonthOffset((prev) => Math.min(MAX_FORWARD_MONTHS, prev + 1))}
                className="p-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground transition-colors shadow-2xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                title="Next Month"
                aria-label="Next Month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {monthOffset !== 0 && (
              <button
                type="button"
                onClick={() => setMonthOffset(0)}
                className="text-xs font-bold text-primary hover:text-primary-dark underline cursor-pointer"
              >
                Current Month
              </button>
            )}
          </div>

          {/* Quick Summary Counts (from today onward in visible month) */}
          <div className="flex items-center gap-2 text-xs flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-success-subtle text-success font-bold">
              <span className="w-2 h-2 rounded-full bg-success" />
              <span>{activeSummaryCounts.available} Available</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-accent-subtle text-accent-dark font-bold">
              <span className="w-2 h-2 rounded-full bg-accent" />
              <span>{activeSummaryCounts.tentative} Tentative</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-destructive-subtle text-destructive font-bold">
              <span className="w-2 h-2 rounded-full bg-destructive" />
              <span>{activeSummaryCounts.booked} Booked</span>
            </span>
          </div>
        </div>

        {/* 7-Column Month Grid */}
        <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-xs">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div
              key={d}
              className="text-[10px] sm:text-[11px] font-extrabold text-muted-foreground uppercase tracking-wider py-1"
            >
              {d}
            </div>
          ))}

          {Array.from({ length: firstDayIndex }).map((_, i) => (
            <div key={`empty-${i}`} className="p-1 sm:p-2 opacity-0 pointer-events-none" />
          ))}

          {calendarDays.map(({ dayNum, dateStr, isPast, status }) => {
            const ui = STATE_UI[status];
            return (
              <button
                key={dateStr}
                type="button"
                disabled={mutation.isPending || isPast}
                onClick={() => mutation.mutate({ date: dateStr, state: NEXT[status] ?? "available" })}
                title={isPast ? `${dateStr}: Past date` : `${dateStr}: ${status.toUpperCase()} (Tap to toggle)`}
                className={`min-w-0 p-1 sm:p-2 rounded-xl sm:rounded-2xl border flex flex-col items-center justify-center gap-0.5 sm:gap-1 min-h-[44px] sm:min-h-[52px] transition-all select-none overflow-hidden ${
                  isPast
                    ? "bg-muted/40 border-border-subtle text-muted-foreground opacity-45 cursor-not-allowed"
                    : `${ui.cellClass} cursor-pointer active:scale-95`
                }`}
              >
                <span className="font-sans font-bold text-xs sm:text-sm text-foreground leading-none">
                  {dayNum}
                </span>
                <span
                  className={`font-sans font-semibold text-[7px] sm:text-[9px] tracking-normal leading-tight whitespace-nowrap truncate w-full text-center block ${
                    isPast ? "text-muted-foreground" : ui.textClass
                  }`}
                >
                  {isPast ? "Past" : ui.label}
                </span>
              </button>
            );
          })}
        </div>

        <div className="p-3 bg-muted/40 rounded-xl border border-border flex flex-wrap justify-between items-center gap-2 text-xs text-muted-foreground">
          <span>
            Last Updated: <strong className="text-foreground">{formatLastUpdatedLabel(lastUpdatedInfo.text)}</strong>
          </span>
          <span className="text-[11px] text-primary font-semibold">⚡ Auto-saved to live marketplace</span>
        </div>
      </div>
    </VendorShell>
  );
}
