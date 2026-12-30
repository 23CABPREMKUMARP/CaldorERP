import { redirect } from "next/navigation";
import { DatabaseUnavailableError, getCurrentUser, isClerkConfigured } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ErpShell } from "@/components/layout/ErpShell";

export const dynamic = "force-dynamic";

export default async function ErpLayout({ children }: { children: React.ReactNode }) {
  let user;
  try {
    user = await getCurrentUser();
  } catch (err) {
    if (err instanceof DatabaseUnavailableError) {
      redirect("/setup-required");
    }
    throw err;
  }
  if (!user) {
    redirect("/sign-in");
  }

  if (user.approvalStatus !== "APPROVED" || user.role === "EMPLOYEE") {
    redirect("/pending-approval");
  }

  const orgId = user.organizationId;

  const [
    unreadCount,
    pendingRdCount,
    pendingPrCount,
    openPoCount,
    awaitingGrnCount,
    pendingVendorInvoicesCount,
    pendingVendorsCount,
    pendingQuotesCount,
    pendingSalesOrdersCount,
    inTransitDeliveriesCount,
    unpaidSalesInvoicesCount,
    pendingOcrCount,
    pendingEmployeesCount,
    itemsWithStock,
  ] = await Promise.all([
    prisma.notification.count({ where: { userId: user.id, isRead: false } }),
    prisma.materialRequest.count({
      where: {
        organizationId: orgId,
        ...(user.role === "RD_EMPLOYEE" ? { requestedById: user.id } : {}),
        status: { in: ["SUBMITTED", "PENDING_APPROVAL", "APPROVED", "PARTIALLY_AVAILABLE", "READY_FOR_ISSUE"] },
      },
    }),
    prisma.purchaseRequisition.count({
      where: { organizationId: orgId, status: "PENDING_APPROVAL" },
    }),
    prisma.purchaseOrder.count({
      where: {
        organizationId: orgId,
        ...(user.role === "VENDOR" && user.vendorId ? { vendorId: user.vendorId } : {}),
        status: { in: ["DRAFT", "PENDING_APPROVAL", "SENT_TO_VENDOR", "DISPATCHED", "PARTIALLY_RECEIVED"] },
      },
    }),
    prisma.purchaseOrder.count({
      where: {
        organizationId: orgId,
        status: { in: ["SENT_TO_VENDOR", "ACKNOWLEDGED", "PROCESSING", "PARTIALLY_DISPATCHED", "DISPATCHED", "PARTIALLY_RECEIVED"] },
      },
    }),
    prisma.invoice.count({
      where: {
        purchaseOrder: { organizationId: orgId },
        status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
      },
    }),
    prisma.vendor.count({
      where: { organizationId: orgId, deletedAt: null, status: "PENDING_APPROVAL" },
    }),
    prisma.salesQuotation.count({
      where: { organizationId: orgId, status: { in: ["DRAFT", "PENDING_APPROVAL"] } },
    }),
    prisma.salesOrder.count({
      where: { organizationId: orgId, status: { in: ["PENDING_APPROVAL", "APPROVED", "CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH"] } },
    }),
    prisma.salesDelivery.count({
      where: { salesOrder: { organizationId: orgId }, deliveredAt: null },
    }),
    prisma.salesInvoice.count({
      where: { organizationId: orgId, paymentStatus: { in: ["UNPAID", "PARTIALLY_PAID", "OVERDUE"] } },
    }),
    prisma.ocrJob.count({
      where: { uploadedById: user.id, status: "NEEDS_REVIEW" },
    }),
    prisma.user.count({
      where: { organizationId: orgId, deletedAt: null, approvalStatus: "PENDING" },
    }),
    prisma.item.findMany({
      where: { organizationId: orgId, deletedAt: null },
      select: { reorderLevel: true, inventories: { select: { availableQty: true } } },
    }),
  ]);

  const lowStockCount = itemsWithStock.filter(
    (it) => it.inventories.reduce((s, inv) => s + inv.availableQty, 0) <= it.reorderLevel
  ).length;

  const badges: Record<string, number> = {
    "/material-requests": pendingRdCount,
    "/inventory": lowStockCount,
    "/purchase-requisitions": pendingPrCount,
    "/purchase-orders": openPoCount,
    "/grn": awaitingGrnCount,
    "/invoices": pendingVendorInvoicesCount,
    "/vendors": pendingVendorsCount,
    "/sales/quotations": pendingQuotesCount,
    "/sales/orders": pendingSalesOrdersCount,
    "/sales/deliveries": inTransitDeliveriesCount,
    "/sales/invoices": unpaidSalesInvoicesCount,
    "/ocr": pendingOcrCount,
    "/admin": pendingEmployeesCount,
    "/notifications": unreadCount,
  };

  const devBypass = process.env.DEV_AUTH_BYPASS === "true" && process.env.NODE_ENV !== "production";

  return (
    <ErpShell
      user={{
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        departmentName: user.departmentName,
      }}
      unreadCount={unreadCount}
      badges={badges}
      devBypass={devBypass}
      clerkEnabled={isClerkConfigured()}
    >
      {children}
    </ErpShell>
  );
}
