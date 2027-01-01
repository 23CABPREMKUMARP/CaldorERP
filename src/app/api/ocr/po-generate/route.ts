import { NextRequest, NextResponse } from "next/server";
import { PoStatus } from "@prisma/client";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { extractQuotationWithAi, extractRawTextFromUpload } from "@/lib/po-extractor";
import {
  buildCaldorPoExcelBuffer,
  buildCaldorPoPdf,
  calculatePoFinancials,
  CaldorPoDocumentData,
  DEFAULT_CALDOR_PROFILE,
  generateNextPoNumber,
  validateCaldorPo,
} from "@/lib/caldor-po";
import { isB2Configured, uploadToB2 } from "@/lib/b2";
import { recordAuditLog } from "@/lib/audit";

const createPoSchema = z.object({
  action: z.literal("CREATE_PO"),
  ocrJobId: z.string().optional(),
  vendorId: z.string().optional(),
  quotationRef: z.string().default(""),
  supplierName: z.string().min(1),
  supplierAddress: z.string().default(""),
  supplierGstin: z.string().default(""),
  supplierPhone: z.string().default(""),
  supplierEmail: z.string().default(""),
  supplierStateCode: z.string().default(""),
  additionalCharges: z.coerce.number().min(0).default(0),
  paymentTerms: z.string().default("100% within 30 days from date of delivery"),
  quotationStrictTerms: z
    .string()
    .default("All items ordered strictly as per supplier quotation reference."),
  ncnrTerms: z
    .string()
    .default("Non-Cancellable & Non-Reschedulable (NCNR) for custom/special components."),
  leadTimeTerms: z.string().default("2–4 Weeks from PO issue date"),
  availabilityTerms: z
    .string()
    .default("Subject to prior stock confirmation at the time of PO acceptance."),
  r2SourceDocKey: z.string().optional(),
  submitForApproval: z.boolean().default(true),
  items: z
    .array(
      z.object({
        partName: z.string().min(1),
        description: z.string().min(1),
        quantity: z.coerce.number().positive(),
        unitPrice: z.coerce.number().min(0),
        discountPct: z.coerce.number().min(0).max(100).default(0),
        taxRate: z.coerce.number().min(0).default(18),
        unit: z.string().default("Nos"),
      })
    )
    .min(1),
});

const workflowSchema = z.object({
  purchaseOrderId: z.string().min(1),
  action: z.enum(["SUBMIT_REVIEW", "APPROVE", "REJECT", "ISSUE", "CANCEL", "NEW_REVISION"]),
  authorizedSignatory: z.string().optional(),
  signatoryDesignation: z.string().optional(),
  remarks: z.string().optional(),
});

