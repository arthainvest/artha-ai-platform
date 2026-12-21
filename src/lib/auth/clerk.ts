import { auth, currentUser } from "@clerk/nextjs/server";

export interface VerifiedProviderIdentity {
  providerUserId: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
}

export interface ClerkEmailLike {
  id: string;
  emailAddress: string;
  verification?: {
    status?: string | null;
  } | null;
}

export interface ClerkUserLike {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  username?: string | null;
  primaryEmailAddressId?: string | null;
  emailAddresses: readonly ClerkEmailLike[];
}

/**
 * Extracts a normalized identity from a Clerk user object without trusting
 * unverified email addresses.
 */
export function extractVerifiedClerkIdentity(
  user: ClerkUserLike
): VerifiedProviderIdentity {
  const primaryEmail = user.primaryEmailAddressId
    ? user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)
    : user.emailAddresses[0];

  const email = primaryEmail?.emailAddress?.trim().toLowerCase() ?? "";
  const emailVerified = primaryEmail?.verification?.status === "verified";

  const nameParts = [user.firstName?.trim(), user.lastName?.trim()].filter(
    (part): part is string => Boolean(part && part.length > 0)
  );

  const fullName =
    nameParts.length > 0
      ? nameParts.join(" ")
      : user.username?.trim() || (email ? email.split("@")[0] : "Artha User");

  return {
    providerUserId: user.id,
    email,
    emailVerified,
    fullName,
  };
}

/**
 * Retrieves and verifies the current Clerk session and user on the server.
 * Returns null when unauthenticated.
 */
export async function getVerifiedClerkIdentity(): Promise<VerifiedProviderIdentity | null> {
  const { userId } = await auth();
  if (!userId) {
    return null;
  }

  const user = await currentUser();
  if (!user || user.id !== userId) {
    return null;
  }

  return extractVerifiedClerkIdentity({
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    username: user.username,
    primaryEmailAddressId: user.primaryEmailAddressId,
    emailAddresses: user.emailAddresses.map((e) => ({
      id: e.id,
      emailAddress: e.emailAddress,
      verification: e.verification ? { status: e.verification.status } : null,
    })),
  });
}

