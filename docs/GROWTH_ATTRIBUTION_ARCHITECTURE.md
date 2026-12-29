# Growth Attribution & Analytics Architecture (Phase R0)

## Attribution Funnel
`Content -> Tracked Link Click -> Trust Page View -> Lead Enquiry / WhatsApp CTA Click -> Appointment Booked -> Appointment Attended -> Client Conversion`

## V1 Attribution Model
- **V1 Model:** First-touch and last-touch attribution using explicit query/campaign identifiers (`campaignId`, `contentId`, `contentVersionId`, `trustPageId`) stored on `attribution_records` and linked to `leads` and `appointments`.
- **Privacy & Integrity:** No invasive browser fingerprinting; anonymous page views are never equated with identified customers; WhatsApp CTA clicks (`whatsapp_cta_clicked`) are tracked distinctly from actual WhatsApp conversations; conversions require explicit advisor-recorded evidence.

## V1 Metric Formulas (No Fabricated Estimates)
- `leads_generated`: `COUNT(leads)` in period
- `lead_response_time_median`: Median `(first_advisor_activity_or_reply_at - lead.created_at)`
- `appointments_booked`: `COUNT(appointments)` in period
- `appointment_attendance_rate`: `COUNT(status = 'attended') / COUNT(status IN ('attended', 'no_show'))`
- `lead_conversion_rate`: `COUNT(leads WHERE status = 'converted') / COUNT(leads)`
- `content_approval_rate`: `COUNT(content_approvals WHERE decision = 'approved') / COUNT(content_approvals)`

