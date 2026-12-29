import { NextRequest, NextResponse } from "next/server";
import { assertVendorScope, requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;

    const order = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        vendor: true,
        items: true,
        events: { orderBy: { createdAt: "desc" } },
        deliveryNotes: { include: { items: true } },
        grns: { include: { items: true } },
        invoices: true,
      },
    });

    if (!order) {
      return NextResponse.json({ error: "Purchase order not found" }, { status: 404 });
    }

    assertVendorScope(user, order.vendorId);
    return NextResponse.json({ order });
  } catch (err) {
    return handleApiError(err);
  }
}
