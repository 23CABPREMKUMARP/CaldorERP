"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, FileText, X } from "lucide-react";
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

interface PurchaseOrder {
  id: string;
  poNumber: string;
  poDate: string;
  expectedDeliveryDate: string;
  status: string;
  currency: string;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  paymentTerms: string;
  vendor: { id: string; companyName: string; email: string };
  items: {
    id: string;
    partNumber: string;
    mpn: string | null;
    description: string;
    quantity: number;
    receivedQty: number;
    unit: string;
    unitPrice: number;
    totalPrice: number;
  }[];
}

interface ApprovedPr {
  id: string;
  prNumber: string;
  preferredVendorId: string | null;
  items: {
    itemId: string | null;
    partNumber: string;
    mpn: string | null;
    description: string;
    requiredQty: number;
    unit: string;
    estimatedUnitPrice: number;
    element14Price: number | null;
  }[];
}

export function PurchaseOrdersClient() {
  const { preview, openPreview, closePreview } = usePdfPreview();
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [vendors, setVendors] = useState<{ id: string; companyName: string }[]>([]);
  const [approvedPrs, setApprovedPrs] = useState<ApprovedPr[]>([]);
  const [open, setOpen] = useState(false);

  const [selectedPrId, setSelectedPrId] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(
    new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]
  );

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/purchase-orders");
    if (res.ok) {
      const d = await res.json();
      setOrders(d.orders ?? []);
      setVendors(d.vendors ?? []);
      setApprovedPrs(d.approvedPrs ?? []);
      if (d.vendors?.[0]?.id && !vendorId) setVendorId(d.vendors[0].id);
      if (d.approvedPrs?.[0]?.id && !selectedPrId) setSelectedPrId(d.approvedPrs[0].id);
    }
  }, [vendorId, selectedPrId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleConvertPr = async (e: React.FormEvent) => {
    e.preventDefault();
    const pr = approvedPrs.find((p) => p.id === selectedPrId);
    if (!pr) {
      toast.error("Select an approved PR to convert");
      return;
    }

    const res = await fetch("/api/v1/purchase-orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "idempotency-key": `po-from-${pr.id}`,
      },
      body: JSON.stringify({
        vendorId: vendorId || pr.preferredVendorId,
        purchaseRequisitionId: pr.id,
        expectedDeliveryDate,
        items: pr.items.map((i) => ({
          itemId: i.itemId || undefined,
          partNumber: i.partNumber,
          mpn: i.mpn || i.partNumber,
          description: i.description,
          quantity: i.requiredQty,
          unit: i.unit,
          unitPrice: i.element14Price ?? i.estimatedUnitPrice,
          taxRate: 18,
        })),
      }),
    });

    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to create PO");
      return;
    }
    toast.success(`Purchase Order ${d.order.poNumber} generated & sent to vendor`);
    setOpen(false);
    load();
  };

  const downloadPoPdf = (po: PurchaseOrder) => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text(`PURCHASE ORDER — ${po.poNumber}`, 14, 18);
    doc.setFontSize(10);
    doc.text(`Vendor: ${po.vendor.companyName}`, 14, 28);
    doc.text(`PO Date: ${formatDate(po.poDate)} | Expected Delivery: ${formatDate(po.expectedDeliveryDate)}`, 14, 34);
    doc.text(`Payment Terms: ${po.paymentTerms} | Status: ${po.status}`, 14, 40);

    autoTable(doc, {
      startY: 48,
      head: [["Part No", "MPN", "Description", "Qty", "Unit Price", "Total"]],
      body: po.items.map((i) => [
        i.partNumber,
        i.mpn || "—",
        i.description,
        `${i.quantity} ${i.unit}`,
        formatCurrency(i.unitPrice, po.currency),
        formatCurrency(i.totalPrice, po.currency),
      ]),
    });

    const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    doc.text(`Subtotal: ${formatCurrency(po.subtotal, po.currency)}`, 140, finalY);
    doc.text(`Tax: ${formatCurrency(po.taxAmount, po.currency)}`, 140, finalY + 6);
    doc.setFontSize(12);
    doc.text(`Total: ${formatCurrency(po.totalAmount, po.currency)}`, 140, finalY + 14);
    openPreview(doc, `${po.poNumber}.pdf`, `Purchase Order Preview — ${po.poNumber}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white">
            Purchase Orders (PO)
          </h1>
          <p className="text-sm text-[#64748B]">
            Convert approved purchase requisitions into POs, generate PDFs, and track vendor fulfillment.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)} disabled={approvedPrs.length === 0}>
          <Plus className="h-4 w-4" /> Convert PR to PO ({approvedPrs.length})
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Purchase Orders ({orders.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>PO Number</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>PO Date</TableHead>
                <TableHead>Expected Delivery</TableHead>
                <TableHead>Total Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Document</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((po) => (
                <TableRow key={po.id}>
                  <TableCell className="font-semibold">{po.poNumber}</TableCell>
                  <TableCell>{po.vendor.companyName}</TableCell>
                  <TableCell className="text-xs">{formatDate(po.poDate)}</TableCell>
                  <TableCell className="text-xs">{formatDate(po.expectedDeliveryDate)}</TableCell>
                  <TableCell className="font-semibold">{formatCurrency(po.totalAmount, po.currency)}</TableCell>
                  <TableCell>
                    <Badge variant={getStatusVariant(po.status)}>{po.status.replace(/_/g, " ")}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => downloadPoPdf(po)}>
                      <FileText className="h-3.5 w-3.5" /> PDF
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Generate Purchase Order from PR</h3>
              <button onClick={() => setOpen(false)} className="text-[#64748B]"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleConvertPr} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Approved PR</label>
                <Select value={selectedPrId} onChange={(e) => setSelectedPrId(e.target.value)}>
                  {approvedPrs.map((pr) => (
                    <option key={pr.id} value={pr.id}>{pr.prNumber} ({pr.items.length} items)</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Vendor</label>
                <Select value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>{v.companyName}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Expected Delivery Date</label>
                <Input
                  type="date"
                  value={expectedDeliveryDate}
                  onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit">Generate & Send PO</Button>
              </div>
            </form>
          </div>
        </div>
      )}
      <PdfPreviewModal preview={preview} onClose={closePreview} />
    </div>
  );
}