export async function GET() {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "ADMIN",
      "PURCHASE_MANAGER",
      "PURCHASE_EMPLOYEE",
      "STORE_MANAGER",
      "ACCOUNTS_MANAGER",
      "FINANCE_EXECUTIVE",
    ]);

    const [orders, vendors, org] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where: { organizationId: user.organizationId },
        include: {
          vendor: { select: { id: true, companyName: true, gstin: true } },
          createdBy: { select: { fullName: true } },
          items: true,
          events: { orderBy: { createdAt: "desc" }, take: 5 },
        },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.vendor.findMany({
        where: { organizationId: user.organizationId, status: "APPROVED", deletedAt: null },
        select: {
          id: true,
          companyName: true,
          registeredAddress: true,
          gstin: true,
          phone: true,
          email: true,
        },
      }),
      prisma.organization.findUnique({
        where: { id: user.organizationId },
        select: {
          legalName: true,
          address: true,
          gstin: true,
          stateCode: true,
          poPrefix: true,
          contactPerson: true,
          contactMobile: true,
          contactEmail: true,
        },
      }),
    ]);

    return NextResponse.json({
      orders,
      vendors,
      company: org || DEFAULT_CALDOR_PROFILE,
      b2Configured: isB2Configured(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "ADMIN",
      "PURCHASE_MANAGER",
      "PURCHASE_EMPLOYEE",
    ]);

    const contentType = req.headers.get("content-type") || "";

    // Branch 1: Quotation / Proforma Upload + AI Extraction
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      const rawTextInput = formData.get("rawText") as string | null;

      let fileName = "pasted-quotation.txt";
      let mimeType = "text/plain";
      let rawText = rawTextInput || "";
      let fileBuffer: Buffer | undefined;
      let r2SourceDocKey: string | null = null;

      if (file) {
        fileName = file.name;
        const extracted = await extractRawTextFromUpload(file);
        rawText = extracted.rawText;
        fileBuffer = extracted.buffer;
        mimeType = extracted.mimeType;

        const b2Res = await uploadToB2({
          key: `quotations/${Date.now()}-${fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}`,
          body: extracted.buffer,
          contentType: mimeType,
        });
        r2SourceDocKey = b2Res.key;
      }

      if (!rawText.trim() && !fileBuffer) {
        return NextResponse.json(
          { error: "No extractable text found in uploaded quotation." },
          { status: 400 }
        );
      }

      const extractedData = await extractQuotationWithAi(rawText, fileBuffer, mimeType);

      const job = await prisma.ocrJob.create({
        data: {
          uploadedById: user.id,
          fileName,
          mimeType,
          detectedDocType:
            extractedData.documentType === "COMMERCIAL_INVOICE"
              ? "INVOICE"
              : "VENDOR_QUOTATION",
          status: "NEEDS_REVIEW",
          rawText: rawText.slice(0, 15000),
          extractedFields: extractedData as object,
          confidenceScores: extractedData.confidenceScores as object,
        },
      });

      return NextResponse.json(
        {
          job,
          extractedData,
          r2SourceDocKey,
        },
        { status: 201 }
      );
    }

    // Branch 2: Create PO from Validated Extraction Preview
    const body = await parseBody(req, createPoSchema);
    const org = await prisma.organization.findUnique({ where: { id: user.organizationId } });
    const orgStateCode = org?.stateCode || "33";
    const supplierState =
      body.supplierStateCode ||
      (body.supplierGstin.length >= 2 ? body.supplierGstin.slice(0, 2) : "");

    const financials = calculatePoFinancials(
      body.items,
      body.additionalCharges,
      orgStateCode,
      supplierState
    );

    const warnings = validateCaldorPo({
      supplierName: body.supplierName,
      supplierGstin: body.supplierGstin,
      quotationRef: body.quotationRef,
      paymentTerms: body.paymentTerms,
      items: body.items,
    });

    // Resolve vendorId: use provided or find/create supplier record
    let vendorId = body.vendorId;
    if (!vendorId) {
      const existingVendor = await prisma.vendor.findFirst({
        where: {
          organizationId: user.organizationId,
          companyName: { equals: body.supplierName, mode: "insensitive" },
        },
      });
      if (existingVendor) {
        vendorId = existingVendor.id;
      } else {
        const createdVendor = await prisma.vendor.create({
          data: {
            organizationId: user.organizationId,
            code: `VND-${Date.now().toString().slice(-6)}`,
            companyName: body.supplierName,
            gstin: body.supplierGstin || null,
            contactPerson: body.supplierName,
            email: body.supplierEmail || "supplier@pending.local",
            phone: body.supplierPhone || "—",
            registeredAddress: body.supplierAddress || "—",
            status: "APPROVED",
          },
        });
        vendorId = createdVendor.id;
      }
    }

    const po = await prisma.$transaction(async (tx) => {
      const poNumber = await generateNextPoNumber(
        tx,
        user.organizationId,
        org?.poPrefix || "CHTPL-PO"
      );

      const created = await tx.purchaseOrder.create({
        data: {
          organizationId: user.organizationId,
          vendorId,
          createdById: user.id,
          ocrJobId: body.ocrJobId || null,
          poNumber,
          revision: 1,
          expectedDeliveryDate: new Date(Date.now() + 14 * 86400000),
          quotationRef: body.quotationRef || null,
          supplierName: body.supplierName,
          supplierAddress: body.supplierAddress,
          supplierGstin: body.supplierGstin,
          supplierPhone: body.supplierPhone,
          supplierEmail: body.supplierEmail,
          supplierStateCode: supplierState || null,
          billingAddress: org?.address || DEFAULT_CALDOR_PROFILE.address,
          shippingAddress: org?.address || DEFAULT_CALDOR_PROFILE.address,
          paymentTerms: body.paymentTerms,
          currency: "INR",
          taxTreatment: financials.taxTreatment,
          subtotal: financials.taxableAmount,
          taxAmount: financials.totalTax,
          cgstAmount: financials.cgstAmount,
          sgstAmount: financials.sgstAmount,
          igstAmount: financials.igstAmount,
          shippingCharges: financials.additionalCharges,
          totalAmount: financials.grandTotal,
          quotationStrictTerms: body.quotationStrictTerms,
          ncnrTerms: body.ncnrTerms,
          leadTimeTerms: body.leadTimeTerms,
          availabilityTerms: body.availabilityTerms,
          r2SourceDocKey: body.r2SourceDocKey || null,
          status: body.submitForApproval ? PoStatus.PENDING_APPROVAL : PoStatus.DRAFT,
          items: {
            create: financials.lines.map((l) => ({
              partNumber: l.partName,
              mpn: l.partName,
              description: l.description,
              quantity: l.quantity,
              unit: l.unit,
              unitPrice: l.unitPrice,
              discountPct: l.discountPct,
              taxRate: l.taxRate,
              taxAmount: l.lineTax,
              totalPrice: l.lineTotal,
            })),
          },
          events: {
            create: {
              eventType: "AI_PO_CREATED",
              description: `PO ${poNumber} created from AI/OCR quotation preview`,
              actorName: user.fullName,
            },
          },
        },
        include: { items: true, vendor: true },
      });

      if (body.ocrJobId) {
        await tx.ocrJob.update({
          where: { id: body.ocrJobId },
          data: { status: "CONFIRMED", confirmedAt: new Date() },
        });
      }

      return created;
    });

    await recordAuditLog({
      userId: user.id,
      action: "CREATE_CALDOR_AI_PO",
      entityType: "PurchaseOrder",
      entityId: po.id,
      newValue: { poNumber: po.poNumber, totalAmount: po.totalAmount, taxTreatment: po.taxTreatment },
    });

    return NextResponse.json({ order: po, warnings }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "ADMIN", "PURCHASE_MANAGER"]);
    const body = await parseBody(req, workflowSchema);

    const po = await prisma.purchaseOrder.findUnique({
      where: { id: body.purchaseOrderId },
      include: { items: true, vendor: true, organization: true },
    });
    if (!po) return NextResponse.json({ error: "Purchase order not found" }, { status: 404 });

    let nextStatus: PoStatus = po.status;
    let nextRevision = po.revision;

    if (body.action === "SUBMIT_REVIEW") nextStatus = "PENDING_REVIEW";
    else if (body.action === "APPROVE") nextStatus = "APPROVED";
    else if (body.action === "REJECT") nextStatus = "REJECTED";
    else if (body.action === "ISSUE") nextStatus = "ISSUED";
    else if (body.action === "CANCEL") nextStatus = "CANCELLED";
    else if (body.action === "NEW_REVISION") {
      nextRevision += 1;
      nextStatus = "PENDING_APPROVAL";
    }

    let r2PdfKey = po.r2PdfKey;
    let r2ExcelKey = po.r2ExcelKey;

    if (nextStatus === "APPROVED" || nextStatus === "ISSUED") {
      const docData: CaldorPoDocumentData = {
        poNumber: po.poNumber,
        poDate: po.poDate.toLocaleDateString("en-IN"),
        revision: nextRevision,
        status: nextStatus,
        quotationRef: po.quotationRef || "—",
        company: {
          legalName: po.organization.legalName || DEFAULT_CALDOR_PROFILE.legalName,
          address: po.organization.address || DEFAULT_CALDOR_PROFILE.address,
          gstin: po.organization.gstin || DEFAULT_CALDOR_PROFILE.gstin,
          stateCode: po.organization.stateCode || "33",
          poPrefix: po.organization.poPrefix || "CHTPL-PO",
          contactPerson: po.organization.contactPerson || DEFAULT_CALDOR_PROFILE.contactPerson,
          contactMobile: po.organization.contactMobile || DEFAULT_CALDOR_PROFILE.contactMobile,
          contactEmail: po.organization.contactEmail || DEFAULT_CALDOR_PROFILE.contactEmail,
        },
        supplier: {
          name: po.supplierName || po.vendor.companyName,
          address: po.supplierAddress || po.vendor.registeredAddress,
          gstin: po.supplierGstin || po.vendor.gstin || "—",
          phone: po.supplierPhone || po.vendor.phone,
          email: po.supplierEmail || po.vendor.email,
          stateCode: po.supplierStateCode || undefined,
        },
        financials: {
          taxTreatment: po.taxTreatment === "CGST_SGST" ? "CGST_SGST" : "IGST",
          taxableAmount: po.subtotal,
          cgstAmount: po.cgstAmount,
          sgstAmount: po.sgstAmount,
          igstAmount: po.igstAmount,
          totalTax: po.taxAmount,
          additionalCharges: po.shippingCharges,
          grandTotal: po.totalAmount,
          lines: po.items.map((it, idx) => ({
            sno: idx + 1,
            partName: it.partNumber,
            description: it.description,
            quantity: it.quantity,
            unit: it.unit,
            unitPrice: it.unitPrice,
            discountPct: it.discountPct,
            taxRate: it.taxRate,
            lineTaxable: Number((it.quantity * it.unitPrice * (1 - it.discountPct / 100)).toFixed(2)),
            lineTax: it.taxAmount,
            lineTotal: it.totalPrice,
          })),
        },
        terms: {
          quotationStrictTerms:
            po.quotationStrictTerms || "All items ordered strictly as per quotation reference.",
          ncnrTerms: po.ncnrTerms || "NCNR applies where specified.",
          paymentTerms: po.paymentTerms,
          leadTimeTerms: po.leadTimeTerms || "2–4 Weeks",
          availabilityTerms: po.availabilityTerms || "Subject to stock availability.",
        },
        authorization: {
          signatoryName: body.authorizedSignatory || user.fullName,
          designation: body.signatoryDesignation || "Authorized Signatory",
          approvalDate: new Date().toLocaleDateString("en-IN"),
        },
      };

      const pdfDoc = buildCaldorPoPdf(docData);
      const pdfBuf = Buffer.from(pdfDoc.output("arraybuffer"));
      const excelBuf = buildCaldorPoExcelBuffer(docData);

      const [pdfUp, xlUp] = await Promise.all([
        uploadToB2({
          key: `purchase-orders/${po.poNumber}-Rev${nextRevision}.pdf`,
          body: pdfBuf,
          contentType: "application/pdf",
        }),
        uploadToB2({
          key: `purchase-orders/${po.poNumber}-Rev${nextRevision}.xlsx`,
          body: excelBuf,
          contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
      ]);

      r2PdfKey = pdfUp.key ?? r2PdfKey;
      r2ExcelKey = xlUp.key ?? r2ExcelKey;
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id: po.id },
      data: {
        status: nextStatus,
        revision: nextRevision,
        authorizedSignatory: body.authorizedSignatory || (nextStatus === "APPROVED" || nextStatus === "ISSUED" ? user.fullName : po.authorizedSignatory),
        signatoryDesignation: body.signatoryDesignation || po.signatoryDesignation,
        approvedById: nextStatus === "APPROVED" || nextStatus === "ISSUED" ? user.id : po.approvedById,
        approvedAt: nextStatus === "APPROVED" || nextStatus === "ISSUED" ? new Date() : po.approvedAt,
        cancellationReason: nextStatus === "CANCELLED" ? body.remarks || "Cancelled" : po.cancellationReason,
        r2PdfKey,
        r2ExcelKey,
        events: {
          create: {
            eventType: `PO_${body.action}`,
            description: body.remarks || `PO ${po.poNumber} ${nextStatus} (Rev ${nextRevision})`,
            actorName: user.fullName,
          },
        },
      },
      include: { items: true, vendor: true },
    });

    await recordAuditLog({
      userId: user.id,
      action: `PO_${body.action}`,
      entityType: "PurchaseOrder",
      entityId: po.id,
      prevValue: { status: po.status, revision: po.revision },
      newValue: { status: nextStatus, revision: nextRevision, r2PdfKey, r2ExcelKey },
    });

    return NextResponse.json({ order: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
