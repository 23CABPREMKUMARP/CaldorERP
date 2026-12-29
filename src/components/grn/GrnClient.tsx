"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Truck, PackageCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";

interface OpenPo {
  id: string;
  poNumber: string;
  status: string;
  vendor: { companyName: string };
  items: {
    id: string;
    itemId: string | null;
    partNumber: string;
    description: string;
    quantity: number;
    receivedQty: number;
  }[];
}

interface Grn {
  id: string;
  grnNumber: string;
  receivedDate: string;
  status: string;
  purchaseOrder: { poNumber: string; vendor: { companyName: string } };
  receivedBy: { fullName: string };
  items: {
    id: string;
    receivedQty: number;
    acceptedQty: number;
    rejectedQty: number;
    damagedQty: number;
    item: { itemCode: string; mpn: string };
  }[];
}

export function GrnClient() {
  const [grns, setGrns] = useState<Grn[]>([]);
  const [openPOs, setOpenPOs] = useState<OpenPo[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [selectedPo, setSelectedPo] = useState<OpenPo | null>(null);
  const [warehouseId, setWarehouseId] = useState("");
  const [notes, setNotes] = useState("");
  const [counts, setCounts] = useState<Record<string, { accepted: number; rejected: number; damaged: number }>>({});

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/inventory/grn");
    if (res.ok) {
      const d = await res.json();
      setGrns(d.grns ?? []);
      setOpenPOs(d.openPOs ?? []);
      setWarehouses(d.warehouses ?? []);
      if (d.warehouses?.[0]?.id && !warehouseId) setWarehouseId(d.warehouses[0].id);
    }
  }, [warehouseId]);

  useEffect(() => {
    load();
  }, [load]);

  const openGrnModal = (po: OpenPo) => {
    const init: Record<string, { accepted: number; rejected: number; damaged: number }> = {};
    for (const it of po.items) {
      const remaining = Math.max(0, it.quantity - it.receivedQty);
      init[it.id] = { accepted: remaining, rejected: 0, damaged: 0 };
    }
    setCounts(init);
    setSelectedPo(po);
  };

  const handleCreateGrn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPo) return;

    const items = selectedPo.items
      .filter((it) => it.itemId)
      .map((it) => {
        const c = counts[it.id] ?? { accepted: 0, rejected: 0, damaged: 0 };
        return {
          purchaseOrderItemId: it.id,
          itemId: it.itemId!,
          receivedQty: c.accepted + c.rejected + c.damaged,
          acceptedQty: c.accepted,
          rejectedQty: c.rejected,
          damagedQty: c.damaged,
          shortageQty: Math.max(0, it.quantity - it.receivedQty - (c.accepted + c.rejected + c.damaged)),
          batchNumber: `GRN-${new Date().getFullYear()}`,
        };
      });

    const res = await fetch("/api/v1/inventory/grn", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "idempotency-key": `grn-${selectedPo.id}-${Date.now()}`,
      },
      body: JSON.stringify({
        purchaseOrderId: selectedPo.id,
        warehouseId,
        inspectionNotes: notes,
        items,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to create GRN");
      return;
    }
    toast.success(`GRN ${d.grn.grnNumber} recorded — accepted quantities added to inventory`);
    setSelectedPo(null);
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[#111827] dark:text-white flex items-center gap-2">
          <Truck className="h-5 w-5 text-[#123E3C]" /> Deliveries & Goods Receipt Notes (GRN)
        </h1>
        <p className="text-sm text-[#64748B]">
          Verify incoming shipments, record accepted vs rejected/damaged quantities, and update store stock atomically.
        </p>
      </div>

      {/* Open POs awaiting receipt */}
      <Card>
        <CardHeader>
          <CardTitle>Purchase Orders Awaiting Delivery / Receipt ({openPOs.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>PO Number</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {openPOs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-6 text-[#64748B]">
                    No open purchase orders awaiting receipt.
                  </TableCell>
                </TableRow>
              ) : (
                openPOs.map((po) => (
                  <TableRow key={po.id}>
                    <TableCell className="font-semibold">{po.poNumber}</TableCell>
                    <TableCell>{po.vendor.companyName}</TableCell>
                    <TableCell className="text-xs">
                      {po.items.map((i) => `${i.partNumber} (${i.receivedQty}/${i.quantity})`).join(", ")}
                    </TableCell>
                    <TableCell>
                      <Badge variant={getStatusVariant(po.status)}>{po.status.replace(/_/g, " ")}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" onClick={() => openGrnModal(po)}>
                        <PackageCheck className="h-3.5 w-3.5" /> Record GRN
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Completed GRNs */}
      <Card>
        <CardHeader>
          <CardTitle>GRN History ({grns.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>GRN Number</TableHead>
                <TableHead>PO Reference</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>Received By</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Accepted / Rejected</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {grns.map((g) => (
                <TableRow key={g.id}>
                  <TableCell className="font-semibold">{g.grnNumber}</TableCell>
                  <TableCell>{g.purchaseOrder.poNumber}</TableCell>
                  <TableCell>{g.purchaseOrder.vendor.companyName}</TableCell>
                  <TableCell className="text-xs">{g.receivedBy.fullName}</TableCell>
                  <TableCell className="text-xs">{formatDate(g.receivedDate)}</TableCell>
                  <TableCell className="text-xs">
                    {g.items.map((i) => (
                      <div key={i.id}>
                        {i.item.mpn}: <span className="text-[#16A34A]">{i.acceptedQty} acc</span> /{" "}
                        <span className="text-[#DC2626]">{i.rejectedQty + i.damagedQty} rej</span>
                      </div>
                    ))}
                  </TableCell>
                  <TableCell>
                    <Badge variant={getStatusVariant(g.status)}>{g.status}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {selectedPo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-xl rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Create GRN for {selectedPo.poNumber}</h3>
              <button onClick={() => setSelectedPo(null)} className="text-[#64748B]"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleCreateGrn} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Receiving Warehouse</label>
                <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                {selectedPo.items.map((it) => (
                  <div key={it.id} className="grid grid-cols-12 items-center gap-2 rounded-lg border border-[#E2E8F0] p-2.5">
                    <div className="col-span-5">
                      <p className="text-xs font-semibold">{it.partNumber}</p>
                      <p className="text-[11px] text-[#64748B]">Ordered: {it.quantity} · Prev: {it.receivedQty}</p>
                    </div>
                    <div className="col-span-2">
                      <label className="text-[10px] text-[#16A34A]">Accepted</label>
                      <Input
                        type="number"
                        min={0}
                        value={counts[it.id]?.accepted ?? 0}
                        onChange={(e) =>
                          setCounts({
                            ...counts,
                            [it.id]: { ...counts[it.id], accepted: Number(e.target.value) },
                          })
                        }
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="text-[10px] text-[#DC2626]">Rejected</label>
                      <Input
                        type="number"
                        min={0}
                        value={counts[it.id]?.rejected ?? 0}
                        onChange={(e) =>
                          setCounts({
                            ...counts,
                            [it.id]: { ...counts[it.id], rejected: Number(e.target.value) },
                          })
                        }
                      />
                    </div>
                    <div className="col-span-3">
                      <label className="text-[10px] text-[#F59E0B]">Damaged</label>
                      <Input
                        type="number"
                        min={0}
                        value={counts[it.id]?.damaged ?? 0}
                        onChange={(e) =>
                          setCounts({
                            ...counts,
                            [it.id]: { ...counts[it.id], damaged: Number(e.target.value) },
                          })
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Inspection Notes</label>
                <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Visual & RoHS check passed" />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setSelectedPo(null)}>Cancel</Button>
                <Button type="submit">Confirm GRN & Update Stock</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
