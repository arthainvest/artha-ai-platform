import { ValidationError } from "@/modules/authorization/authorization.errors";
import { localDateMinuteToUtc } from "@/modules/appointments/timezone";

export interface MetricDefinition {
  id: string;
  displayName: string;
  description: string;
  numerator: string;
  denominator: string | null;
  timeBasis: "occurred_at" | "created_at" | "completed_at";
  sourceRecords: string[];
  limitations: string;
}

export const METRIC_DEFINITIONS: Readonly<Record<string, MetricDefinition>> = {
  page_views: {
    id: "page_views",
    displayName: "Trust Page Views",
    description: "Client-observed page render events on published Trust Pages.",
    numerator: "COUNT(analytics_events WHERE event_type = 'trust_page.viewed')",
    denominator: null,
    timeBasis: "occurred_at",
    sourceRecords: ["analytics_events"],
    limitations: "Excludes previews; subject to client blockers and bot noise.",
  },
  measured_sessions: {
    id: "measured_sessions",
    displayName: "Measured Sessions",
    description: "Distinct opaque first-party anonymous sessions observed.",
    numerator: "COUNT(DISTINCT session_id)",
    denominator: null,
    timeBasis: "occurred_at",
    sourceRecords: ["analytics_sessions"],
    limitations: "Measured sessions are not equivalent to unique people.",
  },
  cta_clicks: {
    id: "cta_clicks",
    displayName: "CTA Clicks",
    description: "Clicks on configured Trust Page CTAs.",
    numerator: "COUNT(analytics_events WHERE event_type IN ('cta.clicked', 'whatsapp_cta.clicked'))",
    denominator: null,
    timeBasis: "occurred_at",
    sourceRecords: ["analytics_events"],
    limitations: "Click counts do not prove external message delivery.",
  },
  whatsapp_cta_clicks: {
    id: "whatsapp_cta_clicks",
    displayName: "WhatsApp CTA Clicks",
    description: "Clicks on approved wa.me click-to-chat links.",
    numerator: "COUNT(analytics_events WHERE event_type = 'whatsapp_cta.clicked')",
    denominator: null,
    timeBasis: "occurred_at",
    sourceRecords: ["analytics_events"],
    limitations: "Does not imply WhatsApp messages were sent or replied to.",
  },
  enquiries_received: {
    id: "enquiries_received",
    displayName: "Enquiries Received",
    description: "Authoritative public enquiry submissions persisted.",
    numerator: "COUNT(enquiry_submissions)",
    denominator: null,
    timeBasis: "created_at",
    sourceRecords: ["enquiry_submissions"],
    limitations: "Includes all valid non-spam submissions.",
  },
  new_leads: {
    id: "new_leads",
    displayName: "New Leads",
    description: "New lead records created in the reporting period.",
    numerator: "COUNT(leads)",
    denominator: null,
    timeBasis: "created_at",
    sourceRecords: ["leads"],
    limitations: "Reused leads from repeat enquiries are not double-counted.",
  },
  qualified_leads: {
    id: "qualified_leads",
    displayName: "Qualified Leads",
    description: "Leads reaching qualified status or beyond.",
    numerator: "COUNT(leads WHERE status IN ('qualified', 'appointment_scheduled', 'converted'))",
    denominator: "COUNT(leads)",
    timeBasis: "created_at",
    sourceRecords: ["leads"],
    limitations: "Cohort-based on leads created in period.",
  },
  converted_leads: {
    id: "converted_leads",
    displayName: "Converted Leads",
    description: "Leads with explicitly recorded conversion outcome.",
    numerator: "COUNT(leads WHERE status = 'converted')",
    denominator: "COUNT(leads)",
    timeBasis: "created_at",
    sourceRecords: ["leads"],
    limitations: "Does not represent AUM, SIP value, or commission.",
  },
  appointments_booked: {
    id: "appointments_booked",
    displayName: "Appointments Booked",
    description: "Appointments created in the period (reschedules do not inflate).",
    numerator: "COUNT(appointments)",
    denominator: null,
    timeBasis: "created_at",
    sourceRecords: ["appointments"],
    limitations: "Booking does not equal completed consultation or conversion.",
  },
  appointments_completed: {
    id: "appointments_completed",
    displayName: "Appointments Completed",
    description: "Appointments marked completed in the period.",
    numerator: "COUNT(appointments WHERE status = 'completed')",
    denominator: "COUNT(appointments WHERE status IN ('completed', 'no_show'))",
    timeBasis: "occurred_at",
    sourceRecords: ["appointments"],
    limitations: "Excludes cancelled and future pending appointments from completion rate.",
  },
  content_generated: {
    id: "content_generated",
    displayName: "Content Drafts Generated",
    description: "AI-generated or regenerated content versions.",
    numerator: "COUNT(content_versions WHERE source_type IN ('ai_generated', 'regenerated'))",
    denominator: null,
    timeBasis: "created_at",
    sourceRecords: ["content_versions"],
    limitations: "Internal production metric only.",
  },
  content_approved: {
    id: "content_approved",
    displayName: "Content Versions Approved",
    description: "Content versions approved by human compliance review.",
    numerator: "COUNT(content_review_decisions WHERE decision = 'approved')",
    denominator: null,
    timeBasis: "created_at",
    sourceRecords: ["content_review_decisions"],
    limitations: "Internal review approval, not regulatory certification.",
  },
  content_published_on_platform: {
    id: "content_published_on_platform",
    displayName: "Content Authorized for Platform Publication",
    description: "Authorizations issued for supported platform surfaces.",
    numerator: "COUNT(content_publication_authorizations WHERE status = 'authorized')",
    denominator: null,
    timeBasis: "created_at",
    sourceRecords: ["content_publication_authorizations"],
    limitations: "External social impressions/likes/shares are unavailable.",
  },
  follow_up_tasks_completed: {
    id: "follow_up_tasks_completed",
    displayName: "Follow-Up Tasks Completed",
    description: "Follow-up tasks completed in the period.",
    numerator: "COUNT(follow_up_tasks WHERE status = 'completed')",
    denominator: null,
    timeBasis: "completed_at",
    sourceRecords: ["follow_up_tasks"],
    limitations: "Internal advisor task execution metric.",
  },
};

