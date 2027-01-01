import { Prisma } from "@prisma/client";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";

export interface CaldorCompanyProfile {
  legalName: string;
  address: string;
  gstin: string;
  stateCode: string;
  poPrefix: string;
  contactPerson: string;
  contactMobile: string;
  contactEmail: string;
}

export const DEFAULT_CALDOR_PROFILE: CaldorCompanyProfile = {
  legalName: "Caldor Health Technologies Private Limited",
  address:
    "No 12 Rose Garden, Thondamuthur Main Road, Kurumbapalayam, Vedapatti Post, Coimbatore – 641007.",
  gstin: "33AAKCC7369P1ZW",
  stateCode: "33",
  poPrefix: "CHTPL-PO",
  contactPerson: "Mr. Thilak Chakaravarthi.",
  contactMobile: "+91-8778135520",
  contactEmail: "chakaravarthi@caldorhealthtech.com",
};

export interface CaldorPoLineInput {
  partName: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discountPct?: number;
  taxRate: number;
  unit?: string;
}

export interface CaldorPoFinancials {
  taxTreatment: "IGST" | "CGST_SGST";
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTax: number;
  additionalCharges: number;
  grandTotal: number;
  lines: {
    sno: number;
    partName: string;
    description: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    discountPct: number;
    taxRate: number;
    lineTaxable: number;
    lineTax: number;
    lineTotal: number;
  }[];
}

export interface CaldorPoDocumentData {
  poNumber: string;
  poDate: string;
  revision: number;
  status: string;
  quotationRef: string;
  company: CaldorCompanyProfile;
  supplier: {
    name: string;
    address: string;
    gstin: string;
    phone: string;
    email: string;
    stateCode?: string;
  };
  financials: CaldorPoFinancials;
  terms: {
    quotationStrictTerms: string;
    ncnrTerms: string;
    paymentTerms: string;
    leadTimeTerms: string;
    availabilityTerms: string;
  };
  authorization: {
    signatoryName: string;
    designation: string;
    approvalDate: string;
  };
}

/**
 * Generates transactional year-wise PO number: CHTPL-PO-2027-001.
 * Cancelled PO numbers are never reused because the sequence monotonically increments.
 */
export async function generateNextPoNumber(
  tx: Prisma.TransactionClient,
  organizationId: string,
  prefix = "CHTPL-PO"
): Promise<string> {
  const year = new Date().getFullYear();
  const seq = await tx.poNumberSequence.upsert({
    where: { organizationId_year: { organizationId, year } },
    update: { lastNumber: { increment: 1 } },
    create: { organizationId, year, lastNumber: 1 },
  });
  const padded = String(seq.lastNumber).padStart(3, "0");
  return `${prefix}-${year}-${padded}`;
}

/**
 * Backend financial calculation engine supporting CGST+SGST (intrastate) and IGST (interstate).
 */
export function calculatePoFinancials(
  items: CaldorPoLineInput[],
  additionalCharges = 0,
  orgStateCode = "33",
  supplierStateCode?: string
): CaldorPoFinancials {
  const resolvedSupplierState =
    supplierStateCode && supplierStateCode.trim().length >= 2
      ? supplierStateCode.trim().slice(0, 2)
      : "";

  // Use CGST+SGST when supplier state matches organization state (e.g., 33 Tamil Nadu); otherwise IGST
  const taxTreatment: "IGST" | "CGST_SGST" =
    resolvedSupplierState && resolvedSupplierState === orgStateCode ? "CGST_SGST" : "IGST";

  let taxableAmount = 0;
  let totalTax = 0;

  const lines = items.map((it, idx) => {
    const qty = Number(it.quantity || 0);
    const rate = Number(it.unitPrice || 0);
    const disc = Number(it.discountPct || 0);
    const taxRate = Number(it.taxRate ?? 18);

    const gross = qty * rate;
    const lineTaxable = Number((gross * (1 - disc / 100)).toFixed(2));
    const lineTax = Number(((lineTaxable * taxRate) / 100).toFixed(2));
    const lineTotal = Number((lineTaxable + lineTax).toFixed(2));

    taxableAmount += lineTaxable;
    totalTax += lineTax;

    return {
      sno: idx + 1,
      partName: it.partName,
      description: it.description,
      quantity: qty,
      unit: it.unit || "Nos",
      unitPrice: rate,
      discountPct: disc,
      taxRate,
      lineTaxable,
      lineTax,
      lineTotal,
    };
  });

  taxableAmount = Number(taxableAmount.toFixed(2));
  totalTax = Number(totalTax.toFixed(2));
  const cgstAmount = taxTreatment === "CGST_SGST" ? Number((totalTax / 2).toFixed(2)) : 0;
  const sgstAmount = taxTreatment === "CGST_SGST" ? Number((totalTax - cgstAmount).toFixed(2)) : 0;
  const igstAmount = taxTreatment === "IGST" ? totalTax : 0;
  const charges = Number(Number(additionalCharges || 0).toFixed(2));
  const grandTotal = Number((taxableAmount + totalTax + charges).toFixed(2));

  return {
    taxTreatment,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalTax,
    additionalCharges: charges,
    grandTotal,
    lines,
  };
}

