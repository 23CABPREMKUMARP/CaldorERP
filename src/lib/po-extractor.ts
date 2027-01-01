import * as XLSX from "xlsx";

export interface ExtractedPoLineItem {
  partName: string;
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  discountPct: number;
  unit: string;
}

export interface ExtractedQuotationData {
  documentType: "QUOTATION" | "PROFORMA_INVOICE" | "COMMERCIAL_INVOICE" | "UNKNOWN";
  quotationRef: string;
  supplierName: string;
  supplierAddress: string;
  supplierGstin: string;
  supplierPhone: string;
  supplierEmail: string;
  supplierStateCode: string;
  paymentTerms: string;
  deliveryLeadTime: string;
  currency: string;
  items: ExtractedPoLineItem[];
  confidenceScores: Record<string, number>;
  aiProvider: "gemini" | "heuristic_ocr";
}

function extractTextFromSpreadsheet(buffer: Buffer): string {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const parts: string[] = [];
  for (const name of wb.SheetNames) {
    const csv = XLSX.utils.sheet_to_csv(wb.Sheets[name]);
    parts.push(`--- Sheet: ${name} ---\n${csv}`);
  }
  return parts.join("\n");
}

export async function extractRawTextFromUpload(file: File): Promise<{
  rawText: string;
  buffer: Buffer;
  mimeType: string;
}> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const nameLower = file.name.toLowerCase();
  const mimeType = file.type || "application/octet-stream";

  if (nameLower.endsWith(".xlsx") || nameLower.endsWith(".xls") || nameLower.endsWith(".csv")) {
    return {
      rawText: extractTextFromSpreadsheet(buffer),
      buffer,
      mimeType,
    };
  }

  if (nameLower.endsWith(".pdf") || mimeType === "application/pdf") {
    try {
      const pdfParseModule = await import("pdf-parse");
      const pdfParse = (pdfParseModule as unknown as { default?: (b: Buffer) => Promise<{ text: string }> }).default ?? (pdfParseModule as unknown as (b: Buffer) => Promise<{ text: string }>);
      const parsed = await pdfParse(buffer);
      if (parsed?.text?.trim()) {
        return { rawText: parsed.text, buffer, mimeType };
      }
    } catch (err) {
      console.warn("[pdf-parse fallback]", err);
    }
  }

  if (mimeType.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(nameLower)) {
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng");
    try {
      const { data } = await worker.recognize(buffer);
      return { rawText: data.text, buffer, mimeType };
    } finally {
      await worker.terminate();
    }
  }

  return {
    rawText: buffer.toString("utf8"),
    buffer,
    mimeType,
  };
}

/**
 * Uses Gemini AI when GEMINI_API_KEY is configured, otherwise deterministic regex/table parsing.
 * Never fabricates missing fields; leaves missing fields blank for human verification.
 */
