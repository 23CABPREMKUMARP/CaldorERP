import { NextRequest, NextResponse } from "next/server";
import { RoleType } from "@prisma/client";
import { z } from "zod";

const schema = z.object({
  role: z.nativeEnum(RoleType),
});

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production" || process.env.DEV_AUTH_BYPASS !== "true") {
    return NextResponse.json({ error: "Dev role switcher is disabled" }, { status: 403 });
  }
  const body = await req.json();
  const { role } = schema.parse(body);

  const res = NextResponse.json({ ok: true, role });
  res.cookies.set("erp_dev_role", role, {
    httpOnly: false,
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
