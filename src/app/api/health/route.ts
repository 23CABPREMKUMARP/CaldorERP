import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const envStatus = {
    databaseUrlSet: Boolean(process.env.DATABASE_URL),
    clerkPublishableKeySet: Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY),
    clerkSecretKeySet: Boolean(process.env.CLERK_SECRET_KEY),
    adminEmailSet: Boolean(process.env.ADMIN_EMAIL),
  };

  let dbConnected = false;
  let dbError: string | null = null;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbConnected = true;
  } catch (err) {
    dbError = err instanceof Error ? err.message : "Database connection failed";
  }

  return NextResponse.json(
    {
      ok: dbConnected && envStatus.clerkPublishableKeySet && envStatus.clerkSecretKeySet,
      envStatus,
      dbConnected,
      dbError,
    },
    { status: dbConnected ? 200 : 503 }
  );
}
