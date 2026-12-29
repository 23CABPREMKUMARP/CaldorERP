"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, CheckCircle2, ArrowRightCircle, FileText, X } from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PdfPreviewModal, usePdfPreview } from "@/components/ui/pdf-preview-modal";
import { formatCurrency, formatDate } from "@/lib/utils";

interface Quotation {
  id: string;
  quotationNumber: string;
  quotationDate: string;
  validityDate: string;
  subtotal: number;
  gstAmount: number;
  totalAmount: number;
  status: string;
  customer: { id: string; companyName: string };
  items: { partNumber: string; description: string; quantity: number; unit: string; unitPrice: number; gstRate: number; totalAmount: number }[];
}

export function QuotationsClient() {
  const { preview, openPreview, closePreview } = usePdfPreview();
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [customers, setCustomers] = useState<{ id: string; companyName: string }[]>([]);
  const [items, setItems] = useState<{ id: string; partNumber: string; name: string; standardPrice: number; unit: string }[]>([]);
  const [open, setOpen] = useState(false);

  const [customerId, setCustomerId] = useState("");
  const [validityDate, setValidityDate] = useState(new Date(Date.now() + 15 * 86400000).toISOString().split("T")[0]);
  const [selectedItemId, setSelectedItemId] = useState("");
  const [qty, setQty] = useState(10);
  const [unitPrice, setUnitPrice] = useState(1500);

  const load = useCallback(async () => {
    const res = await fetch("/api/sales/quotations");
    if (res.ok) {
      const d = await res.json();
      setQuotations(d.quotations ?? []);
      setCustomers(d.customers ?? []);
      setItems(d.items ?? []);
      if (d.customers?.[0]?.id && !customerId) setCustomerId(d.customers[0].id);
      if (d.items?.[0]?.id && !selectedItemId) setSelectedItemId(d.items[0].id);
    }
  }, [customerId, selectedItemId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const item = items.find((i) => i.id === selectedItemId);
    if (!item) return;

    const res = await fetch("/api/sales/quotations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId,
        validityDate,
        items: [
          {
            itemId: item.id,
            partNumber: item.partNumber,
            description: item.name,
            quantity: qty,
            unit: item.unit,
            unitPrice,
            gstRate: 18,
          },
        ],
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to create quotation");
      return;
    }
    toast.success(`Quotation ${d.quotation.quotationNumber} created`);
    setOpen(false);
    load();
  };

  const handleAction = async (quotationId: string, action: "APPROVE" | "CONVERT_TO_SO" | "REJECT") => {
    const res = await fetch("/api/sales/quotations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quotationId, action }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Action failed");
      return;
    }
    toast.success(
      action === "CONVERT_TO_SO"
        ? `Converted to Sales Order ${d.salesOrder.orderNumber}`
        : `Quotation ${action.toLowerCase()}d`
    );
    load();
  };

  const downloadPdf = (q: Quotation) => {
    const doc = new jsPDF();
    doc.setFontSize(15);
    doc.text(`SALES QUOTATION — ${q.quotationNumber}`, 14, 18);
    doc.setFontSize(10);
    doc.text(`Customer: ${q.customer.companyName}`, 14, 28);
    doc.text(`Valid Until: ${formatDate(q.validityDate)} | Currency: INR`, 14, 34);
    autoTable(doc, {
      startY: 42,
      head: [["Part No", "Description", "Qty", "Unit Price (INR)", "GST %", "Total (INR)"]],
      body: q.items.map((i) => [
        i.partNumber,
        i.description,
        `${i.quantity} ${i.unit}`,
        i.unitPrice.toFixed(2),
        `${i.gstRate}%`,
        i.totalAmount.toFixed(2),
      ]),
    });
    openPreview(doc, `${q.quotationNumber}.pdf`, `Quotation Preview — ${q.quotationNumber}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white">
            Sales Quotations (INR)
          </h1>
          <p className="text-sm text-[#64748B]">
            Generate customer quotations with GST, track approvals, export PDFs, and convert to Sales Orders.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> New Quotation
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Quotations ({quotations.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Quotation #</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Valid Until</TableHead>
                <TableHead>Total (incl. GST)</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {quotations.map((q) => (
                <TableRow key={q.id}>
                  <TableCell className="font-semibold">{q.quotationNumber}</TableCell>
                  <TableCell>{q.customer.companyName}</TableCell>
                  <TableCell className="text-xs">{formatDate(q.validityDate)}</TableCell>
                  <TableCell className="font-semibold">{formatCurrency(q.totalAmount, "INR")}</TableCell>
                  <TableCell>
                    <Badge variant={getStatusVariant(q.status)}>{q.status.replace(/_/g, " ")}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      {q.status === "PENDING_APPROVAL" && (
                        <Button size="sm" onClick={() => handleAction(q.id, "APPROVE")}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </Button>
                      )}
                      {q.status === "ACCEPTED" && (
                        <Button size="sm" onClick={() => handleAction(q.id, "CONVERT_TO_SO")}>
                          <ArrowRightCircle className="h-3.5 w-3.5" /> Convert to SO
                        </Button>
                      )}
                      <Button size="sm" variant="outline" onClick={() => downloadPdf(q)}>
                        <FileText className="h-3.5 w-3.5" /> PDF
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Create Sales Quotation</h3>
              <button onClick={() => setOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Customer</label>
                <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.companyName}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Product / Component</label>
                <Select value={selectedItemId} onChange={(e) => setSelectedItemId(e.target.value)}>
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>{i.partNumber} — {i.name}</option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Quantity</label>
                  <Input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Unit Price (₹)</label>
                  <Input type="number" min={1} value={unitPrice} onChange={(e) => setUnitPrice(Number(e.target.value))} required />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Validity Date</label>
                <Input type="date" value={validityDate} onChange={(e) => setValidityDate(e.target.value)} required />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit">Create Quotation</Button>
              </div>
            </form>
          </div>
        </div>
      )}
      <PdfPreviewModal preview={preview} onClose={closePreview} />
    </div>
  );
}
