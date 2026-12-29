import { NextRequest, NextResponse } from "next/server";
import { NotificationSeverity } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { generateDocNumber } from "@/lib/utils";

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (cronSecret && authHeader !== `Bearer ${cronSecret}` && process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const items = await prisma.item.findMany({
    where: { deletedAt: null, isActive: true },
    include: { inventories: true },
  });

  const managers = await prisma.user.findMany({
    where: { role: { name: { in: ["STORE_MANAGER", "PURCHASE_MANAGER"] } }, isActive: true },
  });

  let alertsCreated = 0;
  let suggestedPrs = 0;

  for (const item of items) {
    const totalAvailable = item.inventories.reduce((s, inv) => s + inv.availableQty, 0);
    if (totalAvailable > item.reorderLevel) continue;

    const isOut = totalAvailable <= 0;
    const dedupeKey = `${isOut ? "OUT" : "LOW"}_${item.itemCode}_${new Date().toISOString().slice(0, 10)}`;

    for (const mgr of managers) {
      const exists = await prisma.notification.findFirst({
        where: { userId: mgr.id, dedupeKey },
      });
      if (!exists) {
        await prisma.notification.create({
          data: {
            userId: mgr.id,
            eventType: isOut ? "OUT_OF_STOCK" : "LOW_STOCK",
            title: `${isOut ? "Out of Stock" : "Low Stock"}: ${item.mpn}`,
            message: `${item.name} has ${totalAvailable} ${item.unit} available (Min: ${item.minStock}, Reorder: ${item.reorderLevel}).`,
            severity: isOut ? NotificationSeverity.CRITICAL : NotificationSeverity.WARNING,
            entityUrl: "/procurement/element14",
            dedupeKey,
          },
        });
        alertsCreated += 1;
      }
    }

    // Suggest PR if no open PR exists for this item
    const openPrItem = await prisma.purchaseRequisitionItem.findFirst({
      where: {
        itemId: item.id,
        purchaseRequisition: { status: { in: ["PENDING_APPROVAL", "APPROVED"] } },
      },
    });

    if (!openPrItem && managers[0]) {
      const dept = await prisma.department.findFirst({ where: { organizationId: item.organizationId } });
      if (dept) {
        const shortfall = Math.max(item.maxStock - totalAvailable, item.minStock);
        await prisma.purchaseRequisition.create({
          data: {
            organizationId: item.organizationId,
            departmentId: dept.id,
            requestedById: managers[0].id,
            preferredVendorId: item.preferredVendorId,
            prNumber: generateDocNumber("PR"),
            reason: `Automated stock monitor alert: ${item.mpn} at ${totalAvailable} ${item.unit}`,
            priority: isOut ? "CRITICAL" : "HIGH",
            status: "PENDING_APPROVAL",
            requiredDate: new Date(Date.now() + 5 * 86400000),
            estimatedTotal: Number((shortfall * item.standardPrice).toFixed(2)),
            source: "STOCK_MONITOR_CRON",
            items: {
              create: {
                itemId: item.id,
                partNumber: item.partNumber,
                mpn: item.mpn,
                description: item.name,
                requiredQty: shortfall,
                availableQty: totalAvailable,
                unit: item.unit,
                estimatedUnitPrice: item.standardPrice,
                element14Sku: item.element14Sku,
                element14ProductUrl: item.element14Url,
              },
            },
          },
        });
        suggestedPrs += 1;
      }
    }
  }

  return NextResponse.json({
    ok: true,
    scannedItems: items.length,
    alertsCreated,
    suggestedPrs,
  });
}
