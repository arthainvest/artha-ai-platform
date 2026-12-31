import { describe, expect, it } from "vitest";
import { hasPermission } from "@/modules/authorization/roles";
import {
  createAppointmentTypeSchema,
  createAvailabilityExceptionSchema,
  createAvailabilityRuleSchema,
  isValidIanaTimezone,
  publicBookAppointmentSchema,
} from "@/modules/appointments/appointment.schemas";
import { hashManagementToken } from "@/modules/appointments/appointment.service";
import { computeAvailableSlots } from "@/modules/appointments/availability.service";
import {
  getLocalDateParts,
  localDateMinuteToUtc,
} from "@/modules/appointments/timezone";
import {
  normalizeEmail,
  normalizePhone,
} from "@/modules/enquiries/contact-dedup";
import { publicEnquirySchema } from "@/modules/enquiries/enquiry.schemas";

describe("R6 Public Enquiries, Timezone, Availability & Appointments", () => {
  it("validates enquiry schemas, requires privacy acknowledgement, and never defaults marketing consent", () => {
    const valid = publicEnquirySchema.safeParse({
      name: "Rohan Sharma",
      email: "ROHAN@Example.com",
      enquiryCategory: "sip_planning",
      privacyNoticeAcknowledged: true,
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe("rohan@example.com");
      expect(valid.data.marketingConsentGranted).toBe(false);
    }

    // Missing privacy acknowledgement
    expect(
      publicEnquirySchema.safeParse({
        name: "Rohan Sharma",
        email: "rohan@example.com",
        privacyNoticeAcknowledged: false,
      }).success
    ).toBe(false);

    // Missing both email and phone
    expect(
      publicEnquirySchema.safeParse({
        name: "Rohan Sharma",
        privacyNoticeAcknowledged: true,
      }).success
    ).toBe(false);

    // HTML injection rejected
    expect(
      publicEnquirySchema.safeParse({
        name: "Rohan <script>",
        email: "rohan@example.com",
        privacyNoticeAcknowledged: true,
      }).success
    ).toBe(false);

    expect(normalizeEmail("  Test@Domain.IN ")).toBe("test@domain.in");
    expect(normalizePhone("+91 98765-43210")).toBe("919876543210");
  });

  it("handles IANA timezones and rejects nonexistent DST spring-forward local times", () => {
    expect(isValidIanaTimezone("Asia/Kolkata")).toBe(true);
    expect(isValidIanaTimezone("America/New_York")).toBe(true);
    expect(isValidIanaTimezone("Invalid/Timezone")).toBe(false);

    // Asia/Kolkata 09:30 IST = 04:00 UTC
    const istUtc = localDateMinuteToUtc("2026-06-15", 9 * 60 + 30, "Asia/Kolkata");
    expect(istUtc).not.toBeNull();
    expect(istUtc!.toISOString()).toBe("2026-06-15T04:00:00.000Z");
    expect(getLocalDateParts(istUtc!, "Asia/Kolkata").minuteOfDay).toBe(570);

    // America/New_York DST spring-forward 2026-03-08 02:30 does not exist
    const dstGap = localDateMinuteToUtc("2026-03-08", 2 * 60 + 30, "America/New_York");
    expect(dstGap).toBeNull();
  });

  it("computes available slots with buffers, holiday exceptions, and existing appointments", () => {
    const now = new Date("2026-06-15T00:00:00.000Z"); // Monday
    const apptType = {
      id: "type-1",
      organizationId: "org-1",
      professionalId: "prof-1",
      slug: "sip-intro",
      name: "SIP Intro Call",
      description: null,
      durationMinutes: 30,
      bufferBeforeMinutes: 0,
      bufferAfterMinutes: 15,
      mode: "phone_call" as const,
      meetingInstructions: null,
      minNoticeMinutes: 60,
      maxHorizonDays: 30,
      autoConfirm: true,
      isPublicBookable: true,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    const rules = [
      {
        id: "rule-1",
        organizationId: "org-1",
        professionalId: "prof-1",
        timezone: "Asia/Kolkata",
        dayOfWeek: 1, // Monday
        startMinute: 10 * 60, // 10:00 IST (04:30 UTC)
        endMinute: 12 * 60, // 12:00 IST (06:30 UTC)
        effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
        effectiveTo: null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    ];

    // Existing booking 10:00-10:30 IST with 15m buffer -> blocks 10:00 and 10:30 IST slots
    const existingAppointments = [
      {
        bufferedStartsAt: new Date("2026-06-15T04:30:00.000Z"),
        bufferedEndsAt: new Date("2026-06-15T05:15:00.000Z"),
      },
    ];

    const slots = computeAvailableSlots({
      rules,
      exceptions: [],
      existingAppointments,
      appointmentType: apptType,
      fromDate: "2026-06-15",
      toDate: "2026-06-15",
      now,
    });

    // 10:00 and 10:30 IST blocked by existing + buffer; 11:00 and 11:30 IST remain
    expect(slots.map((s) => s.startsAt)).toEqual([
      "2026-06-15T05:30:00.000Z",
      "2026-06-15T06:00:00.000Z",
    ]);

    // Holiday exception removes all slots for that date
    const holidaySlots = computeAvailableSlots({
      rules,
      exceptions: [
        {
          id: "exc-1",
          organizationId: "org-1",
          professionalId: "prof-1",
          exceptionDate: "2026-06-15",
          exceptionType: "holiday",
          customStartMinute: null,
          customEndMinute: null,
          reason: "Public Holiday",
          createdAt: now,
        },
      ],
      existingAppointments: [],
      appointmentType: apptType,
      fromDate: "2026-06-15",
      toDate: "2026-06-15",
      now,
    });
    expect(holidaySlots).toHaveLength(0);
  });

  it("hashes management tokens with SHA-256 and enforces R6 schemas & RBAC", () => {
    const h1 = hashManagementToken("secret-token-123456");
    const h2 = hashManagementToken("secret-token-123456");
    expect(h1).toBe(h2);
    expect(h1).not.toBe("secret-token-123456");
    expect(h1).toHaveLength(64);

    expect(
      createAppointmentTypeSchema.safeParse({
        slug: "intro-call",
        name: "Intro Call",
      }).success
    ).toBe(true);
    expect(
      createAvailabilityRuleSchema.safeParse({
        dayOfWeek: 1,
        startMinute: 600,
        endMinute: 500,
      }).success
    ).toBe(false);
    expect(
      createAvailabilityExceptionSchema.safeParse({
        exceptionDate: "2026-06-15",
        exceptionType: "custom_window",
      }).success
    ).toBe(false);
    expect(
      publicBookAppointmentSchema.safeParse({
        appointmentTypeId: "00000000-0000-4000-8000-000000000001",
        startsAt: "2026-06-15T05:30:00.000Z",
        name: "Asha",
        email: "asha@example.com",
        privacyNoticeAcknowledged: true,
      }).success
    ).toBe(true);

    expect(hasPermission("owner", "appointments:reschedule")).toBe(true);
    expect(hasPermission("agent", "appointments:cancel")).toBe(true);
    expect(hasPermission("viewer", "appointments:create")).toBe(false);
    expect(hasPermission("viewer", "enquiries:manage")).toBe(false);
  });
});

