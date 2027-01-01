"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  ScanText,
  Upload,
  CheckCircle2,
  AlertTriangle,
  FileText,
  FileSpreadsheet,
  Plus,
  Trash2,
  Settings,
  X,
  Send,
  XCircle,
  Eye,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  buildCaldorPoPdf,
  calculatePoFinancials,
  CaldorCompanyProfile,
  DEFAULT_CALDOR_PROFILE,
  validateCaldorPo,
} from "@/lib/caldor-po";

interface OcrJob {
  id: string;
  fileName: string;
  detectedDocType: string;
  status: string;
  rawText?: string | null;
  extractedFields: Record<string, unknown>;
  confidenceScores: Record<string, number>;
  createdAt: string;
}

interface PoLineDraft {
  partName: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discountPct: number;
  taxRate: number;
  unit: string;
}

interface VendorOption {
  id: string;
  companyName: string;
  registeredAddress: string;
  gstin: string | null;
  phone: string;
  email: string;
}

interface GeneratedPo {
  id: string;
  poNumber: string;
  revision: number;
  poDate: string;
  quotationRef: string | null;
  supplierName: string | null;
  supplierAddress: string | null;
  supplierGstin: string | null;
  supplierPhone: string | null;
  supplierEmail: string | null;
  supplierStateCode: string | null;
  taxTreatment: string;
  subtotal: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxAmount: number;
  shippingCharges: number;
  totalAmount: number;
  paymentTerms: string;
  quotationStrictTerms: string | null;
  ncnrTerms: string | null;
  leadTimeTerms: string | null;
  availabilityTerms: string | null;
  authorizedSignatory: string | null;
  signatoryDesignation: string | null;
  approvedAt: string | null;
  r2PdfKey: string | null;
  r2ExcelKey: string | null;
  status: string;
  vendor: { companyName: string; gstin: string | null };
  items: {
    id: string;
    partNumber: string;
    description: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    discountPct: number;
    taxRate: number;
    taxAmount: number;
    totalPrice: number;
  }[];
}