export function validateCaldorPo(data: {
  supplierName: string;
  supplierGstin: string;
  quotationRef: string;
  paymentTerms: string;
  items: CaldorPoLineInput[];
}): string[] {
  const warnings: string[] = [];
  if (!data.supplierName.trim()) warnings.push("Supplier company name is missing.");
  if (!data.supplierGstin.trim()) {
    warnings.push("Supplier GSTIN is missing.");
  } else if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(data.supplierGstin.trim())) {
    warnings.push("Supplier GSTIN format looks invalid (expected 15-character GSTIN).");
  }
  if (!data.quotationRef.trim()) warnings.push("Quotation / Proforma reference is missing.");
  if (!data.paymentTerms.trim()) warnings.push("Payment terms are not specified.");
  if (!data.items || data.items.length === 0) {
    warnings.push("At least one PO line item is required.");
  } else {
    data.items.forEach((it, idx) => {
      if (!it.partName.trim()) warnings.push(`Row ${idx + 1}: Part Name is missing.`);
      if (!it.description.trim()) warnings.push(`Row ${idx + 1}: Description is missing.`);
      if (Number(it.quantity) <= 0) warnings.push(`Row ${idx + 1}: Quantity must be > 0.`);
      if (Number(it.unitPrice) <= 0) warnings.push(`Row ${idx + 1}: Unit Rate must be > 0.`);
      if (Number(it.taxRate) < 0) warnings.push(`Row ${idx + 1}: Tax percentage cannot be negative.`);
    });
  }
  return warnings;
}

function formatInr(val: number): string {
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
}

/**
 * Generates an A4 multi-page Purchase Order PDF matching the Caldor Health Technologies
 * reference PO structure (Page 1: Header/Supplier/Bill-To/Items, Continuation & Financial Summary,
 * Final Page: Payment Terms & Authorized Signature).
 */
