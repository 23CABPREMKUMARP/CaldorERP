"use client";

import React, { useEffect, useState, useCallback } from "react";
import { CreditCard, FileText, X } from "lucide-react";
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

interface SalesInvoice {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
  paidAmount: number;
  paymentStatus: string;
  isInterstate: boolean;
  customer: { companyName: string; gstin: string | null; billingAddress: string };
  salesOrder: { orderNumber: string } | null;
  items: { partNumber: string; description: string; hsnCode: string; quantity: number; unitPrice: number; taxableValue: number; gstRate: number; totalAmount: number }[];
  payments: { id: string; receiptNumber: string; amount: number; paymentMethod: string; paymentDate: string }[];
}

export function SalesInvoicesClient() {
  const { preview, openPreview, closePreview } = usePdfPreview();
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [payInv, setPayInv] = useState<SalesInvoice | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("NEFT");
  const [payRef, setPayRef] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/sales/invoices");
    if (res.ok) {
      const d = await res.json();
      setInvoices(d.invoices ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const recordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInv) return;
    const res = await fetch("/api/sales/invoices", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "RECORD_PAYMENT",
        salesInvoiceId: payInv.id,
        amount: Number(payAmount),
        paymentMethod: payMethod,
        transactionRef: payRef,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Payment failed");
      return;
    }
    toast.success(`Payment Receipt ${d.payment.receiptNumber} recorded`);
    setPayInv(null);
    setPayRef("");
    load();
  };

  const downloadGstPdf = (inv: SalesInvoice) => {
    const doc = new jsPDF();
    doc.setFontSize(15);
    doc.text(`TAX INVOICE (DRAFT) — ${inv.invoiceNumber}`, 14, 18);
    doc.setFontSize(9);
    doc.text(`Customer: ${inv.customer.companyName} | GSTIN: ${inv.customer.gstin || "Unregistered"}`, 14, 26);
    doc.text(`Date: ${formatDate(inv.invoiceDate)} | Due: ${formatDate(inv.dueDate)} | Currency: INR`, 14, 32);

    autoTable(doc, {
      startY: 38,
      head: [["Part No", "HSN", "Qty", "Rate (INR)", "Taxable", "GST %", "Total (INR)"]],
      body: inv.items.map((i) => [
        i.partNumber,
        i.hsnCode,
        i.quantity,
        i.unitPrice.toFixed(2),
        i.taxableValue.toFixed(2),
        `${i.gstRate}%`,
        i.totalAmount.toFixed(2),
      ]),
    });

    const y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    doc.text(`Taxable Value: INR ${inv.taxableValue.toFixed(2)}`, 130, y);
    if (inv.isInterstate) {
      doc.text(`IGST: INR ${inv.igstAmount.toFixed(2)}`, 130, y + 6);
    } else {
      doc.text(`CGST: INR ${inv.cgstAmount.toFixed(2)} | SGST: INR ${inv.sgstAmount.toFixed(2)}`, 130, y + 6);
    }
    doc.setFontSize(11);
    doc.text(`Grand Total: INR ${inv.totalAmount.toFixed(2)}`, 130, y + 14);
    openPreview(doc, `${inv.invoiceNumber}.pdf`, `Tax Invoice Preview — ${inv.invoiceNumber}`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[#111827] dark:text-white">
          Sales Invoices & Payment Collections (INR / GST)
        </h1>
        <p className="text-sm text-[#64748B]">
          Track CGST/SGST/IGST invoices, record multi-tranche customer payments, and download GST invoice PDFs.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Sales Invoices ({invoices.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice #</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Tax Breakdown (GST)</TableHead>
                <TableHead>Total (INR)</TableHead>
                <TableHead>Paid / Balance</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((inv) => {
                const balance = Math.max(0, inv.totalAmount - inv.paidAmount);
                return (
                  <TableRow key={inv.id}>
                    <TableCell>
                      <div className="font-semibold">{inv.invoiceNumber}</div>
                      <div className="text-xs text-[#64748B]">{inv.salesOrder?.orderNumber || "Direct"}</div>
                    </TableCell>
                    <TableCell>
                      <div>{inv.customer.companyName}</div>
                      <div className="text-xs text-[#64748B]">{inv.customer.gstin || "—"}</div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {inv.isInterstate
                        ? `IGST: ${formatCurrency(inv.igstAmount, "INR")}`
                        : `CGST ${formatCurrency(inv.cgstAmount, "INR")} + SGST ${formatCurrency(inv.sgstAmount, "INR")}`}
                    </TableCell>
                    <TableCell className="font-semibold">{formatCurrency(inv.totalAmount, "INR")}</TableCell>
                    <TableCell className="text-xs">
                      <div className="text-[#16A34A]">Paid: {formatCurrency(inv.paidAmount, "INR")}</div>
                      <div className="text-[#F59E0B]">Bal: {formatCurrency(balance, "INR")}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={getStatusVariant(inv.paymentStatus)}>{inv.paymentStatus.replace(/_/g, " ")}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex gap-1.5">
                        {inv.paymentStatus !== "PAID" && (
                          <Button
                            size="sm"
                            onClick={() => {
                              setPayInv(inv);
                              setPayAmount(String(balance));
                            }}
                          >
                            <CreditCard className="h-3.5 w-3.5" /> Record Payment
                          </Button>
                        )}
                        <Button size="sm" variant="outline" onClick={() => downloadGstPdf(inv)}>
                          <FileText className="h-3.5 w-3.5" /> PDF
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {payInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Record Payment — {payInv.invoiceNumber}</h3>
              <button onClick={() => setPayInv(null)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={recordPayment} className="space-y-3">
              <Input type="number" step="0.01" placeholder="Amount (INR)" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required />
              <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                <option value="NEFT">NEFT</option>
                <option value="RTGS">RTGS</option>
                <option value="IMPS">IMPS</option>
                <option value="UPI">UPI</option>
                <option value="CHEQUE">Cheque</option>
                <option value="CARD">Card</option>
              </Select>
              <Input placeholder="UTR / Transaction Reference" value={payRef} onChange={(e) => setPayRef(e.target.value)} required />
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setPayInv(null)}>Cancel</Button>
                <Button type="submit">Save Payment Receipt</Button>
              </div>
            </form>
          </div>
        </div>
      )}
      <PdfPreviewModal preview={preview} onClose={closePreview} />
    </div>
  );
}
