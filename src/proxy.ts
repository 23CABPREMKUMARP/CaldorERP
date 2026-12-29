import { NextResponse } from "next/server";
import type { NextFetchEvent, NextRequest } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isClerkReady = () => {
  const pk = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const sk = process.env.CLERK_SECRET_KEY;
  return Boolean(pk && sk && !pk.includes("your_clerk") && !sk.includes("your_clerk"));
};

const isPublicClerkRoute = createRouteMatcher([
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/pending-approval(.*)",
  "/setup-required(.*)",
  "/api/auth/register(.*)",
  "/api/webhooks/clerk(.*)",
  "/api/cron/(.*)",
  "/api/docs(.*)",
  "/api/health(.*)",
]);

const clerkHandler = clerkMiddleware(async (auth, req) => {
  if (!isPublicClerkRoute(req)) {
    await auth.protect();
  }
});

const PUBLIC_PATHS = [
  "/sign-in",
  "/sign-up",
  "/pending-approval",
  "/setup-required",
  "/api/auth/dev-login",
  "/api/auth/register",
  "/api/webhooks/clerk",
  "/api/cron/",
  "/api/docs",
  "/api/health",
];

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  if (isClerkReady()) {
    return clerkHandler(request, event);
  }

  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));
  if (isPublic) {
    return NextResponse.next();
  }

  const hasDevSession = request.cookies.get("erp_dev_session")?.value === "1";
  if (!hasDevSession) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