export function computeRate(
  numerator: number,
  denominator: number
): number | null {
  if (denominator <= 0 || !Number.isFinite(numerator) || !Number.isFinite(denominator)) {
    return null;
  }
  return Math.round((numerator / denominator) * 10_000) / 10_000;
}

export function computePeriodComparison(current: number, previous: number) {
  const absoluteChange = current - previous;
  const percentageChange =
    previous > 0
      ? Math.round(((current - previous) / previous) * 10_000) / 100
      : null;
  return {
    current,
    previous,
    absoluteChange,
    percentageChange,
  };
}

export function resolveDateRange(input: {
  preset:
    | "today"
    | "last_7_days"
    | "last_30_days"
    | "current_month"
    | "previous_month"
    | "custom";
  fromDate?: string;
  toDate?: string;
  timezone: string;
  now?: Date;
}): {
  startUtc: Date;
  endUtc: Date;
  prevStartUtc: Date;
  prevEndUtc: Date;
  isPartialPeriod: boolean;
} {
  const now = input.now ?? new Date();
  let startUtc: Date;
  let endUtc: Date;
  let isPartialPeriod = false;

  if (input.preset === "custom") {
    if (!input.fromDate || !input.toDate) {
      throw new ValidationError(
        "fromDate and toDate are required for custom range"
      );
    }
    const s = localDateMinuteToUtc(input.fromDate, 0, input.timezone);
    const e = localDateMinuteToUtc(input.toDate, 23 * 60 + 59, input.timezone);
    if (!s || !e || s.getTime() > e.getTime()) {
      throw new ValidationError("Invalid custom date range");
    }
    startUtc = s;
    endUtc = new Date(e.getTime() + 60_000);
  } else if (input.preset === "today") {
    const dayKey = now.toISOString().slice(0, 10);
    startUtc =
      localDateMinuteToUtc(dayKey, 0, input.timezone) ??
      new Date(now.getTime() - 86_400_000);
    endUtc = now;
    isPartialPeriod = true;
  } else if (input.preset === "last_7_days") {
    endUtc = now;
    startUtc = new Date(now.getTime() - 7 * 86_400_000);
  } else if (input.preset === "current_month") {
    const monthPrefix = now.toISOString().slice(0, 7);
    startUtc =
      localDateMinuteToUtc(`${monthPrefix}-01`, 0, input.timezone) ??
      new Date(now.getTime() - 30 * 86_400_000);
    endUtc = now;
    isPartialPeriod = true;
  } else if (input.preset === "previous_month") {
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth(); // 0-indexed
    const prevYear = month === 0 ? year - 1 : year;
    const prevMonth = month === 0 ? 12 : month;
    const prevPrefix = `${prevYear}-${String(prevMonth).padStart(2, "0")}`;
    const currPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;
    startUtc =
      localDateMinuteToUtc(`${prevPrefix}-01`, 0, input.timezone) ??
      new Date(now.getTime() - 60 * 86_400_000);
    endUtc =
      localDateMinuteToUtc(`${currPrefix}-01`, 0, input.timezone) ?? now;
  } else {
    endUtc = now;
    startUtc = new Date(now.getTime() - 30 * 86_400_000);
  }

  const durationMs = Math.max(60_000, endUtc.getTime() - startUtc.getTime());
  const prevEndUtc = startUtc;
  const prevStartUtc = new Date(startUtc.getTime() - durationMs);

  return { startUtc, endUtc, prevStartUtc, prevEndUtc, isPartialPeriod };
}

