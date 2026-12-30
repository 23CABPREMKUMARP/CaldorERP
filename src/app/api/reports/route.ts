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

    if (type === "gst_summary" || type === "outstanding_payments" || type === "overdue_invoices") {
      const now = new Date();
      const invoices = await prisma.salesInvoice.findMany({
        where: { organizationId: user.organizationId },
        include: { customer: { select: { companyName: true, gstin: true } } },
        orderBy: { invoiceDate: "desc" },
      });
      const rows = invoices
        .filter((i) => {
          if (type === "outstanding_payments") return i.paymentStatus !== "PAID";
          if (type === "overdue_invoices") return i.paymentStatus !== "PAID" && i.dueDate < now;
          return true;
        })
        .map((i) => ({
          invoiceNumber: i.invoiceNumber,
          customer: i.customer.companyName,
          gstin: i.customer.gstin || "—",
          dueDate: i.dueDate.toISOString().split("T")[0],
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

    if (
      ["daily_sales", "monthly_sales", "annual_sales", "product_sales", "executive_performance", "order_fulfilment", "sales_profitability"].includes(type)
    ) {
      const orders = await prisma.salesOrder.findMany({
        where: { organizationId: user.organizationId, status: { not: "CANCELLED" } },
        include: {
          customer: { select: { companyName: true } },
          salesExecutive: { include: { user: { select: { fullName: true } } } },
          items: true,
        },
        orderBy: { orderDate: "desc" },
      });

      if (type === "daily_sales" || type === "monthly_sales" || type === "annual_sales") {
        const grouped = new Map<string, { period: string; orders: number; totalINR: number }>();
        for (const o of orders) {
          const iso = o.orderDate.toISOString();
          const key =
            type === "daily_sales" ? iso.slice(0, 10) : type === "monthly_sales" ? iso.slice(0, 7) : iso.slice(0, 4);
          const cur = grouped.get(key) ?? { period: key, orders: 0, totalINR: 0 };
          cur.orders += 1;
          cur.totalINR = Number((cur.totalINR + o.totalAmount).toFixed(2));
          grouped.set(key, cur);
        }
        return NextResponse.json({ type, rows: Array.from(grouped.values()) });
      }

      if (type === "product_sales") {
        const prodMap = new Map<string, { partNumber: string; qtySold: number; revenueINR: number }>();
        for (const o of orders) {
          for (const it of o.items) {
            const cur = prodMap.get(it.partNumber) ?? { partNumber: it.partNumber, qtySold: 0, revenueINR: 0 };
            cur.qtySold += it.orderedQty;
            cur.revenueINR = Number((cur.revenueINR + it.totalAmount).toFixed(2));
            prodMap.set(it.partNumber, cur);
          }
        }
        return NextResponse.json({ type, rows: Array.from(prodMap.values()) });
      }

      if (type === "executive_performance") {
        const execMap = new Map<string, { executive: string; orders: number; revenueINR: number }>();
        for (const o of orders) {
          const name = o.salesExecutive?.user.fullName || "Direct Sales";
          const cur = execMap.get(name) ?? { executive: name, orders: 0, revenueINR: 0 };
          cur.orders += 1;
          cur.revenueINR = Number((cur.revenueINR + o.totalAmount).toFixed(2));
          execMap.set(name, cur);
        }
        return NextResponse.json({ type, rows: Array.from(execMap.values()) });
      }

      if (type === "order_fulfilment") {
        const rows = orders.map((o) => {
          const ordered = o.items.reduce((s, i) => s + i.orderedQty, 0);
          const dispatched = o.items.reduce((s, i) => s + i.dispatchedQty, 0);
          return {
            orderNumber: o.orderNumber,
            customer: o.customer.companyName,
            status: o.status,
            orderedQty: ordered,
            dispatchedQty: dispatched,
            fulfilmentPct: ordered > 0 ? `${Math.round((dispatched / ordered) * 100)}%` : "0%",
          };
        });
        return NextResponse.json({ type, rows });
      }

      if (type === "sales_profitability") {
        const rows = orders.map((o) => {
          const cost = o.items.reduce((s, i) => s + i.orderedQty * i.costPrice, 0);
          const margin = Number((o.subtotal - cost).toFixed(2));
          return {
            orderNumber: o.orderNumber,
            customer: o.customer.companyName,
            subtotalINR: o.subtotal,
            estCostINR: Number(cost.toFixed(2)),
            grossMarginINR: margin,
          };
        });
        return NextResponse.json({ type, rows });
      }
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
