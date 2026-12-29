"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, CheckCircle2, XCircle, ExternalLink, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency, formatDate } from "@/lib/utils";

interface PrItem {
  id: string;
  partNumber: string;
  mpn: string | null;
  description: string;
  requiredQty: number;
  unit: string;
  estimatedUnitPrice: number;
  element14Sku: string | null;
  element14ProductUrl: string | null;
}

interface PurchaseRequisition {
  id: string;
  prNumber: string;
  reason: string;
  priority: string;
  status: string;
  source: string;
  requiredDate: string;
  estimatedTotal: number;
  department: { name: string };
  requestedBy: { fullName: string };
  preferredVendor: { companyName: string } | null;
  items: PrItem[];
}

export function PurchaseRequisitionsClient() {
  const [prs, setPrs] = useState<PurchaseRequisition[]>([]);
  const [vendors, setVendors] = useState<{ id: string; companyName: string }[]>([]);
  const [items, setItems] = useState<{ id: string; partNumber: string; mpn: string; name: string; standardPrice: number; unit: string }[]>([]);
  const [open, setOpen] = useState(false);

  const [reason, setReason] = useState("");
  const [priority, setPriority] = useState("MEDIUM");
  const [vendorId, setVendorId] = useState("");
  const [requiredDate, setRequiredDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]);
  const [selectedItemId, setSelectedItemId] = useState("");
  const [qty, setQty] = useState(25);

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/purchase-requisitions");
    if (res.ok) {
      const d = await res.json();
      setPrs(d.requisitions ?? []);
      setVendors(d.vendors ?? []);
      setItems(d.items ?? []);
      if (d.vendors?.[0]?.id && !vendorId) setVendorId(d.vendors[0].id);
      if (d.items?.[0]?.id && !selectedItemId) setSelectedItemId(d.items[0].id);
    }
  }, [vendorId, selectedItemId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const item = items.find((i) => i.id === selectedItemId);
    if (!item) return;

    const res = await fetch("/api/v1/purchase-requisitions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reason,
        priority,
        preferredVendorId: vendorId || undefined,
        requiredDate,
        items: [
          {
            itemId: item.id,
            partNumber: item.partNumber,
            mpn: item.mpn,
            description: item.name,
            requiredQty: qty,
            unit: item.unit,
            estimatedUnitPrice: item.standardPrice,
          },
        ],
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to create PR");
      return;
    }
    toast.success(`PR ${d.requisition.prNumber} created`);
    setOpen(false);
    setReason("");
    load();
  };

  const handleStatus = async (id: string, action: "APPROVE" | "REJECT") => {
    const res = await fetch(`/api/v1/purchase-requisitions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) {
      const d = await res.json();
      toast.error(d.error || "Action failed");
      return;
    }
    toast.success(`PR ${action.toLowerCase()}d`);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white">
            Purchase Requisitions (PR)
          </h1>
          <p className="text-sm text-[#64748B]">
            Manual, low-stock, and R&D shortage requisitions ready for procurement approval.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Create PR
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Requisition Queue ({prs.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>PR Number</TableHead>
                <TableHead>Source / Reason</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Est. Total</TableHead>
                <TableHead>Required Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {prs.map((pr) => (
                <TableRow key={pr.id}>
                  <TableCell className="font-semibold">
                    {pr.prNumber}
                    <div className="text-xs font-normal text-[#64748B]">{pr.requestedBy.fullName}</div>
                  </TableCell>
                  <TableCell className="max-w-xs">
                    <Badge variant="outline" className="mb-1">{pr.source}</Badge>
                    <p className="truncate text-xs text-[#64748B]">{pr.reason}</p>
                  </TableCell>
                  <TableCell>
                    {pr.items.map((it) => (
                      <div key={it.id} className="text-xs">
                        <span className="font-mono">{it.mpn || it.partNumber}</span> × {it.requiredQty}
                        {it.element14ProductUrl && (
                          <a
                            href={it.element14ProductUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="ml-1.5 inline-flex items-center text-[#123E3C] hover:underline"
                          >
                            e14 <ExternalLink className="ml-0.5 h-3 w-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </TableCell>
                  <TableCell className="font-medium">{formatCurrency(pr.estimatedTotal)}</TableCell>
                  <TableCell className="text-xs">{formatDate(pr.requiredDate)}</TableCell>
                  <TableCell>
                    <Badge variant={getStatusVariant(pr.status)}>{pr.status.replace(/_/g, " ")}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {pr.status === "PENDING_APPROVAL" && (
                      <div className="inline-flex gap-1.5">
                        <Button size="sm" onClick={() => handleStatus(pr.id, "APPROVE")}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => handleStatus(pr.id, "REJECT")}>
                          <XCircle className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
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
              <h3 className="text-base font-semibold">New Purchase Requisition</h3>
              <button onClick={() => setOpen(false)} className="text-[#64748B]"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Component</label>
                <Select value={selectedItemId} onChange={(e) => setSelectedItemId(e.target.value)}>
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>{i.mpn} — {i.name}</option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Quantity</label>
                  <Input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Priority</label>
                  <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="CRITICAL">Critical</option>
                  </Select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Preferred Vendor</label>
                <Select value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>{v.companyName}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Required Date</label>
                <Input type="date" value={requiredDate} onChange={(e) => setRequiredDate(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Reason</label>
                <Input placeholder="Safety stock replenishment" value={reason} onChange={(e) => setReason(e.target.value)} required />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit">Submit PR</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
