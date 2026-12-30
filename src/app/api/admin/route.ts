import { NextRequest, NextResponse } from "next/server";
import { RoleType, UserApprovalStatus } from "@prisma/client";
import { z } from "zod";
import { requireRole, ROLE_PERMISSIONS, generateEmployeeId, isClerkConfigured, isConfiguredAdminEmail } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";

const updateUserSchema = z.object({
  userId: z.string().min(1),
  roleName: z.nativeEnum(RoleType).optional(),
  departmentId: z.string().nullable().optional(),
  approvalStatus: z.nativeEnum(UserApprovalStatus).optional(),
  isActive: z.boolean().optional(),
  designation: z.string().optional(),
});

const inviteUserSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  roleName: z.nativeEnum(RoleType),
  departmentId: z.string().optional(),
  designation: z.string().optional(),
});

export async function GET() {
  try {
    const user = await requireRole(["SUPER_ADMIN"]);

    // Sync any newly registered Clerk users that haven't hit a server page yet
    if (isClerkConfigured()) {
      try {
        const { clerkClient } = await import("@clerk/nextjs/server");
        const client = await clerkClient();
        const clerkList = await client.users.getUserList({ limit: 50 });
        const empRole = await prisma.role.findUnique({ where: { name: "EMPLOYEE" } });
        const adminRole = await prisma.role.findUnique({ where: { name: "SUPER_ADMIN" } });

        for (const cu of clerkList.data) {
          const email = cu.emailAddresses?.[0]?.emailAddress;
          if (!email) continue;
          const existing = await prisma.user.findFirst({
            where: { OR: [{ clerkUserId: cu.id }, { email }] },
          });
          if (!existing && empRole && adminRole) {
            const isAdmin = isConfiguredAdminEmail(email);
            const employeeId = await generateEmployeeId();
            const fullName =
              [cu.firstName, cu.lastName].filter(Boolean).join(" ") || email.split("@")[0];
            await prisma.user.create({
              data: {
                clerkUserId: cu.id,
                organizationId: user.organizationId,
                roleId: isAdmin ? adminRole.id : empRole.id,
                email,
                fullName,
                phone: cu.phoneNumbers?.[0]?.phoneNumber ?? null,
                employeeId,
                approvalStatus: isAdmin ? "APPROVED" : "PENDING",
                isActive: true,
              },
            });
          }
        }
      } catch (syncErr) {
        console.error("[Clerk Sync Warning]", syncErr);
      }
    }
    const [users, departments, roles, apiLogs, auditLogs] = await Promise.all([
      prisma.user.findMany({
        where: { organizationId: user.organizationId, deletedAt: null },
        include: { role: true, department: true },
        orderBy: [{ approvalStatus: "asc" }, { createdAt: "desc" }],
      }),
      prisma.department.findMany({
        where: { organizationId: user.organizationId },
        include: { _count: { select: { users: true } } },
        orderBy: { name: "asc" },
      }),
      prisma.role.findMany({ orderBy: { displayName: "asc" } }),
      prisma.externalApiLog.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
      prisma.auditLog.findMany({
        where: { entityType: "User" },
        include: { user: { select: { fullName: true, email: true } } },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
    ]);

    const totalEmployees = users.length;
    const activeEmployees = users.filter((u) => u.isActive && u.approvalStatus === "APPROVED").length;
    const inactiveEmployees = users.filter((u) => !u.isActive).length;
    const pendingAssignments = users.filter(
      (u) => u.approvalStatus === "PENDING" || u.role.name === "EMPLOYEE"
    ).length;

    return NextResponse.json({
      stats: {
        totalEmployees,
        activeEmployees,
        inactiveEmployees,
        pendingAssignments,
      },
      users,
      departments,
      roles,
      rolePermissions: ROLE_PERMISSIONS,
      apiLogs,
      auditLogs,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireRole(["SUPER_ADMIN"]);
    const body = await parseBody(req, inviteUserSchema);

    const role = await prisma.role.findUnique({ where: { name: body.roleName } });
    if (!role) return NextResponse.json({ error: "Role not found" }, { status: 404 });

    const employeeId = await generateEmployeeId();

    const invited = await prisma.user.create({
      data: {
        clerkUserId: `invited_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        organizationId: admin.organizationId,
        departmentId: body.departmentId || null,
        roleId: role.id,
        email: body.email,
        fullName: body.fullName,
        employeeId,
        designation: body.designation || null,
        approvalStatus: body.roleName === "EMPLOYEE" ? "PENDING" : "APPROVED",
        isActive: true,
      },
    });

    await recordAuditLog({
      userId: admin.id,
      action: "INVITE_EMPLOYEE",
      entityType: "User",
      entityId: invited.id,
      prevValue: null,
      newValue: { email: invited.email, employeeId, role: body.roleName },
    });

    return NextResponse.json({ user: invited }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireRole(["SUPER_ADMIN"]);
    const body = await parseBody(req, updateUserSchema);

    if (body.userId === admin.id && (body.roleName || body.isActive === false)) {
      return NextResponse.json(
        { error: "Security policy: Super Admin cannot modify or deactivate their own account" },
        { status: 403 }
      );
    }

    const existing = await prisma.user.findUnique({
      where: { id: body.userId },
      include: { role: true, department: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    let roleId: string | undefined;
    if (body.roleName) {
      const r = await prisma.role.findUnique({ where: { name: body.roleName } });
      roleId = r?.id;
    }

    const nextApprovalStatus =
      body.approvalStatus ??
      (body.roleName && body.roleName !== "EMPLOYEE" ? "APPROVED" : undefined);

    const updated = await prisma.user.update({
      where: { id: body.userId },
      data: {
        ...(roleId ? { roleId } : {}),
        ...(body.departmentId !== undefined ? { departmentId: body.departmentId || null } : {}),
        ...(nextApprovalStatus ? { approvalStatus: nextApprovalStatus } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(body.designation !== undefined ? { designation: body.designation } : {}),
      },
      include: { role: true, department: true },
    });

    await recordAuditLog({
      userId: admin.id,
      action: body.roleName
        ? "ASSIGN_ROLE"
        : body.isActive === false
        ? "DISABLE_EMPLOYEE"
        : "UPDATE_EMPLOYEE",
      entityType: "User",
      entityId: body.userId,
      prevValue: {
        targetUser: existing.fullName,
        email: existing.email,
        previousRole: existing.role.name,
        department: existing.department?.name || null,
        isActive: existing.isActive,
      },
      newValue: {
        targetUser: updated.fullName,
        email: updated.email,
        newRole: updated.role.name,
        department: updated.department?.name || null,
        isActive: updated.isActive,
      },
    });

    return NextResponse.json({ user: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
