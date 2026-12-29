import { NextRequest, NextResponse } from "next/server";
import { ZodError, ZodSchema } from "zod";
import { AuthError } from "./auth";
import { prisma } from "./prisma";

// Simple sliding-window in-memory rate limiter for API routes
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(identifier: string, limit = 120, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(identifier);
  if (!entry || entry.resetAt < now) {
    rateLimitMap.set(identifier, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) {
    return false;
  }
  entry.count += 1;
  return true;
}

export function getClientIp(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof AuthError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: "Validation failed", details: err.flatten() },
      { status: 400 }
    );
  }
  if (err instanceof Error) {
    console.error("[API Error]", err.message);
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

export async function parseBody<T>(req: NextRequest, schema: ZodSchema<T>): Promise<T> {
  const raw = await req.json();
  return schema.parse(raw);
}

/**
 * Idempotency helper for critical POST endpoints (GRN, PO, Transactions).
 */
export async function withIdempotency<T>(
  req: NextRequest,
  endpoint: string,
  handler: () => Promise<{ status: number; body: T }>
): Promise<NextResponse> {
  const key = req.headers.get("idempotency-key") || req.headers.get("x-idempotency-key");
  if (!key) {
    const result = await handler();
    return NextResponse.json(result.body, { status: result.status });
  }

  const existing = await prisma.idempotencyKey.findUnique({ where: { key } });
  if (existing && existing.expiresAt > new Date()) {
    return NextResponse.json(existing.response, {
      status: existing.statusCode,
      headers: { "x-idempotent-replay": "true" },
    });
  }

  const result = await handler();
  await prisma.idempotencyKey.upsert({
    where: { key },
    update: {
      statusCode: result.status,
      response: result.body as object,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
    create: {
      key,
      endpoint,
      statusCode: result.status,
      response: result.body as object,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });

  return NextResponse.json(result.body, { status: result.status });
}
