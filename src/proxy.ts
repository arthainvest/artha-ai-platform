import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const PUBLIC_PATTERNS = [
  "/",
  "/api/health",
  "/api/health/ready",
  "/api/webhooks/clerk",
  "/api/public/(.*)",
  "/api/widget/(.*)",
  ...(process.env.NODE_ENV === "development" ? ["/dev/ui(.*)"] : []),
];

const isPublicRoute = createRouteMatcher(PUBLIC_PATTERNS);

/**
 * Next.js 16 proxy (middleware) integrating Clerk session verification.
 * Note: This is an outer defense layer only; every protected API route handler
 * also performs its own server-side authentication and authorization checks.
 */
export default clerkMiddleware(async (auth, req) => {
  if (isPublicRoute(req)) {
    return NextResponse.next();
  }

  const { userId } = await auth();
  if (!userId && req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json(
      {
        error: {
          code: "UNAUTHENTICATED",
          message: "Authentication required",
        },
      },
      { status: 401 }
    );
  }

  if (!userId) {
    await auth.protect();
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
