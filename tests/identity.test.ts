import { afterEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";
import { extractVerifiedClerkIdentity } from "@/lib/auth/clerk";
import {
  ConflictError,
  ForbiddenError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import * as identityRepo from "@/modules/identity/identity.repository";
import { syncVerifiedIdentity } from "@/modules/identity/identity.service";

const mockDb = {} as Database;

describe("Clerk identity extraction", () => {
  it("extracts verified primary email and full name", () => {
    const result = extractVerifiedClerkIdentity({
      id: "user_clerk_123",
      firstName: "Riya",
      lastName: "Sharma",
      primaryEmailAddressId: "email_1",
      emailAddresses: [
        {
          id: "email_1",
          emailAddress: "Riya.Sharma@Example.com ",
          verification: { status: "verified" },
        },
      ],
    });

    expect(result).toEqual({
      providerUserId: "user_clerk_123",
      email: "riya.sharma@example.com",
      emailVerified: true,
      fullName: "Riya Sharma",
    });
  });

  it("marks unverified email as emailVerified=false and falls back display name", () => {
    const result = extractVerifiedClerkIdentity({
      id: "user_clerk_456",
      firstName: null,
      lastName: null,
      username: null,
      primaryEmailAddressId: "email_2",
      emailAddresses: [
        {
          id: "email_2",
          emailAddress: "advisor@example.com",
          verification: { status: "unverified" },
        },
      ],
    });

    expect(result.emailVerified).toBe(false);
    expect(result.fullName).toBe("advisor");
  });
});

describe("identity synchronization service", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects unverified email identities", async () => {
    await expect(
      syncVerifiedIdentity(
        {
          providerUserId: "user_clerk_1",
          email: "unverified@example.com",
          emailVerified: false,
          fullName: "Unverified User",
        },
        mockDb
      )
    ).rejects.toThrow(ValidationError);
  });

  it("provisions active local user and strips externalAuthId from SafeUser", async () => {
    const now = new Date();
    const upsertSpy = vi
      .spyOn(identityRepo, "upsertUserByExternalAuthId")
      .mockResolvedValueOnce({
        id: "00000000-0000-4000-8000-000000000111",
        externalAuthId: "user_clerk_1",
        email: "verified@example.com",
        fullName: "Verified User",
        status: "active",
        createdAt: now,
        updatedAt: now,
      });

    const safeUser = await syncVerifiedIdentity(
      {
        providerUserId: "user_clerk_1",
        email: "verified@example.com",
        emailVerified: true,
        fullName: "Verified User",
      },
      mockDb
    );

    expect(upsertSpy).toHaveBeenCalledWith(mockDb, {
      externalAuthId: "user_clerk_1",
      email: "verified@example.com",
      fullName: "Verified User",
    });
    expect(safeUser).toEqual({
      id: "00000000-0000-4000-8000-000000000111",
      email: "verified@example.com",
      fullName: "Verified User",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    expect(safeUser).not.toHaveProperty("externalAuthId");
  });

  it("blocks disabled local users even with a valid provider session", async () => {
    const now = new Date();
    vi.spyOn(identityRepo, "upsertUserByExternalAuthId").mockResolvedValueOnce({
      id: "00000000-0000-4000-8000-000000000222",
      externalAuthId: "user_clerk_disabled",
      email: "disabled@example.com",
      fullName: "Disabled User",
      status: "disabled",
      createdAt: now,
      updatedAt: now,
    });

    await expect(
      syncVerifiedIdentity(
        {
          providerUserId: "user_clerk_disabled",
          email: "disabled@example.com",
          emailVerified: true,
          fullName: "Disabled User",
        },
        mockDb
      )
    ).rejects.toThrow(ForbiddenError);
  });

  it("maps email unique constraint violations to ConflictError", async () => {
    vi.spyOn(identityRepo, "upsertUserByExternalAuthId").mockRejectedValueOnce({
      code: "23505",
      constraint: "uq_users_email_lower",
    });

    await expect(
      syncVerifiedIdentity(
        {
          providerUserId: "user_clerk_other",
          email: "existing@example.com",
          emailVerified: true,
          fullName: "Other User",
        },
        mockDb
      )
    ).rejects.toThrow(ConflictError);
  });
});

