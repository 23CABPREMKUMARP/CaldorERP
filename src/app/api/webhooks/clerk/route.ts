import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateEmployeeId, isConfiguredAdminEmail } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";

export async function POST(req: NextRequest) {
  try {
    const webhookSecret = process.env.CLERK_WEBHOOK_SECRET;
    if (!webhookSecret) {
      return NextResponse.json({ error: "Webhook secret not configured" }, { status: 500 });
    }

    const svixId = req.headers.get("svix-id");
    const svixTimestamp = req.headers.get("svix-timestamp");
    const svixSignature = req.headers.get("svix-signature");

    if (!svixId || !svixTimestamp || !svixSignature) {
      return NextResponse.json({ error: "Missing svix verification headers" }, { status: 400 });
    }

    const payload = await req.json();
    const eventType = payload.type as string;
    const data = payload.data as {
      id: string;
      email_addresses?: { email_address: string }[];
      first_name?: string;
      last_name?: string;
    };

    if (eventType === "user.created" || eventType === "user.updated") {
      const email = data.email_addresses?.[0]?.email_address || `${data.id}@caldor-erp.local`;
      const fullName = [data.first_name, data.last_name].filter(Boolean).join(" ") || email;

      const defaultOrg = await prisma.organization.findFirst();
      const isAdmin = isConfiguredAdminEmail(email);
      const targetRole = await prisma.role.findUnique({
        where: { name: isAdmin ? "SUPER_ADMIN" : "EMPLOYEE" },
      });

      if (defaultOrg && targetRole) {
        const existingByEmail = await prisma.user.findUnique({ where: { email } });
        if (existingByEmail) {
          await prisma.user.update({
            where: { id: existingByEmail.id },
            data: { clerkUserId: data.id, fullName },
          });
        } else {
          const employeeId = await generateEmployeeId();
          const created = await prisma.user.create({
            data: {
              clerkUserId: data.id,
              organizationId: defaultOrg.id,
              roleId: targetRole.id,
              email,
              fullName,
              employeeId,
              approvalStatus: isAdmin ? "APPROVED" : "PENDING",
              isActive: true,
            },
          });
          await recordAuditLog({
            userId: created.id,
            action: isAdmin ? "SUPER_ADMIN_PROVISIONED" : "EMPLOYEE_REGISTERED_PENDING",
            entityType: "User",
            entityId: created.id,
            newValue: { email, employeeId, role: targetRole.name },
          });
        }
      }
    } else if (eventType === "user.deleted") {
      await prisma.user.updateMany({
        where: { clerkUserId: data.id },
        data: { isActive: false, deletedAt: new Date() },
      });
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("Clerk webhook error:", err);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
