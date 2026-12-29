import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "ADMIN",
      "RD_MANAGER",
      "STORE_MANAGER",
      "PURCHASE_MANAGER",
      "SALES_MANAGER",
      "ACCOUNTS_MANAGER",
      "FINANCE_EXECUTIVE",
      "ACCOUNTS_FINANCE",
      "MANAGEMENT_VIEWER",
    ]);

    const type = req.nextUrl.searchParams.get("type") || "inventory_valuation";

    if (type === "sales_revenue" || type === "customer_sales") {
      const orders = await prisma.salesOrder.findMany({
        where: { organizationId: user.organizationId, status: { not: "CANCELLED" } },
        include: { customer: { select: { companyName: true, gstin: true } } },
        orderBy: { orderDate: "desc" },
      });
      const rows = orders.map((o) => ({
        orderNumber: o.orderNumber,
        customer: o.customer.companyName,
        gstin: o.customer.gstin || "—",
        orderDate: o.orderDate.toISOString().split("T")[0],
        status: o.status,
        subtotalINR: o.subtotal,
        gstINR: o.gstAmount,
        totalINR: o.totalAmount,
      }));
      return NextResponse.json({ type, rows });
    }

    if (type === "gst_summary" || type === "outstanding_payments") {
      const invoices = await prisma.salesInvoice.findMany({
        where: { organizationId: user.organizationId },
        include: { customer: { select: { companyName: true, gstin: true } } },
        orderBy: { invoiceDate: "desc" },
      });
      const rows = invoices
        .filter((i) => (type === "outstanding_payments" ? i.paymentStatus !== "PAID" : true))
        .map((i) => ({
          invoiceNumber: i.invoiceNumber,
          customer: i.customer.companyName,
          gstin: i.customer.gstin || "—",
          taxableINR: i.taxableValue,
          cgstINR: i.cgstAmount,
          sgstINR: i.sgstAmount,
          igstINR: i.igstAmount,
          totalINR: i.totalAmount,
          paidINR: i.paidAmount,
          balanceINR: Number(Math.max(0, i.totalAmount - i.paidAmount).toFixed(2)),
          status: i.paymentStatus,
        }));
      return NextResponse.json({ type, rows });
    }

    if (type === "inventory_valuation" || type === "low_stock") {
      const items = await prisma.item.findMany({
        where: { organizationId: user.organizationId, deletedAt: null },
        include: { category: true, inventories: true },
      });
      const rows = items
        .map((i) => {
          const qty = i.inventories.reduce((s, inv) => s + inv.availableQty, 0);
          const cost = i.averageCost || i.standardPrice;
          return {
            itemCode: i.itemCode,
            mpn: i.mpn,
            name: i.name,
            category: i.category.name,
            availableQty: qty,
            reorderLevel: i.reorderLevel,
            unitCost: cost,
            totalValue: Number((qty * cost).toFixed(2)),
          };
        })
        .filter((r) => (type === "low_stock" ? r.availableQty <= r.reorderLevel : true));

      return NextResponse.json({ type, rows });
    }

    if (type === "purchase_history") {
      const pos = await prisma.purchaseOrder.findMany({
        where: { organizationId: user.organizationId },
        include: { vendor: { select: { companyName: true } } },
        orderBy: { poDate: "desc" },
      });
      const rows = pos.map((p) => ({
        poNumber: p.poNumber,
        vendor: p.vendor.companyName,
        poDate: p.poDate.toISOString().split("T")[0],
        status: p.status,
        totalAmount: p.totalAmount,
        currency: p.currency,
      }));
      return NextResponse.json({ type, rows });
    }

    if (type === "vendor_performance") {
      const vendors = await prisma.vendor.findMany({
        where: { organizationId: user.organizationId, deletedAt: null },
        include: { _count: { select: { purchaseOrders: true, invoices: true } } },
      });
      const rows = vendors.map((v) => ({
        code: v.code,
        companyName: v.companyName,
        status: v.status,
        rating: v.rating,
        onTimeRate: v.onTimeRate,
        totalPOs: v._count.purchaseOrders,
      }));
      return NextResponse.json({ type, rows });
    }

    if (type === "bom_costing") {
      const boms = await prisma.bom.findMany({
        where: { organizationId: user.organizationId, deletedAt: null },
      });
      const rows = boms.map((b) => ({
        bomNumber: b.bomNumber,
        productName: b.productName,
        revision: b.activeRevision,
        status: b.status,
        estimatedUnitCost: b.totalEstCost,
      }));
      return NextResponse.json({ type, rows });
    }

    return NextResponse.json({ type, rows: [] });
  } catch (err) {
    return handleApiError(err);
  }
}
