# Testimonial Management (Phase R2)

- **Table:** `testimonials` (`testimonialText`, `displayAttribution`, `source`, `consentEvidenceRef`, `status`, `publicVisibility`).
- **Controls:** `publicVisibility` defaults to `false`; submitters cannot approve their own testimonials; withdrawal immediately clears `publicVisibility` and emits `testimonial.withdrawn`.

