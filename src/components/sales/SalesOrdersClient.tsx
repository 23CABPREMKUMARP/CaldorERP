"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, CheckCircle2, Truck, Receipt, XCircle, FileText, X } from "lucide-react";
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

interface SalesOrder {
  id: string;
  orderNumber: string;
  orderDate: string;
  expectedDeliveryDate: string;
  subtotal: number;
  gstAmount: number;
  totalAmount: number;
  status: string;
  customer: { id: string; companyName: string; stateCode: string };
  items: { partNumber: string; description: string; orderedQty: number; reservedQty: number; dispatchedQty: number; unit: string; unitPrice: number; totalAmount: number }[];
}

export function SalesOrdersClient() {
  const { preview, openPreview, closePreview } = usePdfPreview();
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [customers, setCustomers] = useState<{ id: string; companyName: string }[]>([]);
  const [items, setItems] = useState<{ id: string; partNumber: string; name: string; unit: string }[]>([]);
  const [open, setOpen] = useState(false);

  const [customerId, setCustomerId] = useState("");
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]);
  const [selectedItemId, setSelectedItemId] = useState("");
  const [qty, setQty] = useState(10);
  const [unitPrice, setUnitPrice] = useState(2500);

  const load = useCallback(async () => {
    const res = await fetch("/api/sales/orders");
    if (res.ok) {
      const d = await res.json();
      setOrders(d.orders ?? []);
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

    const res = await fetch("/api/sales/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId,
        expectedDeliveryDate,
        items: [
          {
            itemId: item.id,
            partNumber: item.partNumber,
            description: item.name,
            orderedQty: qty,
            unit: item.unit,
            unitPrice,
            gstRate: 18,
          },
        ],
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to create Sales Order");
      return;
    }
    toast.success(`Sales Order ${d.order.orderNumber} created`);
    setOpen(false);
    load();
  };

  const handleAction = async (salesOrderId: string, action: "APPROVE" | "CANCEL" | "DISPATCH") => {
    const res = await fetch("/api/sales/orders", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ salesOrderId, action }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Action failed");
      return;
    }
    if (action === "APPROVE") {
      toast.success(
        d.shortages?.length > 0
          ? `Approved with shortages on ${d.shortages.map((s: { partNumber: string }) => s.partNumber).join(", ")}`
          : "Sales Order approved & inventory reserved"
      );
    } else if (action === "DISPATCH") {
      toast.success(`Dispatched! Delivery Challan ${d.delivery.challanNumber} created & stock deducted`);
    } else {
      toast.success("Sales Order cancelled & reservations released");
    }
    load();
  };

  const generateInvoice = async (salesOrderId: string) => {
    const res = await fetch("/api/sales/invoices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ salesOrderId }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to generate GST invoice");
      return;
    }
    toast.success(`GST Invoice ${d.invoice.invoiceNumber} generated`);
    load();
  };

  const downloadPdf = (o: SalesOrder) => {
    const doc = new jsPDF();
    doc.setFontSize(15);
    doc.text(`SALES ORDER — ${o.orderNumber}`, 14, 18);
    doc.setFontSize(10);
    doc.text(`Customer: ${o.customer.companyName} | Expected Delivery: ${formatDate(o.expectedDeliveryDate)}`, 14, 28);
    autoTable(doc, {
      startY: 36,
      head: [["Part No", "Description", "Ordered", "Reserved", "Dispatched", "Total (INR)"]],
      body: o.items.map((i) => [
        i.partNumber,
        i.description,
        `${i.orderedQty} ${i.unit}`,
        i.reservedQty,
        i.dispatchedQty,
        i.totalAmount.toFixed(2),
      ]),
    });
    openPreview(doc, `${o.orderNumber}.pdf`, `Sales Order Preview — ${o.orderNumber}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white">
            Sales Orders & Inventory Fulfilment (INR)
          </h1>
          <p className="text-sm text-[#64748B]">
            Approve orders to reserve stock, dispatch with Delivery Challans (deducting inventory), and generate GST Invoices.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> New Sales Order
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Sales Orders ({orders.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order #</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Delivery Date</TableHead>
                <TableHead>Total (INR)</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="font-semibold">{o.orderNumber}</TableCell>
                  <TableCell>{o.customer.companyName}</TableCell>
                  <TableCell className="text-xs">{formatDate(o.expectedDeliveryDate)}</TableCell>
                  <TableCell className="font-semibold">{formatCurrency(o.totalAmount, "INR")}</TableCell>
                  <TableCell>
                    <Badge variant={getStatusVariant(o.status)}>{o.status.replace(/_/g, " ")}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      {["DRAFT", "PENDING_APPROVAL"].includes(o.status) && (
                        <>
                          <Button size="sm" onClick={() => handleAction(o.id, "APPROVE")}>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve & Reserve
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => handleAction(o.id, "CANCEL")}>
                            <XCircle className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                      {["APPROVED", "CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH"].includes(o.status) && (
                        <Button size="sm" onClick={() => handleAction(o.id, "DISPATCH")}>
                          <Truck className="h-3.5 w-3.5" /> Dispatch
                        </Button>
                      )}
                      {["DISPATCHED", "DELIVERED", "COMPLETED"].includes(o.status) && (
                        <Button size="sm" variant="secondary" onClick={() => generateInvoice(o.id)}>
                          <Receipt className="h-3.5 w-3.5" /> Generate GST Invoice
                        </Button>
                      )}
                      <Button size="sm" variant="outline" onClick={() => downloadPdf(o)}>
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
              <h3 className="text-base font-semibold">Create Sales Order</h3>
              <button onClick={() => setOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.companyName}</option>
                ))}
              </Select>
              <Select value={selectedItemId} onChange={(e) => setSelectedItemId(e.target.value)}>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>{i.partNumber} — {i.name}</option>
                ))}
              </Select>
              <div className="grid grid-cols-2 gap-3">
                <Input type="number" min={1} placeholder="Qty" value={qty} onChange={(e) => setQty(Number(e.target.value))} required />
                <Input type="number" min={1} placeholder="Unit Price (₹)" value={unitPrice} onChange={(e) => setUnitPrice(Number(e.target.value))} required />
              </div>
              <Input type="date" value={expectedDeliveryDate} onChange={(e) => setExpectedDeliveryDate(e.target.value)} required />
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit">Create Sales Order</Button>
              </div>
            </form>
          </div>
        </div>
      )}
      <PdfPreviewModal preview={preview} onClose={closePreview} />
    </div>
  );
}
