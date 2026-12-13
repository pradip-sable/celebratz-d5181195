import { useMemo, useState } from "react";
import { addMonths, format, getDay, getDaysInMonth, startOfMonth } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { AvailabilityState } from "@/lib/pricing";

const WEEKDAY_HEADERS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;
const DEFAULT_MAX_FORWARD_MONTHS = 12;

const STATE_UI: Record<
  AvailabilityState,
  { cellClass: string; textClass: string; label: string; ariaLabel: string }
> = {
  available: {
    cellClass: "bg-success-subtle text-success border-success/20",
    textClass: "text-success",
    label: "Available",
    ariaLabel: "Available",
  },
  tentative: {
    cellClass: "bg-accent-subtle text-accent-dark border-accent/30",
    textClass: "text-accent-dark",
    label: "Tentative",
    ariaLabel: "Tentative",
  },
  booked: {
    cellClass: "bg-destructive-subtle text-destructive border-destructive/20",
    textClass: "text-destructive",
    label: "Booked",
    ariaLabel: "Booked",
  },
  unknown: {
    cellClass: "bg-muted text-muted-foreground border-border",
    textClass: "text-muted-foreground",
    label: "Check",
    ariaLabel: "Check with vendor",
  },
};

export interface AvailabilityMonthGridProps {
  getDateState: (dateKey: string) => AvailabilityState;
  maxForwardMonths?: number;
  showUnknownLegend?: boolean;
}

/**
 * Shared read-only calendar month grid for listing and package availability views.
 * Anchors all calculations to local calendar dates so yyyy-MM-dd keys align with India/local dates.
 */
export function AvailabilityMonthGrid({
  getDateState,
  maxForwardMonths = DEFAULT_MAX_FORWARD_MONTHS,
  showUnknownLegend = false,
}: AvailabilityMonthGridProps) {
  const [monthOffset, setMonthOffset] = useState(0);

  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => format(today, "yyyy-MM-dd"), [today]);
  const baseMonthStart = useMemo(() => startOfMonth(today), [today]);

  const visibleMonthDate = useMemo(
    () => addMonths(baseMonthStart, monthOffset),
    [baseMonthStart, monthOffset],
  );

  const monthTitle = format(visibleMonthDate, "MMMM yyyy");
  const daysInMonth = getDaysInMonth(visibleMonthDate);
  const firstDayIndex = getDay(visibleMonthDate);

  const calendarDays = useMemo(() => {
    const year = visibleMonthDate.getFullYear();
    const month = visibleMonthDate.getMonth();

    return Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      const cellDate = new Date(year, month, dayNum);
      const dateStr = format(cellDate, "yyyy-MM-dd");
      const readableDate = format(cellDate, "d MMMM yyyy");
      const isPast = dateStr < todayStr;
      const isToday = dateStr === todayStr;
      const state: AvailabilityState | null = isPast ? null : getDateState(dateStr);

      return {
        dayNum,
        dateStr,
        readableDate,
        isPast,
        isToday,
        state,
      };
    });
  }, [visibleMonthDate, daysInMonth, todayStr, getDateState]);

  return (
    <div className="mt-4 space-y-4">
      {/* Month Navigation Bar (responsive so Current Month never overflows 360px viewports) */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/40 p-3 rounded-2xl border border-border">
        <div className="flex items-center justify-between gap-1.5 w-full sm:w-auto min-w-0">
          <button
            type="button"
            disabled={monthOffset <= 0}
            onClick={() => setMonthOffset((prev) => Math.max(0, prev - 1))}
            className="p-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground transition-colors shadow-2xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            title="Previous month"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <span className="font-serif font-bold text-sm sm:text-base text-foreground px-2 flex-1 sm:flex-none sm:min-w-[140px] text-center truncate">
            {monthTitle}
          </span>

          <button
            type="button"
            disabled={monthOffset >= maxForwardMonths}
            onClick={() => setMonthOffset((prev) => Math.min(maxForwardMonths, prev + 1))}
            className="p-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground transition-colors shadow-2xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            title="Next month"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {monthOffset !== 0 && (
          <button
            type="button"
            onClick={() => setMonthOffset(0)}
            className="text-xs font-bold text-primary hover:text-primary-dark underline cursor-pointer shrink-0"
          >
            Current Month
          </button>
        )}
      </div>

      {/* 7-Column Month Grid */}
      <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-xs">
        {WEEKDAY_HEADERS.map((weekday) => (
          <div
            key={weekday}
            className="text-[10px] sm:text-[11px] font-extrabold text-muted-foreground uppercase tracking-wider py-1"
          >
            {weekday}
          </div>
        ))}

        {Array.from({ length: firstDayIndex }).map((_, idx) => (
          <div
            key={`empty-${idx}`}
            aria-hidden="true"
            className="p-1 sm:p-2 opacity-0 pointer-events-none"
          />
        ))}

        {calendarDays.map(({ dayNum, dateStr, readableDate, isPast, isToday, state }) => {
          if (isPast || state === null) {
            return (
              <div
                key={dateStr}
                aria-label={`${readableDate}, Past date`}
                title={`${dateStr}: Past date`}
                className="min-w-0 p-1 sm:p-2 rounded-xl sm:rounded-2xl border bg-muted/40 border-border-subtle text-muted-foreground opacity-45 flex flex-col items-center justify-center min-h-[44px] sm:min-h-[52px] select-none overflow-hidden"
              >
                <span className="font-sans font-bold text-xs sm:text-sm leading-none">{dayNum}</span>
              </div>
            );
          }

          const ui = STATE_UI[state];
          const ariaText = `${readableDate}, ${ui.ariaLabel}`;

          return (
            <div
              key={dateStr}
              aria-label={ariaText}
              title={ariaText}
              className={`min-w-0 p-1 sm:p-2 rounded-xl sm:rounded-2xl border flex flex-col items-center justify-center gap-0.5 sm:gap-1 min-h-[44px] sm:min-h-[52px] select-none overflow-hidden ${ui.cellClass} ${
                isToday ? "ring-2 ring-primary/60 border-primary/50" : ""
              }`}
            >
              <span className="font-sans font-bold text-xs sm:text-sm text-foreground leading-none">
                {dayNum}
              </span>
              <span
                className={`font-sans font-semibold text-[6.5px] sm:text-[9px] tracking-normal leading-tight whitespace-nowrap truncate w-full text-center block ${ui.textClass}`}
              >
                {ui.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-success shrink-0" />
          <span>Available</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-accent shrink-0" />
          <span>Tentative</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-destructive shrink-0" />
          <span>Booked</span>
        </span>
        {showUnknownLegend && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground shrink-0" />
            <span>Check with vendor (calendar not updated recently)</span>
          </span>
        )}
      </div>
    </div>
  );
}
