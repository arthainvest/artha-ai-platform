import { UnauthenticatedError } from "@/modules/authorization/authorization.errors";
import {
  getVerifiedClerkIdentity,
  type VerifiedProviderIdentity,
} from "./clerk";

/**
 * Returns the verified provider identity for the current request, or null
 * when unauthenticated.
 */
export async function getSessionIdentity(): Promise<VerifiedProviderIdentity | null> {
  return getVerifiedClerkIdentity();
}

/**
 * Requires a verified provider identity for the current request.
 * Throws UnauthenticatedError (401) when no valid session exists.
 */
export async function requireSessionIdentity(): Promise<VerifiedProviderIdentity> {
  const identity = await getVerifiedClerkIdentity();
  if (!identity) {
    throw new UnauthenticatedError();
  }
  return identity;
}

