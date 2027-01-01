import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import {
  buildCaldorPoExcelBuffer,
  buildCaldorPoPdf,
  CaldorPoDocumentData,
  DEFAULT_CALDOR_PROFILE,
} from "@/lib/caldor-po";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth();
    const { id } = await context.params;
    const format = req.nextUrl.searchParams.get("format") || "pdf";

    const po = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: { items: true, vendor: true, organization: true },
    });
    if (!po) {
      return NextResponse.json({ error: "Purchase order not found" }, { status: 404 });
    }

    const docData: CaldorPoDocumentData = {
      poNumber: po.poNumber,
      poDate: po.poDate.toLocaleDateString("en-IN"),
      revision: po.revision,
      status: po.status,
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
        signatoryName: po.authorizedSignatory || "",
        designation: po.signatoryDesignation || "",
        approvalDate: po.approvedAt ? po.approvedAt.toLocaleDateString("en-IN") : "",
      },
    };

    if (format === "xlsx") {
      const buf = buildCaldorPoExcelBuffer(docData);
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${po.poNumber}.xlsx"`,
        },
      });
    }

    const pdfDoc = buildCaldorPoPdf(docData);
    const pdfBuf = Buffer.from(pdfDoc.output("arraybuffer"));
    return new NextResponse(new Uint8Array(pdfBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${po.poNumber}.pdf"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
