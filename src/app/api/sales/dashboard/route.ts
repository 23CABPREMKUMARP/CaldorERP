import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";

function getDateWindow(range: string, fromParam?: string | null, toParam?: string | null) {
  const now = new Date();
  let start = new Date(now.getFullYear(), now.getMonth(), 1);
  let end = now;

  if (range === "today") {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  } else if (range === "week") {
    start = new Date(now.getTime() - 7 * 86400000);
  } else if (range === "quarter") {
    const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
    start = new Date(now.getFullYear(), qStartMonth, 1);
  } else if (range === "year") {
    start = new Date(now.getFullYear(), 0, 1);
  } else if (range === "all") {
    start = new Date(2020, 0, 1);
  } else if (range === "custom" && fromParam && toParam) {
    start = new Date(fromParam);
    end = new Date(toParam);
  }
  return { start, end };
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "ADMIN",
      "SALES_MANAGER",
      "SALES_EXECUTIVE",
      "ACCOUNTS_MANAGER",
      "FINANCE_EXECUTIVE",
      "ACCOUNTS_FINANCE",
      "MANAGEMENT_VIEWER",
    ]);

    const range = req.nextUrl.searchParams.get("range") || "all";
    const fromParam = req.nextUrl.searchParams.get("from");
    const toParam = req.nextUrl.searchParams.get("to");
    const { start, end } = getDateWindow(range, fromParam, toParam);

    const orgId = user.organizationId;

    const [orders, customers, quotations, invoices, payments] = await Promise.all([
      prisma.salesOrder.findMany({
        where: { organizationId: orgId, orderDate: { gte: start, lte: end } },
        include: {
          customer: { select: { id: true, companyName: true, category: true } },
          salesExecutive: { include: { user: { select: { fullName: true } } } },
          items: { include: { item: { include: { category: true } } } },
        },
        orderBy: { orderDate: "desc" },
      }),
      prisma.customer.findMany({
        where: { organizationId: orgId, deletedAt: null },
        orderBy: { createdAt: "desc" },
      }),
      prisma.salesQuotation.findMany({
        where: { organizationId: orgId },
        include: { customer: { select: { companyName: true } } },
        orderBy: { createdAt: "desc" },
      }),
      prisma.salesInvoice.findMany({
        where: { organizationId: orgId },
        include: { customer: { select: { companyName: true } } },
        orderBy: { invoiceDate: "desc" },
      }),
      prisma.salesPayment.findMany({
        include: { invoice: { include: { customer: { select: { companyName: true } } } } },
        orderBy: { paymentDate: "desc" },
        take: 20,
      }),
    ]);

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const activeOrders = orders.filter((o) => o.status !== "CANCELLED");
    const totalRevenue = activeOrders.reduce((s, o) => s + o.totalAmount, 0);
    const monthlyRevenue = activeOrders
      .filter((o) => o.orderDate >= monthStart)
      .reduce((s, o) => s + o.totalAmount, 0);
    const prevMonthRevenue = activeOrders
      .filter((o) => o.orderDate >= prevMonthStart && o.orderDate < monthStart)
      .reduce((s, o) => s + o.totalAmount, 0);
    const todaySales = activeOrders
      .filter((o) => o.orderDate >= todayStart)
      .reduce((s, o) => s + o.totalAmount, 0);

    const pendingOrders = orders.filter((o) =>
      ["DRAFT", "PENDING_APPROVAL", "APPROVED", "CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH", "PARTIALLY_DISPATCHED"].includes(o.status)
    ).length;
    const completedOrders = orders.filter((o) =>
      ["DELIVERED", "COMPLETED"].includes(o.status)
    ).length;
    const cancelledOrders = orders.filter((o) => o.status === "CANCELLED").length;

    const outstandingPayments = invoices
      .filter((i) => i.paymentStatus !== "CANCELLED" && i.paymentStatus !== "PAID")
      .reduce((s, i) => s + Math.max(0, i.totalAmount - i.paidAmount), 0);

    const newCustomers = customers.filter((c) => c.createdAt >= monthStart).length;
    const averageOrderValue = activeOrders.length > 0 ? totalRevenue / activeOrders.length : 0;
    const monthlySalesGrowth =
      prevMonthRevenue > 0
        ? Number((((monthlyRevenue - prevMonthRevenue) / prevMonthRevenue) * 100).toFixed(1))
        : monthlyRevenue > 0
        ? 100
        : 0;

    // Charts Aggregation
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const monthlyMap = new Map<string, { month: string; revenue: number; orders: number }>();
    const dailyMap = new Map<string, { date: string; sales: number }>();
    const customerMap = new Map<string, number>();
    const productMap = new Map<string, { product: string; revenue: number; qty: number }>();
    const categoryMap = new Map<string, number>();
    const execMap = new Map<string, number>();

    for (const o of activeOrders) {
      const m = monthNames[o.orderDate.getMonth()];
      const me = monthlyMap.get(m) ?? { month: m, revenue: 0, orders: 0 };
      me.revenue = Number((me.revenue + o.totalAmount).toFixed(2));
      me.orders += 1;
      monthlyMap.set(m, me);

      const dKey = o.orderDate.toISOString().split("T")[0];
      const de = dailyMap.get(dKey) ?? { date: dKey, sales: 0 };
      de.sales = Number((de.sales + o.totalAmount).toFixed(2));
      dailyMap.set(dKey, de);

      customerMap.set(o.customer.companyName, (customerMap.get(o.customer.companyName) ?? 0) + o.totalAmount);

      const execName = o.salesExecutive?.user.fullName || "Direct Sales";
      execMap.set(execName, (execMap.get(execName) ?? 0) + o.totalAmount);

      for (const it of o.items) {
        const pe = productMap.get(it.partNumber) ?? { product: it.partNumber, revenue: 0, qty: 0 };
        pe.revenue = Number((pe.revenue + it.totalAmount).toFixed(2));
        pe.qty += it.orderedQty;
        productMap.set(it.partNumber, pe);

        const cat = it.item?.category.name || "Assemblies";
        categoryMap.set(cat, (categoryMap.get(cat) ?? 0) + it.totalAmount);
      }
    }

    const paymentTrendMap = new Map<string, number>();
    for (const p of payments) {
      const d = p.paymentDate.toISOString().split("T")[0];
      paymentTrendMap.set(d, (paymentTrendMap.get(d) ?? 0) + p.amount);
    }

    return NextResponse.json({
      kpis: {
        totalRevenue: Number(totalRevenue.toFixed(2)),
        monthlyRevenue: Number(monthlyRevenue.toFixed(2)),
        todaySales: Number(todaySales.toFixed(2)),
        totalSalesOrders: orders.length,
        pendingOrders,
        completedOrders,
        cancelledOrders,
        outstandingPayments: Number(outstandingPayments.toFixed(2)),
        totalCustomers: customers.length,
        newCustomers,
        averageOrderValue: Number(averageOrderValue.toFixed(2)),
        monthlySalesGrowth,
      },
      charts: {
        monthlyRevenueTrends: Array.from(monthlyMap.values()),
        dailySalesPerformance: Array.from(dailyMap.values()),
        revenueByCustomer: Array.from(customerMap.entries()).map(([customer, revenue]) => ({ customer, revenue })),
        revenueByProduct: Array.from(productMap.values()),
        salesByCategory: Array.from(categoryMap.entries()).map(([category, revenue]) => ({ category, revenue })),
        executivePerformance: Array.from(execMap.entries()).map(([executive, revenue]) => ({ executive, revenue })),
        paymentCollectionTrends: Array.from(paymentTrendMap.entries()).map(([date, collected]) => ({ date, collected })),
        pendingVsCompleted: [
          { status: "Pending", count: pendingOrders },
          { status: "Completed", count: completedOrders },
          { status: "Cancelled", count: cancelledOrders },
        ],
        topSellingProducts: Array.from(productMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 5),
      },
      activity: {
        recentOrders: orders.slice(0, 5),
        recentCustomers: customers.slice(0, 5),
        pendingQuotations: quotations.filter((q) => ["DRAFT", "PENDING_APPROVAL", "SENT"].includes(q.status)).slice(0, 5),
        recentInvoices: invoices.slice(0, 5),
        paymentsReceived: payments.slice(0, 5),
        overdueInvoices: invoices.filter((i) => i.paymentStatus !== "PAID" && i.dueDate < now).slice(0, 5),
        awaitingDispatch: orders.filter((o) => ["APPROVED", "CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH"].includes(o.status)).slice(0, 5),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
