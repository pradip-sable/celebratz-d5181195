import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { getVendorLeads } from "@/lib/vendor.functions";
import { updateRequestStatus, sendRequestMessage } from "@/lib/dashboard.functions";
import { formatInr } from "@/lib/pricing";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { VendorShell } from "@/components/VendorShell";
import {
  Loader2,
  Phone,
  CalendarDays,
  MessageSquare,
  Sparkles,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Inbox,
  Layers,
  Gift,
  Check,
  Lock,
} from "lucide-react";

type VendorLeadsData = Awaited<ReturnType<typeof getVendorLeads>>;
type VendorLead = VendorLeadsData["leads"][number];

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

export const Route = createFileRoute("/_authenticated/vendor/leads")({
  component: VendorLeads,
  head: () => ({
    meta: [
      { title: "Leads & enquiries | Celebratz" },
      { name: "description", content: "Review booking requests and enquiries from customers on Celebratz." },
      { property: "og:title", content: "Leads & enquiries | Celebratz" },
      { property: "og:description", content: "Review booking requests and enquiries from customers on Celebratz." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

const FILTERS = [
  { value: "all", label: "All" },
  { value: "new", label: "New" },
  { value: "accepted", label: "Accepted" },
  { value: "declined", label: "Declined" },
  { value: "closed", label: "Closed" },
];

function VendorLeads() {
  const fetchLeads = useServerFn(getVendorLeads);
  const setStatus = useServerFn(updateRequestStatus);
  const sendReply = useServerFn(sendRequestMessage);
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("all");
  const [listingFilter, setListingFilter] = useState("all");

  const { data, isLoading } = useQuery({ queryKey: ["vendor-leads"], queryFn: () => fetchLeads() });

  const statusMutation = useMutation({
    mutationFn: (vars: { requestId: string; status: "accepted" | "declined" | "closed"; note?: string | undefined }) =>
      setStatus({ data: vars }),
    onSuccess: () => {
      toast.success("Lead updated");
      queryClient.invalidateQueries({ queryKey: ["vendor-leads"] });
      queryClient.invalidateQueries({ queryKey: ["vendor-dashboard"] });
    },
    onError: (e: unknown) => toast.error(getErrorMessage(e, "Could not update lead")),
  });

  const replyMutation = useMutation({
    mutationFn: (vars: { requestId: string; body: string }) =>
      sendReply({ data: vars }),
    onSuccess: () => {
      toast.success("Reply sent to customer");
      queryClient.invalidateQueries({ queryKey: ["vendor-leads"] });
      queryClient.invalidateQueries({ queryKey: ["vendor-dashboard"] });
    },
    onError: (e: unknown) => toast.error(getErrorMessage(e, "Could not send reply")),
  });

  const allLeads = data?.leads ?? [];

  const listingOptions = useMemo(() => {
    const map = new Map<string, { id: string; title: string; count: number }>();
    for (const lead of allLeads) {
      const listingId = lead.listing?.id;
      if (!listingId) continue;
      const existing = map.get(listingId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(listingId, {
          id: listingId,
          title: lead.listing?.title || "Listing",
          count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [allLeads]);

  const statusCounts = useMemo(() => {
    const counts = {
      all: allLeads.length,
      new: 0,
      accepted: 0,
      declined: 0,
      closed: 0,
    };
    for (const lead of allLeads) {
      if (
        lead.status === "new" ||
        lead.status === "accepted" ||
        lead.status === "declined" ||
        lead.status === "closed"
      ) {
        counts[lead.status] += 1;
      }
    }
    return counts;
  }, [allLeads]);

  if (isLoading) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!data?.vendor) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h1 className="font-serif text-2xl font-semibold">Set up your business first</h1>
        <p className="mt-2 text-sm text-muted-foreground">Create your vendor profile to start receiving leads.</p>
        <Button asChild className="mt-6 rounded-xl">
          <Link to="/vendor">Go to vendor hub</Link>
        </Button>
      </div>
    );
  }

  const leads = allLeads.filter((l) => {
    const matchesStatus = filter === "all" || l.status === filter;
    const matchesListing = listingFilter === "all" || l.listing?.id === listingFilter;
    return matchesStatus && matchesListing;
  });

  const pendingLeadsCount = statusCounts.new ?? 0;

  return (
    <VendorShell>
      <div className="space-y-4">
        {/* Header & Filter Controls Bar */}
        <div className="bg-card rounded-2xl border border-border p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <h2 className="font-serif font-bold text-xl text-foreground flex items-center gap-2 flex-wrap">
                <span>Client Inquiries &amp; Booking Requests</span>
                {pendingLeadsCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-accent-subtle text-accent-dark border border-accent/40">
                    {pendingLeadsCount} Pending Action
                  </span>
                )}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Accept a lead to unlock the review request after the event date, or decline to keep your pipeline clean.
              </p>
            </div>

            {/* Listing / Service Selector Filter */}
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <label htmlFor="lead-listing-filter" className="text-xs font-semibold text-muted-foreground shrink-0">
                Filter by Listing:
              </label>
              <Select value={listingFilter} onValueChange={setListingFilter}>
                <SelectTrigger
                  id="lead-listing-filter"
                  className="w-full sm:w-64 rounded-xl border-border bg-muted/40 text-xs font-medium text-foreground"
                >
                  <SelectValue placeholder="All Listings & Services" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    All Listings &amp; Services ({allLeads.length} {allLeads.length === 1 ? "lead" : "leads"})
                  </SelectItem>
                  {listingOptions.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.title} ({item.count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Status Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border-subtle">
            <span className="text-xs font-bold text-muted-foreground mr-1">Status:</span>
            {FILTERS.map((f) => {
              const count = statusCounts[f.value as keyof typeof statusCounts] ?? 0;
              return (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => setFilter(f.value)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    filter === f.value
                      ? "bg-primary-dark text-primary-foreground shadow-2xs"
                      : "bg-muted text-foreground hover:bg-muted/80"
                  }`}
                >
                  <span>{f.label}</span>
                  <span className="text-[10px] opacity-80">({count})</span>
                </button>
              );
            })}
          </div>
        </div>

        {leads.length === 0 ? (
          <div className="bg-card rounded-2xl border border-border p-12 text-center text-xs text-muted-foreground space-y-2">
            <Inbox className="w-8 h-8 text-muted-foreground mx-auto" />
            <p className="font-semibold text-foreground text-sm">No inquiries match the selected filter.</p>
            {filter !== "all" || listingFilter !== "all" ? (
              <button
                type="button"
                onClick={() => {
                  setFilter("all");
                  setListingFilter("all");
                }}
                className="text-primary font-bold underline cursor-pointer"
              >
                Clear filters to view all {allLeads.length} inquiries
              </button>
            ) : (
              <p>No leads received yet.</p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {leads.map((lead) => (
              <VendorLeadCard
                key={lead.id}
                lead={lead}
                vendorBusinessName={data.vendor?.business_name}
                onUpdateStatus={(status, note) =>
                  statusMutation.mutate({ requestId: lead.id, status, note: note || undefined })
                }
                onSendReply={(body, reset) =>
                  replyMutation.mutate({ requestId: lead.id, body }, { onSuccess: reset })
                }
                isUpdating={statusMutation.isPending}
                isReplying={replyMutation.isPending}
              />
            ))}
          </div>
        )}
      </div>
    </VendorShell>
  );
}

interface VendorLeadCardProps {
  lead: VendorLead;
  vendorBusinessName?: string | null | undefined;
  onUpdateStatus: (status: "accepted" | "declined" | "closed", note?: string) => void;
  onSendReply: (body: string, reset: () => void) => void;
  isUpdating: boolean;
  isReplying: boolean;
}

function VendorLeadCard({
  lead,
  vendorBusinessName,
  onUpdateStatus,
  onSendReply,
  isUpdating,
  isReplying,
}: VendorLeadCardProps) {
  const [decisionNote, setDecisionNote] = useState("");
  const [replyText, setReplyText] = useState("");

  const title = lead.listing?.title || lead.package?.name || "Booking Request";
  const packageSummary = lead.package_summary;
  const attachedTier = lead.tier;
  const hasHighlightedPackage = Boolean(packageSummary || attachedTier);
  const rawDigits = lead.phone_snapshot ? String(lead.phone_snapshot).replace(/\D/g, "") : "";
  const cleanDigits = rawDigits.length >= 10 ? rawDigits.slice(-10) : "";
  const waContext = lead.package?.name
    ? ` (${lead.package.name} package)`
    : attachedTier?.name
      ? ` (${attachedTier.name} tier)`
      : "";
  const waMessage = encodeURIComponent(
    `Hello ${lead.customer_name || "there"}, this is ${vendorBusinessName || "us"} regarding your Celebratz request for ${lead.event_type || "your celebration"}${lead.event_date ? ` on ${lead.event_date}` : ""}${waContext}. We have accepted your request and would love to coordinate next steps with you!`,
  );

  const packageHasPricedComponent = packageSummary
    ? packageSummary.components.some((c) => c.price != null)
    : false;
  const packageSavingsPct =
    packageSummary && packageSummary.base > 0 && packageSummary.discount > 0
      ? Math.round((packageSummary.discount / packageSummary.base) * 100)
      : 0;

  return (
    <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-bold text-base text-foreground">{lead.customer_name ?? "Guest Customer"}</p>
          <p className="text-sm text-muted-foreground">{title}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">
            {lead.kind === "booking_request" ? "Booking Request" : "Enquiry"}
          </Badge>
          {lead.status === "new" && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-warning/15 text-warning border border-warning/30">
              <Clock className="w-3 h-3" /> New
            </span>
          )}
          {lead.status === "accepted" && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-success-subtle text-success border border-success/30">
              <CheckCircle2 className="w-3 h-3" /> Accepted
            </span>
          )}
          {lead.status === "declined" && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-destructive-subtle text-destructive border border-destructive/30">
              <XCircle className="w-3 h-3" /> Declined
            </span>
          )}
          {lead.status === "closed" && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-muted text-muted-foreground border border-border">
              <AlertCircle className="w-3 h-3" /> Closed
            </span>
          )}
        </div>
      </div>

      {/* Highlighted Package / Tier Block */}
      {hasHighlightedPackage && packageSummary && (
        <div className="p-3.5 rounded-xl border bg-gradient-to-r from-accent-subtle/90 via-primary-subtle/40 to-muted/40 border-accent/90 space-y-2.5 shadow-2xs">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-primary text-accent flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs mt-0.5">
                <Layers className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-primary-dark bg-primary-subtle/90 px-2 py-0.5 rounded-md inline-block">
                  Multi-Service Combo
                </span>
                <h4 className="font-serif font-bold text-sm text-foreground mt-1 truncate">
                  {lead.package?.name || "Multi-Service Combo"}
                </h4>
              </div>
            </div>

            <div className="text-left sm:text-right bg-card px-3 py-1.5 rounded-xl border border-accent/30 shadow-2xs shrink-0">
              <span className="text-[9px] uppercase font-bold text-muted-foreground block">
                Selected Package Value
              </span>
              <span className="font-serif font-extrabold text-sm sm:text-base text-primary-dark">
                {packageHasPricedComponent ? formatInr(packageSummary.total) : "Custom Quote"}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-accent/40 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <span className="text-[10px] font-bold uppercase text-primary-dark tracking-wider flex items-center gap-1">
                <Layers className="w-3 h-3 text-primary" />
                Bundled Inclusions ({packageSummary.components.length}{" "}
                {packageSummary.components.length === 1 ? "Service" : "Services"})
              </span>
              {packageSummary.base > 0 && packageSummary.discount > 0 && (
                <span className="text-[10px] font-bold text-success bg-success-subtle px-2 py-0.5 rounded-md border border-success/20">
                  Save {formatInr(packageSummary.discount)} ({packageSavingsPct}% OFF)
                </span>
              )}
            </div>

            {packageSummary.components.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {packageSummary.components.map((comp) => (
                  <div
                    key={comp.listing_id}
                    className="text-[11px] bg-card border border-accent/40 px-2.5 py-1.5 rounded-lg text-foreground flex items-center justify-between gap-2 shadow-2xs min-w-0"
                  >
                    <div className="min-w-0 truncate">
                      {comp.category_name && (
                        <span className="font-bold text-primary uppercase text-[9px] mr-1.5">
                          {comp.category_name}:
                        </span>
                      )}
                      <span className="font-medium text-foreground">{comp.title}</span>
                    </div>
                    <span className="text-[10px] font-bold text-muted-foreground shrink-0 font-serif">
                      {comp.price != null ? formatInr(comp.price) : "Price on request"}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">No component breakdown available.</p>
            )}
          </div>
        </div>
      )}

      {hasHighlightedPackage && !packageSummary && attachedTier && (
        <div className="p-3.5 rounded-xl border bg-gradient-to-r from-accent-subtle/90 via-primary-subtle/40 to-muted/40 border-accent/90 space-y-2.5 shadow-2xs">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-primary text-accent flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs mt-0.5">
                <Gift className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-primary-dark bg-primary-subtle/90 px-2 py-0.5 rounded-md inline-block">
                  Attached Pricing Tier
                </span>
                <h4 className="font-serif font-bold text-sm text-foreground mt-1 break-words">
                  {attachedTier.name}
                </h4>
                {attachedTier.description && (
                  <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                    {attachedTier.description}
                  </p>
                )}
              </div>
            </div>

            <div className="text-left sm:text-right bg-card px-3 py-1.5 rounded-xl border border-accent/30 shadow-2xs shrink-0">
              <span className="text-[9px] uppercase font-bold text-muted-foreground block">
                Selected Package Value
              </span>
              <span className="font-serif font-extrabold text-sm sm:text-base text-primary-dark">
                {attachedTier.price != null ? formatInr(attachedTier.price) : "Custom Quote"}
              </span>
            </div>
          </div>

          {(attachedTier.features ?? []).length > 0 && (
            <div className="pt-2 border-t border-accent/40 text-xs">
              <span className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider block mb-1.5">
                Package Inclusions:
              </span>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-foreground">
                {(attachedTier.features ?? []).map((feat, idx) => (
                  <li key={`${attachedTier.id}_feat_${idx}`} className="flex items-start gap-1.5 min-w-0">
                    <Check className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                    <span className="min-w-0 break-words">{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2 pt-1">
        {lead.event_type && (
          <span className="flex items-center gap-2 font-medium text-foreground">
            <Sparkles className="h-4 w-4 text-accent shrink-0" />
            Celebration: {lead.event_type}
          </span>
        )}
        {lead.event_date && (
          <span className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 shrink-0" /> Event Date: {lead.event_date}
          </span>
        )}
        {lead.visit_date && (
          <span className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 shrink-0" /> Preferred Visit: {lead.visit_date}
            {lead.visit_time ? ` at ${String(lead.visit_time).slice(0, 5)}` : ""}
          </span>
        )}
        {lead.guest_count && <span>Estimated Guests: ~{lead.guest_count}</span>}
        {!lead.phone_hidden && lead.phone_snapshot ? (
          <a href={`tel:${lead.phone_snapshot}`} className="flex items-center gap-2 text-primary font-medium hover:underline">
            <Phone className="h-4 w-4 shrink-0" /> {lead.phone_snapshot}
          </a>
        ) : lead.phone_hidden ? (
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              {lead.status === "new" ? "Phone shared when you accept" : "Phone not shared"}
            </span>
          </span>
        ) : null}
      </div>

      {lead.message && (
        <div className="rounded-xl bg-muted/40 p-3 text-xs border border-border text-foreground">
          <div className="flex gap-2">
            <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div>
              <span className="font-bold text-foreground">Initial Enquiry:</span> "{lead.message}"
            </div>
          </div>
        </div>
      )}

      {/* Decision form for new leads */}
      {lead.status === "new" && (
        <div className="space-y-3 pt-3 border-t border-border">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
              Response Note to Customer (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Dates available! Let's arrange a walkthrough or call..."
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
              className="w-full bg-muted/40 border border-border rounded-xl p-2.5 text-xs text-foreground outline-hidden focus:border-primary focus:bg-card resize-none"
            />
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              className="rounded-xl text-xs font-bold"
              disabled={isUpdating}
              onClick={() => {
                onUpdateStatus("accepted", decisionNote.trim());
                setDecisionNote("");
              }}
            >
              Accept Lead
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="rounded-xl text-xs font-bold"
              disabled={isUpdating}
              onClick={() => {
                onUpdateStatus("declined", decisionNote.trim());
                setDecisionNote("");
              }}
            >
              Decline
            </Button>
          </div>
        </div>
      )}

      {lead.status === "accepted" && (
        <div className="flex items-center justify-between flex-wrap gap-2 pt-3 border-t border-border-subtle">
          <div className="flex items-center gap-2 flex-wrap">
            {lead.phone_snapshot && (
              <a
                href={`tel:${lead.phone_snapshot}`}
                className="px-3.5 py-2 bg-muted hover:bg-muted/80 text-foreground rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-border cursor-pointer"
              >
                <Phone className="w-3.5 h-3.5 text-primary" />
                <span>Call Client ({lead.phone_snapshot})</span>
              </a>
            )}
            {cleanDigits && (
              <a
                href={`https://wa.me/91${cleanDigits}?text=${waMessage}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 bg-success hover:bg-success/90 text-success-foreground rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Chat on WhatsApp</span>
              </a>
            )}
            {!lead.phone_snapshot && !cleanDigits && (
              <span className="text-xs text-muted-foreground">No customer phone available</span>
            )}
          </div>

          <Button
            size="sm"
            variant="outline"
            className="rounded-xl text-xs font-semibold"
            disabled={isUpdating}
            onClick={() => onUpdateStatus("closed")}
          >
            Mark as closed
          </Button>
        </div>
      )}

      {/* Message Thread History */}
      <div className="pt-3 border-t border-border space-y-3">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          Conversation & Updates
        </h4>

        {(lead.request_messages ?? []).length > 0 ? (
          <div className="space-y-2">
            {lead.request_messages.map((msg) => {
              const isCustomer = msg.sender_id === lead.customer_id;
              return (
                <div
                  key={msg.id}
                  className={`rounded-xl p-3 text-xs border ${
                    isCustomer
                      ? "bg-muted/40 border-border text-foreground"
                      : "bg-primary-subtle/40 border-primary/20 text-foreground"
                  }`}
                >
                  <div className="flex justify-between items-center mb-1 text-[11px] text-muted-foreground">
                    <span className="font-bold text-foreground">
                      {isCustomer ? lead.customer_name || "Customer" : "You (Vendor)"}
                    </span>
                    <span>
                      {msg.created_at
                        ? new Date(msg.created_at).toLocaleString("en-IN", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })
                        : ""}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap">{msg.body}</p>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">No follow-up messages yet.</p>
        )}

        {/* Small Reply Box */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!replyText.trim()) return;
            onSendReply(replyText.trim(), () => setReplyText(""));
          }}
          className="flex gap-2 pt-1"
        >
          <input
            type="text"
            placeholder="Type a message or update to the customer..."
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            className="flex-1 bg-muted/40 border border-border rounded-xl px-3 py-2 text-xs text-foreground outline-hidden focus:border-primary focus:bg-card"
          />
          <Button
            type="submit"
            size="sm"
            className="rounded-xl text-xs font-bold shrink-0"
            disabled={isReplying || !replyText.trim()}
          >
            {isReplying && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
            Send Reply
          </Button>
        </form>
      </div>
    </div>
  );
}