export function buildCaldorPoPdf(data: CaldorPoDocumentData): jsPDF {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  const drawHeader = () => {
    // Top Teal Brand Bar
    doc.setFillColor(18, 62, 60); // #123E3C
    doc.rect(margin, 12, 12, 12, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text("CH", margin + 3.2, 19.5);

    // Company Title & Contact
    doc.setTextColor(18, 62, 60);
    doc.setFontSize(13);
    doc.text(data.company.legalName.toUpperCase(), margin + 15, 16.5);

    doc.setTextColor(80, 90, 100);
    doc.setFontSize(8.5);
    doc.setFont("helvetica", "normal");
    doc.text(
      `Email: ${data.company.contactEmail}   |   Contact: ${data.company.contactMobile}`,
      margin + 15,
      22
    );

    // PURCHASE ORDER Title Banner
    doc.setDrawColor(18, 62, 60);
    doc.setLineWidth(0.5);
    doc.line(margin, 27, pageWidth - margin, 27);

    doc.setTextColor(17, 24, 39);
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("PURCHASE ORDER", pageWidth / 2, 34, { align: "center" });
    doc.line(margin, 37, pageWidth - margin, 37);
  };

  drawHeader();

  // Left Box: Vendor / Supplier Section | Right Box: PO Details
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.rect(margin, 40, 106, 36);
  doc.rect(margin + 108, 40, pageWidth - margin * 2 - 108, 36);

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(18, 62, 60);
  doc.text("SUPPLIER / VENDOR DETAILS", margin + 3, 45);
  doc.text("PURCHASE ORDER DETAILS", margin + 111, 45);

  doc.setFont("helvetica", "bold");
  doc.setTextColor(17, 24, 39);
  doc.text(data.supplier.name || "—", margin + 3, 50.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  const supAddrLines = doc.splitTextToSize(data.supplier.address || "—", 100);
  doc.text(supAddrLines.slice(0, 2), margin + 3, 55);
  doc.text(`GSTIN: ${data.supplier.gstin || "—"}`, margin + 3, 64.5);
  doc.text(`Phone: ${data.supplier.phone || "—"}`, margin + 3, 69);
  doc.text(`Email: ${data.supplier.email || "—"}`, margin + 3, 73.5);

  doc.setFont("helvetica", "bold");
  doc.text(`PO Number: ${data.poNumber}`, margin + 111, 51);
  doc.setFont("helvetica", "normal");
  doc.text(`PO Date: ${data.poDate}`, margin + 111, 56.5);
  doc.text(`Revision: Rev ${data.revision}`, margin + 111, 62);
  doc.text(`Quote Ref: ${data.quotationRef || "—"}`, margin + 111, 67.5);
  doc.text(`Status: ${data.status}`, margin + 111, 73);

  // Bill To / Ship To Box
  doc.rect(margin, 79, pageWidth - margin * 2, 28);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(18, 62, 60);
  doc.text("BILL TO / SHIP TO", margin + 3, 84);

  doc.setTextColor(17, 24, 39);
  doc.text(data.company.legalName, margin + 3, 89);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  const billAddr = doc.splitTextToSize(data.company.address, pageWidth - margin * 2 - 6);
  doc.text(billAddr.slice(0, 2), margin + 3, 93.5);
  doc.text(
    `GSTIN: ${data.company.gstin}   |   Kind Attn.: ${data.company.contactPerson}   |   Mobile: ${data.company.contactMobile}`,
    margin + 3,
    102
  );
  doc.text(`Email: ${data.company.contactEmail}`, margin + 3, 105.5);

  // Introductory Text
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.text("We hereby place a Purchase Order for the following components:", margin, 114);

  // Item Table with exact required column headings
  const taxColHeading = data.financials.taxTreatment === "CGST_SGST" ? "GST (CGST+SGST)" : "IGST";

  autoTable(doc, {
    startY: 118,
    margin: { top: 42, left: margin, right: margin, bottom: 20 },
    showHead: "everyPage",
    head: [
      [
        "S.NO",
        "PART NAME",
        "DESCRIPTION",
        "QUANTITY",
        "RATE (RS.)",
        taxColHeading,
        "AMOUNT (RS.)",
      ],
    ],
    body: data.financials.lines.map((l) => [
      String(l.sno),
      l.partName,
      l.description,
      `${l.quantity} ${l.unit}`,
      formatInr(l.unitPrice),
      `${l.taxRate}%`,
      formatInr(l.lineTotal),
    ]),
    styles: {
      fontSize: 8,
      cellPadding: 2.5,
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      textColor: [17, 24, 39],
      overflow: "linebreak",
    },
    headStyles: {
      fillColor: [18, 62, 60],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
    },
    columnStyles: {
      0: { cellWidth: 12, halign: "center" },
      1: { cellWidth: 32 },
      2: { cellWidth: 58 },
      3: { cellWidth: 20, halign: "right" },
      4: { cellWidth: 22, halign: "right" },
      5: { cellWidth: 16, halign: "center" },
      6: { cellWidth: 22, halign: "right" },
    },
    didDrawPage: (hookData) => {
      if (hookData.pageNumber > 1) {
        drawHeader();
      }
    },
  });

  // Financial Summary (keep together)
  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  let summaryY = finalY;
  if (summaryY + 42 > pageHeight - 20) {
    doc.addPage();
    drawHeader();
    summaryY = 44;
  }

  const boxW = 82;
  const boxX = pageWidth - margin - boxW;
  doc.setDrawColor(203, 213, 225);
  doc.rect(boxX, summaryY, boxW, 34);

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  doc.text("Taxable Amount:", boxX + 3, summaryY + 7);
  doc.text(`Rs. ${formatInr(data.financials.taxableAmount)}`, boxX + boxW - 3, summaryY + 7, { align: "right" });

  if (data.financials.taxTreatment === "CGST_SGST") {
    doc.text("Amount of Tax (CGST + SGST):", boxX + 3, summaryY + 13.5);
    doc.text(
      `Rs. ${formatInr(data.financials.totalTax)}`,
      boxX + boxW - 3,
      summaryY + 13.5,
      { align: "right" }
    );
  } else {
    doc.text("Amount of Tax (IGST):", boxX + 3, summaryY + 13.5);
    doc.text(`Rs. ${formatInr(data.financials.igstAmount)}`, boxX + boxW - 3, summaryY + 13.5, {
      align: "right",
    });
  }

  if (data.financials.additionalCharges > 0) {
    doc.text("Additional Charges:", boxX + 3, summaryY + 20);
    doc.text(`Rs. ${formatInr(data.financials.additionalCharges)}`, boxX + boxW - 3, summaryY + 20, {
      align: "right",
    });
  }

  doc.line(boxX, summaryY + 24, boxX + boxW, summaryY + 24);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(18, 62, 60);
  doc.text("Total Amount:", boxX + 3, summaryY + 30.5);
  doc.text(`Rs. ${formatInr(data.financials.grandTotal)}`, boxX + boxW - 3, summaryY + 30.5, {
    align: "right",
  });

  // Page 3 (or dedicated final section) – Payment Terms & Authorization
  doc.addPage();
  drawHeader();

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(18, 62, 60);
  doc.text("TERMS, CONDITIONS & AUTHORIZATION", margin, 46);

  const termsList = [
    `1. Quotation Reference: ${data.terms.quotationStrictTerms}`,
    `2. NCNR Conditions: ${data.terms.ncnrTerms}`,
    `3. Payment Terms: ${data.terms.paymentTerms}`,
    `4. Delivery Lead Time: ${data.terms.leadTimeTerms}`,
    `5. Product Availability: ${data.terms.availabilityTerms}`,
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(17, 24, 39);
  let termY = 55;
  for (const t of termsList) {
    const wrapped = doc.splitTextToSize(t, pageWidth - margin * 2);
    doc.text(wrapped, margin, termY);
    termY += wrapped.length * 5 + 3;
  }

  // Authorization Block
  const authY = Math.max(termY + 12, 130);
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, authY, pageWidth - margin * 2, 48);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text(`For ${data.company.legalName}`, margin + 4, authY + 8);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text("Authorized Signatory:", margin + 4, authY + 26);
  doc.text(data.authorization.signatoryName || "___________________________", margin + 42, authY + 26);

  doc.text("Designation:", margin + 4, authY + 34);
  doc.text(data.authorization.designation || "___________________________", margin + 42, authY + 34);

  doc.text("Approval Date:", margin + 4, authY + 42);
  doc.text(data.authorization.approvalDate || "___________________________", margin + 42, authY + 42);

  doc.setFont("helvetica", "bold");
  doc.text("Authorized Signature", pageWidth - margin - 45, authY + 42);
  doc.line(pageWidth - margin - 52, authY + 36, pageWidth - margin - 6, authY + 36);

  // Page Footers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${data.company.legalName} | GSTIN: ${data.company.gstin} | ${data.poNumber}`,
      margin,
      pageHeight - 9
    );
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 9, { align: "right" });
  }

  return doc;
}

