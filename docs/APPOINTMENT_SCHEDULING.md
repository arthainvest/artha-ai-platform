# Availability, Timezones & Appointment Booking (Phase R6)

## Architecture (`src/modules/appointments/`)
- **Appointment Types (`appointment_types`)**: Configurable duration, before/after buffers, mode (`phone_call`, `video_meeting`, `in_person`), notice, horizon, and public bookability.
- **Timezone & DST Handling (`timezone.ts`)**: Stores UTC timestamps in PostgreSQL while converting recurring `availability_rules` and `availability_exceptions` in IANA timezones (rejecting nonexistent DST spring-forward local times).
- **Double-Booking Prevention**:
  1. PostgreSQL `btree_gist` exclusion constraint (`excl_appointments_no_overlap` on `tstzrange(buffered_starts_at, buffered_ends_at, '[)')`) for `pending_confirmation` and `confirmed` appointments.
  2. Transaction-local `pg_advisory_xact_lock(hashtext(professional_id))` + slot revalidation.
- **Atomic Rescheduling & Cancellation**: `rescheduleAppointmentAtomic` and `cancelAppointment` atomically update the appointment, cancel obsolete pending `appointment_reminders` (`24h`, `1h`), and schedule fresh reminders.
- **Customer Management Tokens**: High-entropy bearer tokens stored exclusively as SHA-256 hashes in `appointment_management_tokens`, served with `Cache-Control: no-store` and `Referrer-Policy: no-referrer`.

