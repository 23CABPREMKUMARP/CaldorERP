import { OcrDocType } from "@prisma/client";

export interface OcrExtractionResult {
  docType: OcrDocType;
  fields: Record<string, string | number | { mpn: string; qty: number; unitPrice?: number }[]>;
  confidenceScores: Record<string, number>;
}

/**
 * Classifies document text and extracts structured ERP fields with per-field confidence scores.
 * Fields below 0.80 confidence are flagged in the UI for human review.
 */
export function extractStructuredFields(rawText: string): OcrExtractionResult {
  const text = rawText.trim();
  const lower = text.toLowerCase();

  let docType: OcrDocType = "UNKNOWN";
  if (lower.includes("invoice") || lower.includes("gstin")) {
    docType = "INVOICE";
  } else if (lower.includes("delivery note") || lower.includes("tracking") || lower.includes("dispatched")) {
    docType = "DELIVERY_NOTE";
  } else if (lower.includes("quotation") || lower.includes("quote") || lower.includes("valid until")) {
    docType = "VENDOR_QUOTATION";
  } else if (lower.includes("purchase order") || lower.includes("po number") || /po-\d{4}/i.test(text)) {
    docType = "PURCHASE_ORDER";
  } else if (lower.includes("bom") || lower.includes("designator") || lower.includes("mpn")) {
    docType = "BOM_DOCUMENT";
  }

  const fields: Record<string, string | number | { mpn: string; qty: number; unitPrice?: number }[]> = {};
  const confidenceScores: Record<string, number> = {};

  const poMatch = text.match(/PO-\d{4}-\d+/i);
  if (poMatch) {
    fields.poNumber = poMatch[0].toUpperCase();
    confidenceScores.poNumber = 0.96;
  }

  const invMatch = text.match(/INV[-\s]?\d{4}[-\s]?\d+/i);
  if (invMatch) {
    fields.invoiceNumber = invMatch[0].toUpperCase();
    confidenceScores.invoiceNumber = 0.94;
  }

  const gstMatch = text.match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/);
  if (gstMatch) {
    fields.gstin = gstMatch[0];
    confidenceScores.gstin = 0.95;
  }

  const totalMatch = text.match(/(?:total|grand total|amount)[:\s]*\$?\s*([\d,]+\.\d{2})/i);
  if (totalMatch) {
    fields.totalAmount = Number(totalMatch[1].replace(/,/g, ""));
    confidenceScores.totalAmount = 0.88;
  } else {
    fields.totalAmount = 0;
    confidenceScores.totalAmount = 0.45;
  }

  const dateMatch = text.match(/\b(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})\b/);
  if (dateMatch) {
    fields.documentDate = dateMatch[1];
    confidenceScores.documentDate = 0.91;
  } else {
    fields.documentDate = new Date().toISOString().split("T")[0];
    confidenceScores.documentDate = 0.55;
  }

  const vendorLine = text
    .split("\n")
    .find((l) => /vendor|supplier|from:/i.test(l));
  if (vendorLine) {
    fields.vendorName = vendorLine.replace(/vendor:|supplier:|from:/i, "").trim();
    confidenceScores.vendorName = 0.84;
  } else {
    fields.vendorName = "Unverified Supplier";
    confidenceScores.vendorName = 0.52;
  }

  return { docType, fields, confidenceScores };
}
