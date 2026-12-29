import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { recordAuditLog } from "@/lib/audit";

const registerSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  departmentId: z.string().optional(),
  employeeId: z.string().min(2),
  designation: z.string().min(2),
  phone: z.string().min(6),
});

export async function POST(req: NextRequest) {
  try {
    const body = await parseBody(req, registerSchema);

    const existing = await prisma.user.findUnique({ where: { email: body.email } });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists" },
        { status: 409 }
      );
    }

    const org = await prisma.organization.findFirst();
    const defaultRole = await prisma.role.findUnique({ where: { name: "RD_EMPLOYEE" } });
    if (!org || !defaultRole) {
      return NextResponse.json({ error: "System organization not initialized" }, { status: 500 });
    }

    // Never grant immediate access on public registration
    const user = await prisma.user.create({
      data: {
        clerkUserId: `pending_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        organizationId: org.id,
        departmentId: body.departmentId || null,
        roleId: defaultRole.id,
        email: body.email,
        fullName: body.fullName,
        phone: body.phone,
        employeeId: body.employeeId,
        designation: body.designation,
        approvalStatus: "PENDING",
        isActive: false,
      },
    });

    await recordAuditLog({
      userId: user.id,
      action: "PUBLIC_REGISTRATION_PENDING",
      entityType: "User",
      entityId: user.id,
      newValue: { email: user.email, employeeId: user.employeeId },
    });

    return NextResponse.json(
      {
        message: "Registration submitted. Access is restricted until approved by an Administrator.",
        userId: user.id,
        approvalStatus: user.approvalStatus,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
