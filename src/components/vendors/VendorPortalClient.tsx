"use client";

import React, { useEffect, useState, useCallback } from "react";
import { CheckCircle2, Truck, Receipt, XCircle, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency, formatDate } from "@/lib/utils";

interface VendorPo {
  id: string;
  poNumber: string;
  poDate: string;
  expectedDeliveryDate: string;
  status: string;
  currency: string;
  totalAmount: number;
  items: {
    id: string;
    itemId: string | null;
    partNumber: string;
    description: string;
    quantity: number;
    unit: string;
  }[];
}

export function VendorPortalClient() {
  const [orders, setOrders] = useState<VendorPo[]>([]);
  const [dispatchPo, setDispatchPo] = useState<VendorPo | null>(null);
  const [transporter, setTransporter] = useState("BlueDart Express");
  const [trackingNumber, setTrackingNumber] = useState("");

  const [invoicePo, setInvoicePo] = useState<VendorPo | null>(null);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceTotal, setInvoiceTotal] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/purchase-orders");
    if (res.ok) {
      const d = await res.json();
      setOrders(d.orders ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const acknowledge = async (id: string, decision: "ACCEPT" | "REJECT") => {
    const res = await fetch(`/api/v1/vendors/orders/${id}/acknowledge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Acknowledgement failed");
      return;
    }
    toast.success(`PO ${decision === "ACCEPT" ? "acknowledged" : "rejected"}`);
    load();
  };

  const submitDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchPo) return;
    const res = await fetch(`/api/v1/vendors/orders/${dispatchPo.id}/delivery-update`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        transporter,
        trackingNumber,
        items: dispatchPo.items.map((i) => ({
          purchaseOrderItemId: i.id,
          itemId: i.itemId || undefined,
          partNumber: i.partNumber,
          dispatchedQty: i.quantity,
        })),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Dispatch update failed");
      return;
    }
    toast.success(`Delivery Note ${d.deliveryNote.dnNumber} submitted`);
    setDispatchPo(null);
    setTrackingNumber("");
    load();
  };

  const submitInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoicePo) return;
    const total = Number(invoiceTotal) || invoicePo.totalAmount;
    const res = await fetch("/api/v1/vendors/invoices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purchaseOrderId: invoicePo.id,
        invoiceNumber,
        invoiceDate: new Date().toISOString().split("T")[0],
        subtotal: Number((total / 1.18).toFixed(2)),
        taxAmount: Number((total - total / 1.18).toFixed(2)),
        totalAmount: total,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Invoice submission failed");
      return;
    }
    toast.success(`Invoice ${d.invoice.invoiceNumber} submitted to Accounts`);
    setInvoicePo(null);
    setInvoiceNumber("");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[#111827] dark:text-white">
          Vendor Self-Service Portal
        </h1>
        <p className="text-sm text-[#64748B]">
          View assigned purchase orders, acknowledge fulfillment, submit delivery notes, and upload invoices.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[#64748B]">Assigned POs</p>
            <p className="text-2xl font-bold">{orders.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[#64748B]">Pending Ack</p>
            <p className="text-2xl font-bold text-[#F59E0B]">
              {orders.filter((o) => o.status === "SENT_TO_VENDOR").length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[#64748B]">Dispatched</p>
            <p className="text-2xl font-bold text-[#123E3C]">
              {orders.filter((o) => o.status === "DISPATCHED").length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[#64748B]">Received / Completed</p>
            <p className="text-2xl font-bold text-[#16A34A]">
              {orders.filter((o) => ["RECEIVED", "COMPLETED"].includes(o.status)).length}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Your Purchase Orders</CardTitle>
          <CardDescription>Scoped strictly to your vendor organization</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>PO Number</TableHead>
                <TableHead>PO Date</TableHead>
                <TableHead>Expected Delivery</TableHead>
                <TableHead>Total</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Vendor Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((po) => (
                <TableRow key={po.id}>
                  <TableCell className="font-semibold">{po.poNumber}</TableCell>
                  <TableCell className="text-xs">{formatDate(po.poDate)}</TableCell>
                  <TableCell className="text-xs">{formatDate(po.expectedDeliveryDate)}</TableCell>
                  <TableCell className="font-semibold">{formatCurrency(po.totalAmount, po.currency)}</TableCell>
                  <TableCell>
                    <Badge variant={getStatusVariant(po.status)}>{po.status.replace(/_/g, " ")}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      {po.status === "SENT_TO_VENDOR" && (
                        <>
                          <Button size="sm" onClick={() => acknowledge(po.id, "ACCEPT")}>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Accept
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => acknowledge(po.id, "REJECT")}>
                            <XCircle className="h-3.5 w-3.5" /> Reject
                          </Button>
                        </>
                      )}
                      {["ACKNOWLEDGED", "PROCESSING"].includes(po.status) && (
                        <Button size="sm" variant="secondary" onClick={() => setDispatchPo(po)}>
                          <Truck className="h-3.5 w-3.5" /> Submit Delivery Note
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setInvoicePo(po);
                          setInvoiceTotal(String(po.totalAmount));
                        }}
                      >
                        <Receipt className="h-3.5 w-3.5" /> Upload Invoice
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {dispatchPo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Submit Delivery Note — {dispatchPo.poNumber}</h3>
              <button onClick={() => setDispatchPo(null)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={submitDelivery} className="space-y-3">
              <Input placeholder="Courier / Transporter" value={transporter} onChange={(e) => setTransporter(e.target.value)} required />
              <Input placeholder="Tracking Number (AWB)" value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} required />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setDispatchPo(null)}>Cancel</Button>
                <Button type="submit">Dispatch Shipment</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {invoicePo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Submit Invoice — {invoicePo.poNumber}</h3>
              <button onClick={() => setInvoicePo(null)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={submitInvoice} className="space-y-3">
              <Input placeholder="Vendor Invoice Number (e.g. INV-2026-884)" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} required />
              <Input type="number" step="0.01" placeholder="Total Amount" value={invoiceTotal} onChange={(e) => setInvoiceTotal(e.target.value)} required />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setInvoicePo(null)}>Cancel</Button>
                <Button type="submit">Submit Invoice</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
