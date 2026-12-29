import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const loginSchema = z.object({
  email: z.string().email(),
});

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production" || process.env.DEV_AUTH_BYPASS !== "true") {
    return NextResponse.json({ error: "Dev login is disabled" }, { status: 403 });
  }

  const { email } = loginSchema.parse(await req.json());
  const user = await prisma.user.findUnique({
    where: { email },
    include: { role: true },
  });

  if (!user || !user.isActive || user.deletedAt || user.approvalStatus !== "APPROVED") {
    return NextResponse.json(
      { error: "Account not found or pending administrator approval" },
      { status: 401 }
    );
  }

  const res = NextResponse.json({ ok: true, role: user.role.name });
  res.cookies.set("erp_dev_session", "1", {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7,
  });
  res.cookies.set("erp_dev_role", user.role.name, {
    httpOnly: false,
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete("erp_dev_session");
  res.cookies.delete("erp_dev_role");
  return res;
}
