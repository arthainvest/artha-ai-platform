import type { ConsentRecord } from "./consent.repository";
import type { ConsentChannel, ConsentType } from "./consent.schemas";

export interface EffectiveConsentEvaluation {
  permitted: boolean;
  status: "granted" | "withdrawn" | "pending" | "missing";
  latestRecord: ConsentRecord | null;
  reason: string;
}

function getEffectiveEventTimestamp(record: ConsentRecord): number {
  if (record.status === "withdrawn" && record.withdrawnAt) {
    return record.withdrawnAt.getTime();
  }
  if (record.status === "granted" && record.grantedAt) {
    return record.grantedAt.getTime();
  }
  return record.createdAt.getTime();
}

/**
 * Deterministically orders consent records so the newest event wins and
 * a stale grant can never override a newer withdrawal. If timestamps tie,
 * withdrawal takes precedence over grant, then `createdAt` and `id`.
 */
export function sortConsentRecordsDeterministically(
  records: readonly ConsentRecord[]
): ConsentRecord[] {
  return [...records].sort((a, b) => {
    const timeDiff =
      getEffectiveEventTimestamp(b) - getEffectiveEventTimestamp(a);
    if (timeDiff !== 0) {
      return timeDiff;
    }
    if (a.status !== b.status) {
      if (a.status === "withdrawn") return -1;
      if (b.status === "withdrawn") return 1;
    }
    const createdDiff = b.createdAt.getTime() - a.createdAt.getTime();
    if (createdDiff !== 0) {
      return createdDiff;
    }
    return b.id.localeCompare(a.id);
  });
}

/**
 * Evaluates effective consent for a specific (consentType, channel, purpose)
 * tuple. Defaults to denying when effective consent cannot be established.
 */
export function evaluateEffectiveConsent(
  records: readonly ConsentRecord[],
  criteria: {
    consentType: ConsentType;
    channel: ConsentChannel;
    purpose?: string;
  }
): EffectiveConsentEvaluation {
  const matching = records.filter(
    (r) =>
      r.consentType === criteria.consentType &&
      r.channel === criteria.channel &&
      (criteria.purpose === undefined || r.purpose === criteria.purpose)
  );

  if (matching.length === 0) {
    return {
      permitted: false,
      status: "missing",
      latestRecord: null,
      reason: "no_matching_consent_record",
    };
  }

  const ordered = sortConsentRecordsDeterministically(matching);
  const latest = ordered[0]!;

  if (latest.status === "granted") {
    return {
      permitted: true,
      status: "granted",
      latestRecord: latest,
      reason: "consent_granted",
    };
  }

  if (latest.status === "withdrawn") {
    return {
      permitted: false,
      status: "withdrawn",
      latestRecord: latest,
      reason: "consent_withdrawn",
    };
  }

  return {
    permitted: false,
    status: "pending",
    latestRecord: latest,
    reason: "consent_pending",
  };
}

