"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, CheckCircle2, XCircle, PackageCheck, FileText, ShoppingBag, X } from "lucide-react";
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

interface MrItem {
  id: string;
  itemId: string | null;
  partNumber: string;
  componentName: string;
  requestedQty: number;
  issuedQty: number;
  pendingQty: number;
  unit: string;
  item?: { inventories: { availableQty: number }[] } | null;
}

interface MaterialRequest {
  id: string;
  requestNumber: string;
  projectName: string;
  purpose: string;
  priority: string;
  status: string;
  requestedDate: string;
  requiredDate: string;
  requestedBy: { fullName: string };
  department: { name: string };
  items: MrItem[];
  issues: { id: string; issueNumber: string; issueDate: string; issuedBy: { fullName: string } }[];
}

interface StoreItem {
  id: string;
  partNumber: string;
  mpn: string;
  name: string;
  unit: string;
}

export function MaterialRequestsClient({ userRole = "SUPER_ADMIN" }: { userRole?: string }) {
  const isAdmin = userRole === "SUPER_ADMIN" || userRole === "ADMIN";
  const { preview, openPreview, closePreview } = usePdfPreview();
  const [requests, setRequests] = useState<MaterialRequest[]>([]);
  const [storeItems, setStoreItems] = useState<StoreItem[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [createOpen, setCreateOpen] = useState(false);

  const [form, setForm] = useState({
    projectName: "",
    purpose: "",
    priority: "MEDIUM",
    requiredDate: new Date(Date.now() + 3 * 86400000).toISOString().split("T")[0],
  });
  const [rows, setRows] = useState<{ itemId: string; partNumber: string; componentName: string; requestedQty: number; unit: string }[]>([]);

  const load = useCallback(async () => {
    const res = await fetch("/api/material-requests");
    if (res.ok) {
      const d = await res.json();
      setRequests(d.requests ?? []);
      setStoreItems(d.items ?? []);
      setWarehouses(d.warehouses ?? []);
      if (d.items?.[0] && rows.length === 0) {
        const first = d.items[0];
        setRows([{ itemId: first.id, partNumber: first.partNumber, componentName: first.name, requestedQty: 5, unit: first.unit }]);
      }
    }
  }, [rows.length]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rows.length === 0) {
      toast.error("Please add at least one component");
      return;
    }
    const res = await fetch("/api/material-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        items: rows.map((r) => ({ ...r, requestedQty: Number(r.requestedQty) || 1 })),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      const fieldMsg = d.details?.fieldErrors
        ? Object.values(d.details.fieldErrors).flat().join(", ")
        : "";
      toast.error(fieldMsg || d.error || "Failed to submit request");
      return;
    }
    toast.success(`Material request ${d.request.requestNumber} submitted`);
    setCreateOpen(false);
    load();
  };

  const handleAction = async (id: string, action: "APPROVE" | "REJECT" | "ISSUE" | "SUGGEST_PR") => {
    const res = await fetch(`/api/material-requests/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        warehouseId: warehouses[0]?.id,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || `Action ${action} failed`);
      return;
    }
    if (action === "SUGGEST_PR") {
      toast.success(`Purchase Requisition ${d.purchaseRequisition.prNumber} created for shortages`);
    } else if (action === "ISSUE") {
      toast.success(`Material Issue Note ${d.issue.issueNumber} recorded & stock updated`);
    } else {
      toast.success(`Request ${action.toLowerCase()}d`);
    }
    load();
  };

  const downloadIssuePdf = (mr: MaterialRequest) => {
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text(`Material Issue Document — ${mr.requestNumber}`, 14, 18);
    doc.setFontSize(10);
    doc.text(`Project: ${mr.projectName} | Requested By: ${mr.requestedBy.fullName}`, 14, 26);
    autoTable(doc, {
      startY: 34,
      head: [["Part Number", "Component", "Requested", "Issued", "Pending", "Unit"]],
      body: mr.items.map((i) => [i.partNumber, i.componentName, i.requestedQty, i.issuedQty, i.pendingQty, i.unit]),
    });
    openPreview(doc, `${mr.requestNumber}-issue.pdf`, `Material Issue Preview — ${mr.requestNumber}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white">
            R&D Material Requests & Store Issue
          </h1>
          <p className="text-sm text-[#64748B]">
            Submit R&D material requests and track approval & store issue status (Admin & Super Admin approval required).
          </p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> New Material Request
        </Button>
      </div>

      <div className="space-y-4">
        {requests.map((mr) => (
          <Card key={mr.id}>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <CardTitle>{mr.requestNumber}</CardTitle>
                  <Badge variant={getStatusVariant(mr.status)}>{mr.status.replace(/_/g, " ")}</Badge>
                  <Badge variant={getStatusVariant(mr.priority)}>{mr.priority}</Badge>
                </div>
                <p className="mt-1 text-xs text-[#64748B]">
                  Project: <strong>{mr.projectName}</strong> · By {mr.requestedBy.fullName} ({mr.department.name}) · Required: {formatDate(mr.requiredDate)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isAdmin && mr.status === "PENDING_APPROVAL" && (
                  <>
                    <Button size="sm" onClick={() => handleAction(mr.id, "APPROVE")}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => handleAction(mr.id, "REJECT")}>
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </Button>
                  </>
                )}
                {isAdmin && ["APPROVED", "PARTIALLY_AVAILABLE", "READY_FOR_ISSUE"].includes(mr.status) && (
                  <>
                    <Button size="sm" onClick={() => handleAction(mr.id, "ISSUE")}>
                      <PackageCheck className="h-3.5 w-3.5" /> Issue Available Stock
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => handleAction(mr.id, "SUGGEST_PR")}>
                      <ShoppingBag className="h-3.5 w-3.5" /> Create PR for Shortage
                    </Button>
                  </>
                )}
                <Button size="sm" variant="outline" onClick={() => downloadIssuePdf(mr)}>
                  <FileText className="h-3.5 w-3.5" /> Issue PDF
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Part Number</TableHead>
                    <TableHead>Component</TableHead>
                    <TableHead>Requested</TableHead>
                    <TableHead>Issued</TableHead>
                    <TableHead>Pending</TableHead>
                    <TableHead>Store Available</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {mr.items.map((it) => {
                    const storeQty = it.item?.inventories.reduce((s, inv) => s + inv.availableQty, 0) ?? 0;
                    return (
                      <TableRow key={it.id}>
                        <TableCell className="font-mono text-xs">{it.partNumber}</TableCell>
                        <TableCell>{it.componentName}</TableCell>
                        <TableCell>{it.requestedQty} {it.unit}</TableCell>
                        <TableCell className="text-[#16A34A] font-medium">{it.issuedQty}</TableCell>
                        <TableCell className="text-[#F59E0B] font-medium">{it.pendingQty}</TableCell>
                        <TableCell>
                          <Badge variant={storeQty >= it.pendingQty ? "success" : "error"}>
                            {storeQty} {it.unit}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        ))}
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">New R&D Material Request</h3>
              <button onClick={() => setCreateOpen(false)} className="text-[#64748B]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Project Name</label>
                  <Input
                    placeholder="Infusion Pump EVT-2"
                    value={form.projectName}
                    onChange={(e) => setForm({ ...form, projectName: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Priority</label>
                  <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="CRITICAL">Critical</option>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Purpose / Justification</label>
                  <Input
                    placeholder="Prototype assembly & bench testing"
                    value={form.purpose}
                    onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Required Date</label>
                  <Input
                    type="date"
                    value={form.requiredDate}
                    onChange={(e) => setForm({ ...form, requiredDate: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Requested Components</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const first = storeItems[0];
                      if (first) {
                        setRows([...rows, { itemId: first.id, partNumber: first.partNumber, componentName: first.name, requestedQty: 1, unit: first.unit }]);
                      }
                    }}
                  >
                    + Add Component
                  </Button>
                </div>
                {rows.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <Select
                      className="col-span-8"
                      value={row.itemId}
                      onChange={(e) => {
                        const chosen = storeItems.find((i) => i.id === e.target.value);
                        if (chosen) {
                          const copy = [...rows];
                          copy[idx] = {
                            ...copy[idx],
                            itemId: chosen.id,
                            partNumber: chosen.partNumber,
                            componentName: chosen.name,
                            unit: chosen.unit,
                          };
                          setRows(copy);
                        }
                      }}
                    >
                      {storeItems.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.mpn} — {it.name}
                        </option>
                      ))}
                    </Select>
                    <Input
                      className="col-span-4"
                      type="number"
                      min={1}
                      value={row.requestedQty}
                      onChange={(e) => {
                        const copy = [...rows];
                        copy[idx].requestedQty = Number(e.target.value);
                        setRows(copy);
                      }}
                      required
                    />
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit">Submit Request</Button>
              </div>
            </form>
          </div>
        </div>
      )}
      <PdfPreviewModal preview={preview} onClose={closePreview} />
    </div>
  );
}
