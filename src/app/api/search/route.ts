import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    const q = req.nextUrl.searchParams.get("q")?.trim() || "";
    if (q.length < 2) {
      return NextResponse.json({ results: [] });
    }

    const results: { type: string; title: string; subtitle: string; url: string }[] = [];

    if (user.role === "VENDOR" && user.vendorId) {
      const pos = await prisma.purchaseOrder.findMany({
        where: { vendorId: user.vendorId, poNumber: { contains: q, mode: "insensitive" } },
        take: 5,
      });
      for (const po of pos) {
        results.push({ type: "PO", title: po.poNumber, subtitle: `Status: ${po.status}`, url: "/vendor-portal" });
      }
      return NextResponse.json({ results });
    }

    const [items, boms, pos, vendors, mrs] = await Promise.all([
      prisma.item.findMany({
        where: {
          organizationId: user.organizationId,
          deletedAt: null,
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { mpn: { contains: q, mode: "insensitive" } },
            { partNumber: { contains: q, mode: "insensitive" } },
            { itemCode: { contains: q, mode: "insensitive" } },
          ],
        },
        take: 5,
      }),
      prisma.bom.findMany({
        where: {
          organizationId: user.organizationId,
          deletedAt: null,
          OR: [
            { bomNumber: { contains: q, mode: "insensitive" } },
            { productName: { contains: q, mode: "insensitive" } },
          ],
        },
        take: 4,
      }),
      prisma.purchaseOrder.findMany({
        where: {
          organizationId: user.organizationId,
          poNumber: { contains: q, mode: "insensitive" },
        },
        take: 4,
      }),
      prisma.vendor.findMany({
        where: {
          organizationId: user.organizationId,
          deletedAt: null,
          companyName: { contains: q, mode: "insensitive" },
        },
        take: 4,
      }),
      prisma.materialRequest.findMany({
        where: {
          organizationId: user.organizationId,
          OR: [
            { requestNumber: { contains: q, mode: "insensitive" } },
            { projectName: { contains: q, mode: "insensitive" } },
          ],
        },
        take: 4,
      }),
    ]);

    for (const i of items) {
      results.push({ type: "Item", title: `${i.itemCode} — ${i.mpn}`, subtitle: i.name, url: "/inventory" });
    }
    for (const b of boms) {
      results.push({ type: "BOM", title: b.bomNumber, subtitle: b.productName, url: "/boms" });
    }
    for (const p of pos) {
      results.push({ type: "PO", title: p.poNumber, subtitle: `Status: ${p.status}`, url: "/purchase-orders" });
    }
    for (const v of vendors) {
      results.push({ type: "Vendor", title: v.companyName, subtitle: v.code, url: "/vendors" });
    }
    for (const m of mrs) {
      results.push({ type: "Request", title: m.requestNumber, subtitle: m.projectName, url: "/material-requests" });
    }

    return NextResponse.json({ results });
  } catch (err) {
    return handleApiError(err);
  }
}
