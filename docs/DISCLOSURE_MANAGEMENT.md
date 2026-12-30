# Disclosure Management & Resolution (Phase R2)

- **Tables:** `disclosures`, `disclosure_versions` (`category`, `title`, `disclosureText`, `language`, `applicableVertical`, `contentCategory`, `applicableChannel`, `effectiveFrom`, `effectiveTo`).
- **Versioning:** Approved versions are immutable; new approvals supersede prior approved versions and emit `disclosure.superseded`. Withdrawn disclosures emit `disclosure.withdrawn`.
- **Resolver:** `resolveApplicableDisclosures` returns active approved disclosures matching vertical, language, category, channel, and effective window, or reports `missingConfiguredRequirements` without inventing fallback text.

