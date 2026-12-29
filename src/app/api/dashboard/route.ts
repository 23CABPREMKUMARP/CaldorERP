import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const user = await requireAuth();
    const orgId = user.organizationId;

    const [
      items,
      materialRequests,
      purchaseOrders,
      vendors,
      recentAudit,
      transactions,
    ] = await Promise.all([
      prisma.item.findMany({
        where: { organizationId: orgId, deletedAt: null },
        include: {
          category: true,
          inventories: true,
        },
      }),
      prisma.materialRequest.findMany({
        where: { organizationId: orgId },
        include: { department: true, requestedBy: true },
        orderBy: { createdAt: "desc" },
      }),
      prisma.purchaseOrder.findMany({
        where: { organizationId: orgId },
        include: { vendor: true },
        orderBy: { createdAt: "desc" },
      }),
      prisma.vendor.findMany({
        where: { organizationId: orgId, deletedAt: null, status: "APPROVED" },
        orderBy: { rating: "desc" },
        take: 5,
      }),
      prisma.auditLog.findMany({
        include: { user: { select: { fullName: true } } },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
      prisma.inventoryTransaction.findMany({
        where: { txType: "MATERIAL_ISSUE" },
        include: { item: { select: { name: true, standardPrice: true } } },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ]);

    let totalStockQty = 0;
    let totalInventoryValue = 0;
    const lowStockItems: { id: string; itemCode: string; mpn: string; name: string; availableQty: number; minStock: number; reorderLevel: number }[] = [];
    const outOfStockItems: typeof lowStockItems = [];
    const categoryStockMap = new Map<string, { category: string; quantity: number; value: number }>();

    for (const item of items) {
      const qty = item.inventories.reduce((sum, inv) => sum + inv.availableQty, 0);
      totalStockQty += qty;
      const val = qty * (item.averageCost || item.standardPrice);
      totalInventoryValue += val;

      const catName = item.category.name;
      const catEntry = categoryStockMap.get(catName) ?? { category: catName, quantity: 0, value: 0 };
      catEntry.quantity += qty;
      catEntry.value = Number((catEntry.value + val).toFixed(2));
      categoryStockMap.set(catName, catEntry);

      if (qty <= 0) {
        outOfStockItems.push({
          id: item.id,
          itemCode: item.itemCode,
          mpn: item.mpn,
          name: item.name,
          availableQty: qty,
          minStock: item.minStock,
          reorderLevel: item.reorderLevel,
        });
      } else if (qty <= item.reorderLevel) {
        lowStockItems.push({
          id: item.id,
          itemCode: item.itemCode,
          mpn: item.mpn,
          name: item.name,
          availableQty: qty,
          minStock: item.minStock,
          reorderLevel: item.reorderLevel,
        });
      }
    }

    const pendingRdRequests = materialRequests.filter((r) =>
      ["SUBMITTED", "PENDING_APPROVAL"].includes(r.status)
    ).length;
    const approvedRequests = materialRequests.filter((r) => r.status === "APPROVED").length;
    const pendingPOs = purchaseOrders.filter((p) =>
      ["DRAFT", "PENDING_APPROVAL", "APPROVED"].includes(p.status)
    ).length;
    const ordersInTransit = purchaseOrders.filter((p) =>
      ["SENT_TO_VENDOR", "ACKNOWLEDGED", "PROCESSING", "PARTIALLY_DISPATCHED", "DISPATCHED"].includes(p.status)
    ).length;
    const expectedDeliveries = purchaseOrders.filter(
      (p) => !["COMPLETED", "CANCELLED", "RECEIVED"].includes(p.status)
    ).length;
    const totalProcurementValue = purchaseOrders
      .filter((p) => p.status !== "CANCELLED")
      .reduce((sum, p) => sum + p.totalAmount, 0);

    // Department consumption
    const deptMap = new Map<string, number>();
    for (const mr of materialRequests) {
      const d = mr.department.name;
      deptMap.set(d, (deptMap.get(d) ?? 0) + 1);
    }

    // Monthly procurement stats (last 6 months aggregated from POs)
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const monthlyMap = new Map<string, { month: string; value: number; orders: number }>();
    for (const po of purchaseOrders) {
      const m = monthNames[po.poDate.getMonth()];
      const entry = monthlyMap.get(m) ?? { month: m, value: 0, orders: 0 };
      entry.value = Number((entry.value + po.totalAmount).toFixed(2));
      entry.orders += 1;
      monthlyMap.set(m, entry);
    }

    const pendingApprovals = materialRequests
      .filter((r) => r.status === "PENDING_APPROVAL" || r.status === "SUBMITTED")
      .slice(0, 5)
      .map((r) => ({
        id: r.id,
        number: r.requestNumber,
        type: "Material Request",
        requester: r.requestedBy.fullName,
        project: r.projectName,
        priority: r.priority,
        url: "/material-requests",
      }));

    return NextResponse.json({
      kpis: {
        totalInventoryItems: items.length,
        totalStockQty,
        totalInventoryValue: Number(totalInventoryValue.toFixed(2)),
        lowStockCount: lowStockItems.length,
        outOfStockCount: outOfStockItems.length,
        pendingRdRequests,
        approvedRequests,
        pendingPOs,
        ordersInTransit,
        expectedDeliveries,
        totalProcurementValue: Number(totalProcurementValue.toFixed(2)),
      },
      charts: {
        stockByCategory: Array.from(categoryStockMap.values()),
        monthlyProcurement: Array.from(monthlyMap.values()),
        departmentConsumption: Array.from(deptMap.entries()).map(([department, requests]) => ({
          department,
          requests,
        })),
        recentConsumptionCount: transactions.length,
      },
      criticalStockAlerts: [...outOfStockItems, ...lowStockItems].slice(0, 8),
      pendingApprovals,
      vendorPerformance: vendors.map((v) => ({
        id: v.id,
        companyName: v.companyName,
        rating: v.rating,
        onTimeRate: v.onTimeRate,
      })),
      recentActivities: recentAudit.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        actor: a.user?.fullName || "System",
        createdAt: a.createdAt,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
