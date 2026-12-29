import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { searchElement14Products } from "@/lib/element14";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "PURCHASE_MANAGER",
      "STORE_MANAGER",
      "RD_EMPLOYEE",
      "RD_MANAGER",
    ]);

    const q = req.nextUrl.searchParams.get("q")?.trim() || "";
    const type = (req.nextUrl.searchParams.get("type") as "any" | "manuPartNum" | "id") || "any";

    if (!q) {
      return NextResponse.json({ error: "Search query 'q' is required" }, { status: 400 });
    }

    const result = await searchElement14Products(q, type);

    // Match against internal inventory so users can compare internal vs supplier stock
    const mpns = result.products.map((p) => p.mpn).filter(Boolean);
    const internalItems = await prisma.item.findMany({
      where: {
        organizationId: user.organizationId,
        deletedAt: null,
        mpn: { in: mpns },
      },
      include: { inventories: true },
    });

    const internalByMpn = new Map<string, { itemId: string; internalStock: number }>();
    for (const item of internalItems) {
      const stock = item.inventories.reduce((s, inv) => s + inv.availableQty, 0);
      internalByMpn.set(item.mpn.toLowerCase(), { itemId: item.id, internalStock: stock });
    }

    const enriched = result.products.map((p) => {
      const match = internalByMpn.get(p.mpn.toLowerCase());
      return {
        ...p,
        internalItemId: match?.itemId ?? null,
        internalStock: match?.internalStock ?? 0,
      };
    });

    return NextResponse.json({
      ...result,
      products: enriched,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