export function OcrClient() {
  const [mode, setMode] = useState<"po" | "general">("po");

  // General OCR state
  const [jobs, setJobs] = useState<OcrJob[]>([]);
  const [activeJob, setActiveJob] = useState<OcrJob | null>(null);
  const [editedFields, setEditedFields] = useState<Record<string, string>>({});
  const [rawText, setRawText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [processing, setProcessing] = useState(false);

  // AI PO Generator state
  const [poFile, setPoFile] = useState<File | null>(null);
  const [poRawText, setPoRawText] = useState("");
  const [poExtracting, setPoExtracting] = useState(false);
  const [poOrders, setPoOrders] = useState<GeneratedPo[]>([]);
  const [vendors, setVendors] = useState<VendorOption[]>([]);
  const [company, setCompany] = useState<CaldorCompanyProfile>(DEFAULT_CALDOR_PROFILE);
  const [b2Configured, setB2Configured] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(false);

  const [ocrJobId, setOcrJobId] = useState<string | undefined>(undefined);
  const [r2SourceDocKey, setR2SourceDocKey] = useState<string | undefined>(undefined);
  const [selectedVendorId, setSelectedVendorId] = useState("");
  const [quotationRef, setQuotationRef] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [supplierAddress, setSupplierAddress] = useState("");
  const [supplierGstin, setSupplierGstin] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");
  const [supplierEmail, setSupplierEmail] = useState("");
  const [additionalCharges, setAdditionalCharges] = useState(0);
  const [paymentTerms, setPaymentTerms] = useState("100% within 30 days from date of delivery");
  const [quotationStrictTerms, setQuotationStrictTerms] = useState(
    "All items ordered strictly as per supplier quotation reference."
  );
  const [ncnrTerms, setNcnrTerms] = useState(
    "Non-Cancellable & Non-Reschedulable (NCNR) for custom/special components."
  );
  const [leadTimeTerms, setLeadTimeTerms] = useState("2–4 Weeks from PO issue date");
  const [availabilityTerms, setAvailabilityTerms] = useState(
    "Subject to prior stock confirmation at the time of PO acceptance."
  );
  const [poItems, setPoItems] = useState<PoLineDraft[]>([
    { partName: "", description: "", quantity: 1, unitPrice: 0, discountPct: 0, taxRate: 18, unit: "Nos" },
  ]);

  // Company Settings Modal
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [companyForm, setCompanyForm] = useState<CaldorCompanyProfile>(DEFAULT_CALDOR_PROFILE);

  // PDF Preview Modal
  const [pdfPreview, setPdfPreview] = useState<{ title: string; url: string; fileName: string } | null>(null);

  const loadGeneral = useCallback(async () => {
    const res = await fetch("/api/ocr");
    if (res.ok) {
      const d = await res.json();
      setJobs(d.jobs ?? []);
      if (d.jobs?.[0] && !activeJob) {
        selectJob(d.jobs[0]);
      }
    }
  }, [activeJob]);

  const loadPoData = useCallback(async () => {
    const res = await fetch("/api/ocr/po-generate");
    if (res.ok) {
      const d = await res.json();
      setPoOrders(d.orders ?? []);
      setVendors(d.vendors ?? []);
      if (d.company) {
        setCompany(d.company);
        setCompanyForm(d.company);
      }
      setB2Configured(Boolean(d.b2Configured));
      setGeminiConfigured(Boolean(d.geminiConfigured));
    }
  }, []);

  useEffect(() => {
    loadGeneral();
    loadPoData();
  }, [loadGeneral, loadPoData]);

  const selectJob = (job: OcrJob) => {
    setActiveJob(job);
    const map: Record<string, string> = {};
    for (const [k, v] of Object.entries(job.extractedFields ?? {})) {
      if (typeof v !== "object") {
        map[k] = String(v ?? "");
      }
    }
    setEditedFields(map);
  };

  // General OCR handlers
  const handleProcess = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);
    try {
      const formData = new FormData();
      if (file) formData.append("file", file);
      if (rawText) formData.append("rawText", rawText);

      const res = await fetch("/api/ocr", { method: "POST", body: formData });
      const d = await res.json();
      if (!res.ok) {
        toast.error(d.error || "OCR processing failed");
        return;
      }
      toast.success(`Extracted ${d.job.detectedDocType} — please review & confirm`);
      setRawText("");
      setFile(null);
      selectJob(d.job);
      loadGeneral();
    } finally {
      setProcessing(false);
    }
  };

  const handleConfirm = async () => {
    if (!activeJob) return;
    const res = await fetch("/api/ocr", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId: activeJob.id, confirmedData: editedFields }),
    });
    if (!res.ok) {
      toast.error("Confirmation failed");
      return;
    }
    toast.success("Human-reviewed OCR data confirmed and saved");
    loadGeneral();
  };

  // Quotation AI Extraction handler
  const handleExtractQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    setPoExtracting(true);
    try {
      const fd = new FormData();
      if (poFile) fd.append("file", poFile);
      if (poRawText) fd.append("rawText", poRawText);

      const res = await fetch("/api/ocr/po-generate", { method: "POST", body: fd });
      const d = await res.json();
      if (!res.ok) {
        toast.error(d.error || "Quotation extraction failed");
        return;
      }

      const ext = d.extractedData;
      setOcrJobId(d.job?.id);
      setR2SourceDocKey(d.r2SourceDocKey || undefined);
      setQuotationRef(ext.quotationRef || "");
      setSupplierName(ext.supplierName || "");
      setSupplierAddress(ext.supplierAddress || "");
      setSupplierGstin(ext.supplierGstin || "");
      setSupplierPhone(ext.supplierPhone || "");
      setSupplierEmail(ext.supplierEmail || "");
      if (ext.paymentTerms) setPaymentTerms(ext.paymentTerms);
      if (ext.deliveryLeadTime) setLeadTimeTerms(ext.deliveryLeadTime);
      if (Array.isArray(ext.items) && ext.items.length > 0) {
        setPoItems(ext.items);
      }

      toast.success(
        `Extracted via ${ext.aiProvider === "gemini" ? "Gemini AI" : "Tesseract/OCR"} — verify fields below before generating PO`
      );
    } finally {
      setPoExtracting(false);
    }
  };

  const handleSelectVendor = (vendorId: string) => {
    setSelectedVendorId(vendorId);
    const v = vendors.find((x) => x.id === vendorId);
    if (v) {
      setSupplierName(v.companyName);
      setSupplierAddress(v.registeredAddress);
      setSupplierGstin(v.gstin || "");
      setSupplierPhone(v.phone);
      setSupplierEmail(v.email);
    }
  };

  const supplierState = supplierGstin.length >= 2 ? supplierGstin.slice(0, 2) : "";
  const liveFinancials = calculatePoFinancials(
    poItems,
    additionalCharges,
    company.stateCode,
    supplierState
  );
  const validationWarnings = validateCaldorPo({
    supplierName,
    supplierGstin,
    quotationRef,
    paymentTerms,
    items: poItems,
  });

  const handleCreatePo = async (submitForApproval: boolean) => {
    const res = await fetch("/api/ocr/po-generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_PO",
        ocrJobId,
        vendorId: selectedVendorId || undefined,
        quotationRef,
        supplierName,
        supplierAddress,
        supplierGstin,
        supplierPhone,
        supplierEmail,
        supplierStateCode: supplierState,
        additionalCharges,
        paymentTerms,
        quotationStrictTerms,
        ncnrTerms,
        leadTimeTerms,
        availabilityTerms,
        r2SourceDocKey,
        submitForApproval,
        items: poItems,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to generate PO");
      return;
    }
    toast.success(`Created ${d.order.poNumber} (${d.order.status})`);
    loadPoData();
  };

  const handlePoWorkflow = async (
    purchaseOrderId: string,
    action: "SUBMIT_REVIEW" | "APPROVE" | "REJECT" | "ISSUE" | "CANCEL" | "NEW_REVISION"
  ) => {
    const res = await fetch("/api/ocr/po-generate", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ purchaseOrderId, action }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || `Action ${action} failed`);
      return;
    }
    toast.success(`PO ${d.order.poNumber} updated to ${d.order.status}`);
    loadPoData();
  };

  const previewSavedPo = (po: GeneratedPo) => {
    const pdfDoc = buildCaldorPoPdf({
      poNumber: po.poNumber,
      poDate: formatDate(po.poDate),
      revision: po.revision,
      status: po.status,
      quotationRef: po.quotationRef || "—",
      company,
      supplier: {
        name: po.supplierName || po.vendor.companyName,
        address: po.supplierAddress || "—",
        gstin: po.supplierGstin || po.vendor.gstin || "—",
        phone: po.supplierPhone || "—",
        email: po.supplierEmail || "—",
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
        approvalDate: po.approvedAt ? formatDate(po.approvedAt) : "",
      },
    });
    const url = pdfDoc.output("bloburl").toString();
    setPdfPreview({
      title: `Caldor PO Preview — ${po.poNumber} (Rev ${po.revision})`,
      url,
      fileName: `${po.poNumber}.pdf`,
    });
  };

  const previewDraftPo = () => {
    const pdfDoc = buildCaldorPoPdf({
      poNumber: `${company.poPrefix}-${new Date().getFullYear()}-PREVIEW`,
      poDate: new Date().toLocaleDateString("en-IN"),
      revision: 1,
      status: "DRAFT PREVIEW",
      quotationRef: quotationRef || "—",
      company,
      supplier: {
        name: supplierName || "—",
        address: supplierAddress || "—",
        gstin: supplierGstin || "—",
        phone: supplierPhone || "—",
        email: supplierEmail || "—",
      },
      financials: liveFinancials,
      terms: {
        quotationStrictTerms,
        ncnrTerms,
        paymentTerms,
        leadTimeTerms,
        availabilityTerms,
      },
      authorization: {
        signatoryName: "",
        designation: "",
        approvalDate: "",
      },
    });
    setPdfPreview({
      title: "Caldor PO Template Preview (Draft)",
      url: pdfDoc.output("bloburl").toString(),
      fileName: "Caldor-PO-Preview.pdf",
    });
  };

  const saveCompanySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/company-settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(companyForm),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Only Admin/Super Admin can edit company settings");
      return;
    }
    setCompany(d.company);
    setSettingsOpen(false);
    toast.success("Caldor PO Company Settings saved");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white flex items-center gap-2">
            <ScanText className="h-5 w-5 text-[#123E3C]" /> OCR & AI Purchase Order Generator
          </h1>
          <p className="text-sm text-[#64748B]">
            Upload supplier quotations/proforma invoices to extract items and generate Caldor Health Technologies POs (PDF & Excel).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant={mode === "po" ? "default" : "secondary"} onClick={() => setMode("po")}>
            <FileText className="h-3.5 w-3.5" /> AI PO Generator
          </Button>
          <Button size="sm" variant={mode === "general" ? "default" : "secondary"} onClick={() => setMode("general")}>
            <ScanText className="h-3.5 w-3.5" /> General Document OCR
          </Button>
          <Button size="sm" variant="outline" onClick={() => setSettingsOpen(true)}>
            <Settings className="h-3.5 w-3.5" /> Caldor PO Settings
          </Button>
        </div>
      </div>

      {mode === "po" ? (
        <div className="space-y-6">
          {/* Status Chips */}
          <div className="flex flex-wrap gap-2">
            <Badge variant={geminiConfigured ? "success" : "warning"}>
              AI Extractor: {geminiConfigured ? "Gemini AI + Tesseract" : "Tesseract / Heuristic OCR"}
            </Badge>
            <Badge variant={b2Configured ? "success" : "outline"}>
              Backblaze B2 Storage: {b2Configured ? "Connected" : "Optional (Set B2_* env vars)"}
            </Badge>
            <Badge variant="teal">PO Sequence: {company.poPrefix}-{new Date().getFullYear()}-NNN</Badge>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Step 1: Quotation Upload */}
            <Card className="lg:col-span-1">
              <CardHeader>
                <CardTitle>1. Upload Quotation / Proforma</CardTitle>
                <CardDescription>
                  Supports PDF, Excel (.xlsx/.csv), Word, Scanned Images (PNG/JPG), or text
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleExtractQuotation} className="space-y-3">
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#E2E8F0] p-5 text-center hover:border-[#123E3C]">
                    <Upload className="mb-2 h-6 w-6 text-[#123E3C]" />
                    <span className="text-xs font-medium">
                      {poFile ? poFile.name : "Choose Quotation / Proforma file"}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.xlsx,.xls,.csv,.txt,.doc,.docx,image/*"
                      className="hidden"
                      onChange={(e) => setPoFile(e.target.files?.[0] || null)}
                    />
                  </label>

                  <Textarea
                    rows={5}
                    placeholder={"Or paste quotation text / CSV lines:\nPartName, Description, Qty, Rate, GST%\nSTM32F407VGT6, 32-bit MCU LQFP-100, 10, 850, 18"}
                    value={poRawText}
                    onChange={(e) => setPoRawText(e.target.value)}
                  />

                  <Button
                    type="submit"
                    className="w-full"
                    disabled={poExtracting || (!poFile && !poRawText.trim())}
                  >
                    {poExtracting ? "Extracting..." : "Extract Quotation Fields"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Step 2: Editable PO Preview & Validation */}
            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>2. Caldor PO Editable Preview</CardTitle>
                  <CardDescription>
                    Bill To / Ship To: {company.legalName} ({company.gstin})
                  </CardDescription>
                </div>
                <Button size="sm" variant="outline" onClick={previewDraftPo}>
                  <Eye className="h-3.5 w-3.5" /> Preview Caldor PDF
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                {validationWarnings.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <p className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600" /> Pre-Approval Validation Warnings
                    </p>
                    <ul className="mt-1 list-disc pl-5 space-y-0.5">
                      {validationWarnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#64748B]">Existing Approved Vendor</label>
                    <Select value={selectedVendorId} onChange={(e) => handleSelectVendor(e.target.value)}>
                      <option value="">-- Or enter supplier manually --</option>
                      {vendors.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.companyName}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#64748B]">Supplier Company Name</label>
                    <Input value={supplierName} onChange={(e) => setSupplierName(e.target.value)} placeholder="Supplier Name" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#64748B]">Quotation Reference</label>
                    <Input value={quotationRef} onChange={(e) => setQuotationRef(e.target.value)} placeholder="QTN-2027-01" />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Input value={supplierGstin} onChange={(e) => setSupplierGstin(e.target.value.toUpperCase())} placeholder="Supplier GSTIN (e.g. 29...)" />
                  <Input value={supplierPhone} onChange={(e) => setSupplierPhone(e.target.value)} placeholder="Supplier Phone" />
                  <Input value={supplierEmail} onChange={(e) => setSupplierEmail(e.target.value)} placeholder="Supplier Email" />
                </div>

                <Input value={supplierAddress} onChange={(e) => setSupplierAddress(e.target.value)} placeholder="Supplier Address" />

                {/* PO Items Table */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase text-[#64748B]">
                      PO Line Items ({liveFinancials.taxTreatment === "CGST_SGST" ? "Intrastate CGST+SGST" : "Interstate IGST"})
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setPoItems([
                          ...poItems,
                          { partName: "", description: "", quantity: 1, unitPrice: 0, discountPct: 0, taxRate: 18, unit: "Nos" },
                        ])
                      }
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Row
                    </Button>
                  </div>

                  <div className="space-y-2">
                    {poItems.map((it, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <Input
                          className="col-span-2 text-xs"
                          placeholder="Part Name"
                          value={it.partName}
                          onChange={(e) => {
                            const copy = [...poItems];
                            copy[idx].partName = e.target.value;
                            setPoItems(copy);
                          }}
                        />
                        <Input
                          className="col-span-4 text-xs"
                          placeholder="Full Description"
                          value={it.description}
                          onChange={(e) => {
                            const copy = [...poItems];
                            copy[idx].description = e.target.value;
                            setPoItems(copy);
                          }}
                        />
                        <Input
                          className="col-span-2 text-xs"
                          type="number"
                          placeholder="Qty"
                          value={it.quantity}
                          onChange={(e) => {
                            const copy = [...poItems];
                            copy[idx].quantity = Number(e.target.value);
                            setPoItems(copy);
                          }}
                        />
                        <Input
                          className="col-span-2 text-xs"
                          type="number"
                          step="0.01"
                          placeholder="Rate (Rs.)"
                          value={it.unitPrice}
                          onChange={(e) => {
                            const copy = [...poItems];
                            copy[idx].unitPrice = Number(e.target.value);
                            setPoItems(copy);
                          }}
                        />
                        <Input
                          className="col-span-1 text-xs"
                          type="number"
                          placeholder="Tax%"
                          value={it.taxRate}
                          onChange={(e) => {
                            const copy = [...poItems];
                            copy[idx].taxRate = Number(e.target.value);
                            setPoItems(copy);
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setPoItems(poItems.filter((_, i) => i !== idx))}
                          className="col-span-1 flex justify-center text-[#DC2626] hover:opacity-75 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Page 3 Terms Configuration */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-[#E2E8F0] pt-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#64748B]">Payment Terms</label>
                    <Input value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#64748B]">Delivery Lead Time</label>
                    <Input value={leadTimeTerms} onChange={(e) => setLeadTimeTerms(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#64748B]">NCNR Conditions</label>
                    <Input value={ncnrTerms} onChange={(e) => setNcnrTerms(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#64748B]">Additional Charges (Rs.)</label>
                    <Input
                      type="number"
                      min={0}
                      value={additionalCharges}
                      onChange={(e) => setAdditionalCharges(Number(e.target.value))}
                    />
                  </div>
                </div>

                {/* Financial Totals & Submit */}
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <div className="space-y-1 text-xs">
                    <p>Taxable Amount: <strong>{formatCurrency(liveFinancials.taxableAmount, "INR")}</strong></p>
                    <p>
                      Amount of Tax ({liveFinancials.taxTreatment === "CGST_SGST" ? "CGST+SGST" : "IGST"}):{" "}
                      <strong>{formatCurrency(liveFinancials.totalTax, "INR")}</strong>
                    </p>
                    <p className="text-sm text-[#123E3C]">
                      Total Amount: <strong>{formatCurrency(liveFinancials.grandTotal, "INR")}</strong>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => handleCreatePo(false)}>
                      Save Draft PO
                    </Button>
                    <Button onClick={() => handleCreatePo(true)}>
                      <Send className="h-3.5 w-3.5" /> Submit for PO Approval
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Step 3: Caldor PO Approval, Revision & Export Table */}
          <Card>
            <CardHeader>
              <CardTitle>3. Caldor Purchase Orders — Approval & Export ({poOrders.length})</CardTitle>
              <CardDescription>
                Only authorized users can Approve/Issue POs. Approved/Issued POs are archived to Backblaze B2 (when configured).
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>PO Number</TableHead>
                    <TableHead>Supplier</TableHead>
                    <TableHead>Quote Ref</TableHead>
                    <TableHead>Tax Mode</TableHead>
                    <TableHead>Total (INR)</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Workflow & Exports</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {poOrders.map((po) => (
                    <TableRow key={po.id}>
                      <TableCell className="font-semibold">
                        {po.poNumber} <span className="text-xs text-[#64748B]">(Rev {po.revision})</span>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-medium">{po.supplierName || po.vendor.companyName}</div>
                        <div className="text-[#64748B]">{po.supplierGstin || po.vendor.gstin || "—"}</div>
                      </TableCell>
                      <TableCell className="text-xs">{po.quotationRef || "—"}</TableCell>
                      <TableCell className="text-xs">{po.taxTreatment}</TableCell>
                      <TableCell className="font-semibold">{formatCurrency(po.totalAmount, "INR")}</TableCell>
                      <TableCell>
                        <Badge variant={getStatusVariant(po.status)}>{po.status.replace(/_/g, " ")}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {["DRAFT", "PENDING_REVIEW", "PENDING_APPROVAL"].includes(po.status) && (
                            <>
                              <Button size="sm" onClick={() => handlePoWorkflow(po.id, "APPROVE")}>
                                <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                              </Button>
                              <Button size="sm" variant="danger" onClick={() => handlePoWorkflow(po.id, "REJECT")}>
                                <XCircle className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
                          {po.status === "APPROVED" && (
                            <Button size="sm" onClick={() => handlePoWorkflow(po.id, "ISSUE")}>
                              <Send className="h-3.5 w-3.5" /> Issue PO
                            </Button>
                          )}
                          <Button size="sm" variant="outline" onClick={() => previewSavedPo(po)}>
                            <Eye className="h-3.5 w-3.5" /> PDF
                          </Button>
                          <a
                            href={`/api/ocr/po-generate/${po.id}/export?format=xlsx`}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] px-2.5 text-xs font-medium hover:bg-slate-50"
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5 text-[#123E3C]" /> Excel
                          </a>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      ) : (
        /* General Document OCR Tab */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle>Upload Document</CardTitle>
              <CardDescription>Supports PDF, Scanned PDF, Images (PNG/JPG), Word (.docx), Excel/CSV, or text</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleProcess} className="space-y-3">
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#E2E8F0] p-5 text-center hover:border-[#123E3C]">
                  <Upload className="mb-2 h-6 w-6 text-[#123E3C]" />
                  <span className="text-xs font-medium text-[#111827] dark:text-slate-200">
                    {file ? file.name : "Choose PDF, Word, Excel, Image, or text"}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.xlsx,.xls,.csv,.docx,.txt,image/*"
                    className="hidden"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </label>

                <Textarea
                  rows={5}
                  placeholder={"INVOICE #INV-2026-441\nVendor: element14 Electronics\nGSTIN: 29AAACE4321D1Z2\nPO-2026-0001\nDate: 2026-12-28\nTotal: 582.55"}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                />

                <Button type="submit" className="w-full" disabled={processing || (!file && !rawText.trim())}>
                  {processing ? "Extracting..." : "Run OCR Extraction"}
                </Button>
              </form>

              <div className="border-t border-[#E2E8F0] pt-3 dark:border-slate-800">
                <p className="mb-2 text-xs font-semibold uppercase text-[#64748B]">Recent OCR Jobs</p>
                <div className="space-y-1.5">
                  {jobs.map((j) => (
                    <button
                      key={j.id}
                      onClick={() => selectJob(j)}
                      className={`flex w-full items-center justify-between rounded-md border p-2 text-left text-xs ${
                        activeJob?.id === j.id ? "border-[#123E3C] bg-teal-50/40" : "border-[#E2E8F0]"
                      }`}
                    >
                      <span className="truncate font-medium">{j.fileName}</span>
                      <Badge variant={getStatusVariant(j.status)}>{j.status}</Badge>
                    </button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            {activeJob ? (
              <>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle>Review Extracted Fields — {activeJob.fileName}</CardTitle>
                    <CardDescription>
                      Detected Type: <strong>{activeJob.detectedDocType}</strong> · Created {formatDate(activeJob.createdAt)}
                    </CardDescription>
                  </div>
                  <Badge variant={getStatusVariant(activeJob.status)}>{activeJob.status}</Badge>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {Object.entries(editedFields).map(([key, val]) => {
                      const conf = activeJob.confidenceScores?.[key] ?? 0.5;
                      const uncertain = conf < 0.8;
                      return (
                        <div
                          key={key}
                          className={`rounded-lg border p-3 ${
                            uncertain ? "border-amber-300 bg-amber-50/50 dark:bg-amber-950/20" : "border-[#E2E8F0]"
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-between text-xs">
                            <span className="font-medium capitalize text-[#111827] dark:text-slate-200">{key}</span>
                            <span className={`inline-flex items-center gap-1 font-mono ${uncertain ? "text-[#D97706]" : "text-[#16A34A]"}`}>
                              {uncertain && <AlertTriangle className="h-3 w-3" />}
                              {Math.round(conf * 100)}% conf
                            </span>
                          </div>
                          <Input
                            value={val}
                            onChange={(e) => setEditedFields({ ...editedFields, [key]: e.target.value })}
                          />
                        </div>
                      );
                    })}
                  </div>

                  {activeJob.rawText && (
                    <details className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                      <summary className="cursor-pointer font-semibold text-[#123E3C]">
                        View Extracted Full Document Text ({activeJob.rawText.length} chars)
                      </summary>
                      <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-[#334155]">
                        {activeJob.rawText}
                      </pre>
                    </details>
                  )}

                  <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-4">
                    <p className="text-xs text-[#64748B]">
                      Human confirmation is mandatory before saving OCR output.
                    </p>
                    <Button onClick={handleConfirm} disabled={activeJob.status === "CONFIRMED"}>
                      <CheckCircle2 className="h-4 w-4" />
                      {activeJob.status === "CONFIRMED" ? "Confirmed" : "Confirm & Save"}
                    </Button>
                  </div>
                </CardContent>
              </>
            ) : (
              <CardContent className="py-16 text-center text-sm text-[#64748B]">
                Upload a document or paste text on the left to extract structured ERP fields.
              </CardContent>
            )}
          </Card>
        </div>
      )}

      {/* Caldor Company PO Settings Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Caldor PO Company Settings (Admin Only)</h3>
              <button onClick={() => setSettingsOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={saveCompanySettings} className="space-y-3">
              <Input value={companyForm.legalName} onChange={(e) => setCompanyForm({ ...companyForm, legalName: e.target.value })} placeholder="Company Legal Name" required />
              <Textarea rows={2} value={companyForm.address} onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })} placeholder="Bill To / Ship To Address" required />
              <div className="grid grid-cols-3 gap-2">
                <Input value={companyForm.gstin} onChange={(e) => setCompanyForm({ ...companyForm, gstin: e.target.value })} placeholder="GSTIN" required />
                <Input value={companyForm.stateCode} onChange={(e) => setCompanyForm({ ...companyForm, stateCode: e.target.value })} placeholder="State Code (33)" required />
                <Input value={companyForm.poPrefix} onChange={(e) => setCompanyForm({ ...companyForm, poPrefix: e.target.value })} placeholder="PO Prefix" required />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Input value={companyForm.contactPerson} onChange={(e) => setCompanyForm({ ...companyForm, contactPerson: e.target.value })} placeholder="Kind Attn." required />
                <Input value={companyForm.contactMobile} onChange={(e) => setCompanyForm({ ...companyForm, contactMobile: e.target.value })} placeholder="Mobile" required />
                <Input value={companyForm.contactEmail} onChange={(e) => setCompanyForm({ ...companyForm, contactEmail: e.target.value })} placeholder="Email" required />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setSettingsOpen(false)}>Cancel</Button>
                <Button type="submit">Save Company Settings</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PDF Preview Modal with top-right Download */}
      {pdfPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="flex h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3">
              <h3 className="text-sm font-semibold">{pdfPreview.title}</h3>
              <div className="flex items-center gap-2">
                <a
                  href={pdfPreview.url}
                  download={pdfPreview.fileName}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#123E3C] px-3 text-xs font-medium text-white hover:bg-[#0C2A28]"
                >
                  Download PDF
                </a>
                <button
                  onClick={() => {
                    URL.revokeObjectURL(pdfPreview.url);
                    setPdfPreview(null);
                  }}
                  className="rounded-lg border p-1.5 text-[#64748B]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <iframe src={`${pdfPreview.url}#toolbar=0`} title={pdfPreview.title} className="flex-1 w-full border-0" />
          </div>
        </div>
      )}
    </div>
  );
}