/**
 * Generates an Excel workbook (.xlsx buffer) matching the Caldor PO details.
 */
export function buildCaldorPoExcelBuffer(data: CaldorPoDocumentData): Buffer {
  const aoa: (string | number)[][] = [
    [data.company.legalName.toUpperCase()],
    [`Email: ${data.company.contactEmail} | Contact: ${data.company.contactMobile}`],
    ["PURCHASE ORDER"],
    [],
    ["PO Number", data.poNumber, "PO Date", data.poDate, "Revision", `Rev ${data.revision}`],
    ["Quotation Ref", data.quotationRef, "Status", data.status, "Tax Mode", data.financials.taxTreatment],
    [],
    ["SUPPLIER DETAILS", "", "", "BILL TO / SHIP TO", "", ""],
    ["Company", data.supplier.name, "", "Company", data.company.legalName, ""],
    ["Address", data.supplier.address, "", "Address", data.company.address, ""],
    ["GSTIN", data.supplier.gstin, "", "GSTIN", data.company.gstin, ""],
    ["Phone / Email", `${data.supplier.phone} / ${data.supplier.email}`, "", "Kind Attn.", `${data.company.contactPerson} (${data.company.contactMobile})`, ""],
    [],
    ["S.NO", "PART NAME", "DESCRIPTION", "QUANTITY", "RATE (RS.)", data.financials.taxTreatment === "CGST_SGST" ? "GST %" : "IGST", "AMOUNT (RS.)"],
    ...data.financials.lines.map((l) => [
      l.sno,
      l.partName,
      l.description,
      l.quantity,
      l.unitPrice,
      l.taxRate,
      l.lineTotal,
    ]),
    [],
    ["", "", "", "", "", "Taxable Amount (Rs.)", data.financials.taxableAmount],
    ["", "", "", "", "", "Amount of Tax (Rs.)", data.financials.totalTax],
    ["", "", "", "", "", "Additional Charges (Rs.)", data.financials.additionalCharges],
    ["", "", "", "", "", "Total Amount (Rs.)", data.financials.grandTotal],
    [],
    ["PAYMENT TERMS & AUTHORIZATION"],
    ["Quotation Terms", data.terms.quotationStrictTerms],
    ["NCNR Terms", data.terms.ncnrTerms],
    ["Payment Terms", data.terms.paymentTerms],
    ["Delivery Lead Time", data.terms.leadTimeTerms],
    ["Availability", data.terms.availabilityTerms],
    ["Authorized Signatory", `${data.authorization.signatoryName} (${data.authorization.designation})`, "Approval Date", data.authorization.approvalDate],
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 6 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 6 } },
  ];
  ws["!cols"] = [
    { wch: 10 },
    { wch: 24 },
    { wch: 42 },
    { wch: 12 },
    { wch: 14 },
    { wch: 20 },
    { wch: 16 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "PurchaseOrder");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
