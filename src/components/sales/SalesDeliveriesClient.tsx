"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Truck, CheckCircle2, FileText, Plus, X } from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PdfPreviewModal, usePdfPreview } from "@/components/ui/pdf-preview-modal";
import { formatDate } from "@/lib/utils";

interface DeliveryRow {
  id: string;
  challanNumber: string;
  dispatchDate: string;
  transporter: string | null;
  trackingNumber: string | null;
  customerSignedBy: string | null;
  deliveredAt: string | null;
  customer: { companyName: string; shippingAddress: string };
  salesOrder: { orderNumber: string; status: string };
  items: { partNumber: string; dispatchedQty: number; batchNumber: string | null }[];
}

interface DispatchableOrder {
  id: string;
  orderNumber: string;
  customer: { companyName: string };
  items: { id: string; partNumber: string; description: string; orderedQty: number; dispatchedQty: number }[];
}

export function SalesDeliveriesClient() {
  const { preview, openPreview, closePreview } = usePdfPreview();
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);
  const [orders, setOrders] = useState<DispatchableOrder[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [transporter, setTransporter] = useState("BlueDart Surface");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});

  const [podTarget, setPodTarget] = useState<DeliveryRow | null>(null);
  const [signedBy, setSignedBy] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/sales/deliveries");
    if (res.ok) {
      const d = await res.json();
      setDeliveries(d.deliveries ?? []);
      setOrders(d.dispatchableOrders ?? []);
      if (d.dispatchableOrders?.[0] && !selectedOrderId) {
        const first = d.dispatchableOrders[0];
        setSelectedOrderId(first.id);
        const init: Record<string, number> = {};
        for (const it of first.items) {
          init[it.id] = Math.max(0, it.orderedQty - it.dispatchedQty);
        }
        setQtyMap(init);
      }
    }
  }, [selectedOrderId]);

  useEffect(() => {
    load();
  }, [load]);

  const activeOrder = orders.find((o) => o.id === selectedOrderId);

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder) return;
    const items = activeOrder.items
      .filter((it) => (qtyMap[it.id] ?? 0) > 0)
      .map((it) => ({
        salesOrderItemId: it.id,
        dispatchedQty: qtyMap[it.id],
      }));

    const res = await fetch("/api/sales/deliveries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        salesOrderId: activeOrder.id,
        transporter,
        trackingNumber,
        items,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Dispatch failed");
      return;
    }
    toast.success(`Delivery Challan ${d.delivery.challanNumber} created`);
    setCreateOpen(false);
    setTrackingNumber("");
    load();
  };

  const confirmPod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!podTarget) return;
    const res = await fetch("/api/sales/deliveries", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deliveryId: podTarget.id, customerSignedBy: signedBy }),
    });
    if (!res.ok) {
      toast.error("Failed to confirm delivery");
      return;
    }
    toast.success(`Delivery ${podTarget.challanNumber} confirmed`);
    setPodTarget(null);
    setSignedBy("");
    load();
  };

  const previewChallanPdf = (d: DeliveryRow) => {
    const doc = new jsPDF();
    doc.setFontSize(15);
    doc.text(`DELIVERY CHALLAN — ${d.challanNumber}`, 14, 18);
    doc.setFontSize(10);
    doc.text(`Customer: ${d.customer.companyName}`, 14, 28);
    doc.text(`Sales Order: ${d.salesOrder.orderNumber} | Dispatch: ${formatDate(d.dispatchDate)}`, 14, 34);
    doc.text(`Transporter: ${d.transporter || "—"} | Tracking: ${d.trackingNumber || "—"}`, 14, 40);
    autoTable(doc, {
      startY: 48,
      head: [["Part Number", "Dispatched Qty", "Batch"]],
      body: d.items.map((i) => [i.partNumber, i.dispatchedQty, i.batchNumber || "DEFAULT"]),
    });
    openPreview(doc, `${d.challanNumber}.pdf`, `Delivery Challan — ${d.challanNumber}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white flex items-center gap-2">
            <Truck className="h-5 w-5 text-[#123E3C]" /> Sales Delivery & Dispatch Management
          </h1>
          <p className="text-sm text-[#64748B]">
            Create delivery challans, support partial dispatches, track shipments, and record customer delivery confirmation.
          </p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)} disabled={orders.length === 0}>
          <Plus className="h-4 w-4" /> Create Delivery Challan ({orders.length})
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Delivery Challans & Dispatch History ({deliveries.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Challan #</TableHead>
                <TableHead>Sales Order</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Transporter / AWB</TableHead>
                <TableHead>Dispatch Date</TableHead>
                <TableHead>Delivery Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {deliveries.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-[#64748B]">
                    No delivery challans created yet.
                  </TableCell>
                </TableRow>
              ) : (
                deliveries.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-semibold">{d.challanNumber}</TableCell>
                    <TableCell>{d.salesOrder.orderNumber}</TableCell>
                    <TableCell>{d.customer.companyName}</TableCell>
                    <TableCell className="text-xs">
                      <div>{d.transporter || "—"}</div>
                      <div className="font-mono text-[#64748B]">{d.trackingNumber || "—"}</div>
                    </TableCell>
                    <TableCell className="text-xs">{formatDate(d.dispatchDate)}</TableCell>
                    <TableCell>
                      {d.deliveredAt ? (
                        <Badge variant="success">Delivered ({d.customerSignedBy})</Badge>
                      ) : (
                        <Badge variant={getStatusVariant(d.salesOrder.status)}>In Transit</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex gap-1.5">
                        {!d.deliveredAt && (
                          <Button size="sm" onClick={() => setPodTarget(d)}>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Confirm POD
                          </Button>
                        )}
                        <Button size="sm" variant="outline" onClick={() => previewChallanPdf(d)}>
                          <FileText className="h-3.5 w-3.5" /> PDF
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {createOpen && activeOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Create Delivery Challan</h3>
              <button onClick={() => setCreateOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleDispatch} className="space-y-3">
              <Select value={selectedOrderId} onChange={(e) => setSelectedOrderId(e.target.value)}>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>{o.orderNumber} — {o.customer.companyName}</option>
                ))}
              </Select>
              <div className="grid grid-cols-2 gap-3">
                <Input placeholder="Transporter" value={transporter} onChange={(e) => setTransporter(e.target.value)} required />
                <Input placeholder="Tracking Number (AWB)" value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} required />
              </div>
              <div className="space-y-2">
                {activeOrder.items.map((it) => (
                  <div key={it.id} className="flex items-center justify-between rounded-md border p-2 text-xs">
                    <span>{it.partNumber} (Remaining: {it.orderedQty - it.dispatchedQty})</span>
                    <Input
                      type="number"
                      min={0}
                      max={it.orderedQty - it.dispatchedQty}
                      className="h-8 w-24"
                      value={qtyMap[it.id] ?? 0}
                      onChange={(e) => setQtyMap({ ...qtyMap, [it.id]: Number(e.target.value) })}
                    />
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
                <Button type="submit">Dispatch & Deduct Stock</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {podTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Confirm Delivery — {podTarget.challanNumber}</h3>
              <button onClick={() => setPodTarget(null)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={confirmPod} className="space-y-3">
              <Input placeholder="Customer Receiver Name" value={signedBy} onChange={(e) => setSignedBy(e.target.value)} required />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setPodTarget(null)}>Cancel</Button>
                <Button type="submit">Mark Delivered</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PdfPreviewModal preview={preview} onClose={closePreview} />
    </div>
  );
}
