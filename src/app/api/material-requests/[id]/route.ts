import { NextRequest, NextResponse } from "next/server";
import { InventoryTxType, MaterialRequestStatus } from "@prisma/client";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { executeInventoryTransaction } from "@/lib/inventory-service";
import { generateDocNumber } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

const patchSchema = z.object({
  action: z.enum(["APPROVE", "REJECT", "ISSUE", "SUGGEST_PR"]),
  rejectionNote: z.string().optional(),
  warehouseId: z.string().optional(),
  remarks: z.string().optional(),
  issueQuantities: z.record(z.string(), z.number().min(0)).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await parseBody(req, patchSchema);

    const mr = await prisma.materialRequest.findUnique({
      where: { id },
      include: { items: { include: { item: true } } },
    });
    if (!mr) {
      return NextResponse.json({ error: "Material request not found" }, { status: 404 });
    }

    if (body.action === "APPROVE" || body.action === "REJECT") {
      const user = await requireRole(["SUPER_ADMIN", "ADMIN"]);
      const status: MaterialRequestStatus =
        body.action === "APPROVE" ? "APPROVED" : "REJECTED";

      const updated = await prisma.materialRequest.update({
        where: { id },
        data: {
          status,
          approvedById: user.id,
          approvedAt: new Date(),
          rejectionNote: body.rejectionNote ?? null,
        },
      });

      await prisma.notification.create({
        data: {
          userId: mr.requestedById,
          eventType: body.action === "APPROVE" ? "MR_APPROVED" : "MR_REJECTED",
          title: `Material Request ${mr.requestNumber} ${status}`,
          message:
            body.action === "APPROVE"
              ? `Approved by ${user.fullName}. Sent to Material Store for issue.`
              : `Rejected by ${user.fullName}: ${body.rejectionNote || "No reason given"}`,
          severity: body.action === "APPROVE" ? "SUCCESS" : "WARNING",
          entityUrl: "/material-requests",
        },
      });

      await recordAuditLog({
        userId: user.id,
        action: `MR_${body.action}`,
        entityType: "MaterialRequest",
        entityId: id,
        newValue: { status },
      });

      return NextResponse.json({ request: updated });
    }

    if (body.action === "ISSUE") {
      const user = await requireRole(["SUPER_ADMIN", "ADMIN"]);
      if (!["APPROVED", "PARTIALLY_AVAILABLE", "READY_FOR_ISSUE"].includes(mr.status)) {
        return NextResponse.json(
          { error: `Cannot issue materials when request status is ${mr.status}` },
          { status: 400 }
        );
      }

      const warehouseId =
        body.warehouseId ||
        (await prisma.warehouse.findFirst({ where: { organizationId: mr.organizationId } }))?.id;
      if (!warehouseId) {
        return NextResponse.json({ error: "Warehouse required" }, { status: 400 });
      }

      const result = await prisma.$transaction(async (tx) => {
        const issueNumber = generateDocNumber("MIN");
        const issueItemsData: { itemId: string; quantityIssued: number; remarks?: string }[] = [];
        let allFulfilled = true;

        for (const mrItem of mr.items) {
          const qtyToIssue = body.issueQuantities?.[mrItem.id] ?? mrItem.pendingQty;
          if (qtyToIssue > 0 && mrItem.itemId) {
            await executeInventoryTransaction(
              {
                itemId: mrItem.itemId,
                warehouseId,
                userId: user.id,
                txType: InventoryTxType.MATERIAL_ISSUE,
                quantity: qtyToIssue,
                referenceType: "MATERIAL_ISSUE",
                referenceId: issueNumber,
                remarks: `Issued for ${mr.requestNumber}`,
              },
              tx
            );

            const newIssued = mrItem.issuedQty + qtyToIssue;
            const newPending = Math.max(0, mrItem.requestedQty - newIssued);
            if (newPending > 0) allFulfilled = false;

            await tx.materialRequestItem.update({
              where: { id: mrItem.id },
              data: { issuedQty: newIssued, pendingQty: newPending },
            });

            issueItemsData.push({
              itemId: mrItem.itemId,
              quantityIssued: qtyToIssue,
              remarks: body.remarks,
            });
          } else if (mrItem.pendingQty > 0) {
            allFulfilled = false;
          }
        }

        if (issueItemsData.length === 0) {
          throw new Error("No valid items with quantity > 0 to issue");
        }

        const issue = await tx.materialIssue.create({
          data: {
            materialRequestId: mr.id,
            issuedById: user.id,
            issueNumber,
            remarks: body.remarks,
            items: { create: issueItemsData },
          },
          include: { items: true },
        });

        const updatedMr = await tx.materialRequest.update({
          where: { id: mr.id },
          data: { status: allFulfilled ? "ISSUED" : "PARTIALLY_AVAILABLE" },
        });

        return { issue, request: updatedMr };
      });

      await recordAuditLog({
        userId: user.id,
        action: "ISSUE_MATERIAL",
        entityType: "MaterialRequest",
        entityId: mr.id,
        newValue: { issueNumber: result.issue.issueNumber },
      });

      return NextResponse.json(result);
    }

    if (body.action === "SUGGEST_PR") {
      const user = await requireRole(["SUPER_ADMIN", "ADMIN"]);
      const shortageItems = mr.items.filter((i) => i.pendingQty > 0);
      if (shortageItems.length === 0) {
        return NextResponse.json({ error: "No pending quantities to requisition" }, { status: 400 });
      }

      const prNumber = generateDocNumber("PR");
      const estimatedTotal = shortageItems.reduce(
        (sum, i) => sum + i.pendingQty * (i.item?.standardPrice ?? 0),
        0
      );

      const pr = await prisma.purchaseRequisition.create({
        data: {
          organizationId: mr.organizationId,
          departmentId: mr.departmentId,
          requestedById: user.id,
          materialRequestId: mr.id,
          prNumber,
          reason: `Shortage fulfillment for ${mr.requestNumber} (${mr.projectName})`,
          priority: mr.priority,
          status: "PENDING_APPROVAL",
          requiredDate: mr.requiredDate,
          estimatedTotal: Number(estimatedTotal.toFixed(2)),
          source: "RD_SHORTAGE",
          items: {
            create: shortageItems.map((i) => ({
              itemId: i.itemId,
              partNumber: i.partNumber,
              mpn: i.item?.mpn ?? i.partNumber,
              description: i.componentName,
              requiredQty: i.pendingQty,
              availableQty: 0,
              unit: i.unit,
              estimatedUnitPrice: i.item?.standardPrice ?? 0,
            })),
          },
        },
        include: { items: true },
      });

      return NextResponse.json({ purchaseRequisition: pr }, { status: 201 });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