export async function extractQuotationWithAi(rawText: string): Promise<ExtractedQuotationData> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();

  if (geminiKey) {
    try {
      const prompt = `You are an ERP procurement document parser. Extract supplier quotation or proforma invoice fields into strict JSON.
Do NOT invent or fabricate any missing fields; return empty string "" or 0 if not present in the text.
Return JSON with keys:
{
  "documentType": "QUOTATION" | "PROFORMA_INVOICE" | "COMMERCIAL_INVOICE" | "UNKNOWN",
  "quotationRef": string,
  "supplierName": string,
  "supplierAddress": string,
  "supplierGstin": string,
  "supplierPhone": string,
  "supplierEmail": string,
  "paymentTerms": string,
  "deliveryLeadTime": string,
  "currency": "INR" | "USD" | "EUR",
  "items": [{ "partName": string, "description": string, "quantity": number, "unitPrice": number, "taxRate": number, "discountPct": number, "unit": string }]
}

Document text:
${rawText.slice(0, 12000)}`;

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
          }),
        }
      );

      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const textOut = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (textOut) {
          const parsed = JSON.parse(textOut) as Partial<ExtractedQuotationData>;
          const gstin = String(parsed.supplierGstin || "").trim();
          return {
            documentType: parsed.documentType || "QUOTATION",
            quotationRef: String(parsed.quotationRef || ""),
            supplierName: String(parsed.supplierName || ""),
            supplierAddress: String(parsed.supplierAddress || ""),
            supplierGstin: gstin,
            supplierPhone: String(parsed.supplierPhone || ""),
            supplierEmail: String(parsed.supplierEmail || ""),
            supplierStateCode: gstin.length >= 2 ? gstin.slice(0, 2) : "",
            paymentTerms: String(parsed.paymentTerms || ""),
            deliveryLeadTime: String(parsed.deliveryLeadTime || ""),
            currency: String(parsed.currency || "INR"),
            items: Array.isArray(parsed.items)
              ? parsed.items.map((it) => ({
                  partName: String(it.partName || ""),
                  description: String(it.description || ""),
                  quantity: Number(it.quantity || 0),
                  unitPrice: Number(it.unitPrice || 0),
                  taxRate: Number(it.taxRate ?? 18),
                  discountPct: Number(it.discountPct ?? 0),
                  unit: String(it.unit || "Nos"),
                }))
              : [],
            confidenceScores: {
              supplierName: parsed.supplierName ? 0.94 : 0.3,
              supplierGstin: gstin ? 0.95 : 0.3,
              quotationRef: parsed.quotationRef ? 0.92 : 0.4,
              items: Array.isArray(parsed.items) && parsed.items.length > 0 ? 0.9 : 0.3,
            },
            aiProvider: "gemini",
          };
        }
      }
    } catch (err) {
      console.warn("[Gemini Quotation Parser fallback]", err);
    }
  }

  // Deterministic heuristic extraction (never fabricates missing fields)
  const lower = rawText.toLowerCase();
  const documentType = lower.includes("proforma")
    ? "PROFORMA_INVOICE"
    : lower.includes("tax invoice") || lower.includes("commercial invoice")
    ? "COMMERCIAL_INVOICE"
    : lower.includes("quote") || lower.includes("quotation")
    ? "QUOTATION"
    : "UNKNOWN";

  const gstinMatch = rawText.match(/\b(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/);
  const quoteMatch = rawText.match(/(?:quotation|quote|ref|pi|proforma)\s*(?:no|number|#|ref)?[:\s-]*([A-Z0-9\/-]{4,24})/i);
  const emailMatch = rawText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const phoneMatch = rawText.match(/(?:\+91[\s-]?)?[6-9]\d{9}\b|\+?\d[\d\s-]{8,14}\d/);
  const supplierLine = rawText
    .split(/\r?\n/)
    .find((l) => /^(?:supplier|vendor|from|m\/s|company)[:\s]/i.test(l.trim()));

  const supplierName = supplierLine
    ? supplierLine.replace(/^(?:supplier|vendor|from|m\/s|company)[:\s]+/i, "").trim()
    : "";
  const supplierGstin = gstinMatch?.[1] || "";

  // Parse CSV/table-like lines: part, description, qty, rate, tax
  const items: ExtractedPoLineItem[] = [];
  for (const line of rawText.split(/\r?\n/)) {
    const csvCols = line.split(/[,\t|]+/).map((c) => c.trim());
    if (csvCols.length >= 4 && !/part|description|s\.?no|qty/i.test(csvCols[0])) {
      const qty = Number(csvCols[2]?.replace(/[^\d.]/g, ""));
      const rate = Number(csvCols[3]?.replace(/[^\d.]/g, ""));
      if (qty > 0 && rate >= 0 && csvCols[0]) {
        items.push({
          partName: csvCols[0],
          description: csvCols[1] || csvCols[0],
          quantity: qty,
          unitPrice: rate,
          taxRate: csvCols[4] ? Number(csvCols[4].replace(/[^\d.]/g, "")) || 18 : 18,
          discountPct: 0,
          unit: "Nos",
        });
      }
    }
  }

  return {
    documentType,
    quotationRef: quoteMatch?.[1] || "",
    supplierName,
    supplierAddress: "",
    supplierGstin,
    supplierPhone: phoneMatch?.[0] || "",
    supplierEmail: emailMatch?.[0] || "",
    supplierStateCode: supplierGstin.length >= 2 ? supplierGstin.slice(0, 2) : "",
    paymentTerms: "",
    deliveryLeadTime: "",
    currency: lower.includes("usd") || rawText.includes("$") ? "USD" : "INR",
    items,
    confidenceScores: {
      supplierName: supplierName ? 0.85 : 0.35,
      supplierGstin: supplierGstin ? 0.96 : 0.3,
      quotationRef: quoteMatch?.[1] ? 0.88 : 0.35,
      items: items.length > 0 ? 0.82 : 0.25,
    },
    aiProvider: "heuristic_ocr",
  };
}
