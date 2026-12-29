import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";

const patchSchema = z.object({
  action: z.enum(["MARK_READ", "MARK_ALL_READ", "UPDATE_PREFS"]),
  notificationId: z.string().optional(),
  prefs: z
    .object({
      inAppEnabled: z.boolean().optional(),
      emailEnabled: z.boolean().optional(),
      whatsappEnabled: z.boolean().optional(),
      lowStockAlerts: z.boolean().optional(),
      approvalAlerts: z.boolean().optional(),
      orderAlerts: z.boolean().optional(),
    })
    .optional(),
});

export async function GET() {
  try {
    const user = await requireAuth();
    const [notifications, preferences] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.notificationPreference.findUnique({ where: { userId: user.id } }),
    ]);

    return NextResponse.json({ notifications, preferences });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = await parseBody(req, patchSchema);

    if (body.action === "MARK_ALL_READ") {
      await prisma.notification.updateMany({
        where: { userId: user.id, isRead: false },
        data: { isRead: true },
      });
    } else if (body.action === "MARK_READ" && body.notificationId) {
      await prisma.notification.updateMany({
        where: { id: body.notificationId, userId: user.id },
        data: { isRead: true },
      });
    } else if (body.action === "UPDATE_PREFS" && body.prefs) {
      await prisma.notificationPreference.upsert({
        where: { userId: user.id },
        update: body.prefs,
        create: { userId: user.id, ...body.prefs },
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
