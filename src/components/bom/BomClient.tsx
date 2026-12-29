"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, Download, Upload, CheckCircle2, Layers, Calculator, X } from "lucide-react";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PdfPreviewModal, usePdfPreview } from "@/components/ui/pdf-preview-modal";
import { formatCurrency } from "@/lib/utils";

interface BomItem {
  id: string;
  partNumber: string;
  mpn: string;
  manufacturerName: string | null;
  description: string;
  quantity: number;
  unit: string;
  unitCost: number;
  totalCost: number;
  preferredVendor: { companyName: string } | null;
}

interface Bom {
  id: string;
  bomNumber: string;
  productName: string;
  projectCode: string | null;
  activeRevision: string;
  status: string;
  totalEstCost: number;
  revisions: {
    id: string;
    revisionCode: string;
    items: BomItem[];
  }[];
}

export function BomClient() {
  const { preview, openPreview, closePreview } = usePdfPreview();
  const [boms, setBoms] = useState<Bom[]>([]);
  const [selectedBom, setSelectedBom] = useState<Bom | null>(null);
  const [buildQty, setBuildQty] = useState(5);
  const [availability, setAvailability] = useState<
    { partNumber: string; mpn: string; description: string; requiredQty: number; availableQty: number; shortageQty: number; sufficient: boolean }[] | null
  >(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newBom, setNewBom] = useState({
    bomNumber: `BOM-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
    productName: "",
    projectCode: "",
    revisionCode: "Rev A",
  });
  const [draftItems, setDraftItems] = useState([
    { partNumber: "MCU-STM32F407", mpn: "STM32F407VGT6", description: "ARM Cortex-M4 MCU", quantity: 1, unit: "Nos", unitCost: 9.45 },
  ]);

  const loadBoms = useCallback(async () => {
    const res = await fetch("/api/boms");
    if (res.ok) {
      const data = await res.json();
      setBoms(data.boms ?? []);
      if (data.boms?.[0] && !selectedBom) {
        setSelectedBom(data.boms[0]);
      }
    }
  }, [selectedBom]);

  useEffect(() => {
    loadBoms();
  }, [loadBoms]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer);
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
    const parsed = rows
      .map((r) => ({
        partNumber: String(r["Part Number"] || r["partNumber"] || r["MPN"] || "PART-001"),
        mpn: String(r["MPN"] || r["mpn"] || r["Part Number"] || "UNKNOWN"),
        description: String(r["Description"] || r["description"] || "Imported Component"),
        quantity: Number(r["Quantity"] || r["quantity"] || 1),
        unit: String(r["Unit"] || r["unit"] || "Nos"),
        unitCost: Number(r["Unit Cost"] || r["unitCost"] || 0),
      }))
      .filter((i) => i.mpn !== "UNKNOWN");

    if (parsed.length === 0) {
      toast.error("No valid BOM rows found. Expected columns: Part Number, MPN, Description, Quantity, Unit Cost");
      return;
    }
    setDraftItems(parsed);
    setCreateOpen(true);
    toast.success(`Imported ${parsed.length} components from ${file.name}`);
  };

  const handleCreateBom = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/boms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...newBom, items: draftItems }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Failed to create BOM");
      return;
    }
    toast.success(`BOM ${newBom.bomNumber} created`);
    setCreateOpen(false);
    setSelectedBom(data.bom);
    loadBoms();
  };

  const handleApproveBom = async (id: string) => {
    const res = await fetch(`/api/boms/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "APPROVE" }),
    });
    if (!res.ok) {
      const d = await res.json();
      toast.error(d.error || "Approval failed");
      return;
    }
    toast.success("BOM approved");
    loadBoms();
  };

  const handleCheckStock = async (id: string) => {
    const res = await fetch(`/api/boms/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CHECK_AVAILABILITY", buildQuantity: buildQty }),
    });
    if (res.ok) {
      const d = await res.json();
      setAvailability(d.availability);
    }
  };

  const exportExcel = (bom: Bom) => {
    const items = bom.revisions[0]?.items ?? [];
    const ws = XLSX.utils.json_to_sheet(
      items.map((i) => ({
        "BOM Number": bom.bomNumber,
        "Product Name": bom.productName,
        Revision: bom.activeRevision,
        "Part Number": i.partNumber,
        MPN: i.mpn,
        Description: i.description,
        Quantity: i.quantity,
        Unit: i.unit,
        Vendor: i.preferredVendor?.companyName || "—",
        "Unit Cost": i.unitCost,
        "Total Cost": i.totalCost,
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "BOM");
    XLSX.writeFile(wb, `${bom.bomNumber}.xlsx`);
  };

  const exportPdf = (bom: Bom) => {
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text(`${bom.bomNumber} — ${bom.productName} (${bom.activeRevision})`, 14, 18);
    const items = bom.revisions[0]?.items ?? [];
    autoTable(doc, {
      startY: 26,
      head: [["Part No", "MPN", "Description", "Qty", "Unit", "Unit Cost", "Total"]],
      body: items.map((i) => [
        i.partNumber,
        i.mpn,
        i.description,
        i.quantity,
        i.unit,
        formatCurrency(i.unitCost),
        formatCurrency(i.totalCost),
      ]),
    });
    openPreview(doc, `${bom.bomNumber}.pdf`, `BOM Preview — ${bom.bomNumber}`);
  };

  const activeItems = selectedBom?.revisions[0]?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white">
            Bill of Materials (BOM) Management
          </h1>
          <p className="text-sm text-[#64748B]">
            Manage multi-revision BOMs, import Excel/CSV files, calculate costing, and check Material Store stock.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#111827] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
            <Upload className="h-3.5 w-3.5" /> Import Excel/CSV
            <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleImportFile} />
          </label>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Create BOM
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* BOM List */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Active BOMs ({boms.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {boms.map((b) => (
              <button
                key={b.id}
                onClick={() => {
                  setSelectedBom(b);
                  setAvailability(null);
                }}
                className={`w-full rounded-lg border p-3 text-left transition-colors ${
                  selectedBom?.id === b.id
                    ? "border-[#123E3C] bg-teal-50/50 dark:bg-teal-950/30"
                    : "border-[#E2E8F0] hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#111827] dark:text-white">{b.bomNumber}</span>
                  <Badge variant={getStatusVariant(b.status)}>{b.status}</Badge>
                </div>
                <p className="mt-1 text-xs font-medium text-[#64748B]">{b.productName}</p>
                <div className="mt-2 flex items-center justify-between text-xs text-[#64748B]">
                  <span>{b.activeRevision}</span>
                  <span className="font-semibold text-[#123E3C]">{formatCurrency(b.totalEstCost)} / unit</span>
                </div>
              </button>
            ))}
          </CardContent>
        </Card>

        {/* BOM Detail */}
        <Card className="lg:col-span-2">
          {selectedBom ? (
            <>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-[#123E3C]" />
                    {selectedBom.bomNumber} — {selectedBom.productName}
                  </CardTitle>
                  <CardDescription>
                    Revision: {selectedBom.activeRevision} · Est. Unit Cost: {formatCurrency(selectedBom.totalEstCost)}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedBom.status === "DRAFT" && (
                    <Button size="sm" variant="secondary" onClick={() => handleApproveBom(selectedBom.id)}>
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" /> Approve
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => exportExcel(selectedBom)}>
                    <Download className="h-3.5 w-3.5" /> Excel
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => exportPdf(selectedBom)}>
                    <Download className="h-3.5 w-3.5" /> PDF
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* BOM-to-Inventory Stock Checker */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="flex items-center gap-2 text-xs font-medium">
                    <Calculator className="h-4 w-4 text-[#123E3C]" />
                    <span>Check Material Store Stock for Build Qty:</span>
                    <Input
                      type="number"
                      min={1}
                      value={buildQty}
                      onChange={(e) => setBuildQty(Number(e.target.value) || 1)}
                      className="h-8 w-20"
                    />
                  </div>
                  <Button size="sm" onClick={() => handleCheckStock(selectedBom.id)}>
                    Check Availability
                  </Button>
                </div>

                {availability && (
                  <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3 dark:border-teal-900 dark:bg-teal-950/20">
                    <p className="mb-2 text-xs font-semibold text-[#123E3C]">
                      Inventory Availability for {buildQty} units of {selectedBom.bomNumber}:
                    </p>
                    <div className="space-y-1.5">
                      {availability.map((a) => (
                        <div key={a.partNumber} className="flex items-center justify-between text-xs">
                          <span className="font-mono">{a.mpn}</span>
                          <span>
                            Req: <strong>{a.requiredQty}</strong> · Store: <strong>{a.availableQty}</strong>
                          </span>
                          <Badge variant={a.sufficient ? "success" : "error"}>
                            {a.sufficient ? "Available" : `Short ${a.shortageQty}`}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Part No</TableHead>
                      <TableHead>MPN</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead>Qty</TableHead>
                      <TableHead>Unit Cost</TableHead>
                      <TableHead>Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {activeItems.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-mono text-xs">{item.partNumber}</TableCell>
                        <TableCell className="font-mono text-xs font-medium">{item.mpn}</TableCell>
                        <TableCell className="text-xs">{item.description}</TableCell>
                        <TableCell>
                          {item.quantity} {item.unit}
                        </TableCell>
                        <TableCell>{formatCurrency(item.unitCost)}</TableCell>
                        <TableCell className="font-medium">{formatCurrency(item.totalCost)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </>
          ) : (
            <CardContent className="py-12 text-center text-sm text-[#64748B]">
              Select a BOM from the list to inspect components and inventory readiness.
            </CardContent>
          )}
        </Card>
      </div>

      {/* Create BOM Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Create Bill of Materials</h3>
              <button onClick={() => setCreateOpen(false)} className="text-[#64748B]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateBom} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">BOM Number</label>
                  <Input
                    value={newBom.bomNumber}
                    onChange={(e) => setNewBom({ ...newBom, bomNumber: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Product Name</label>
                  <Input
                    placeholder="IoT Gateway v1.0"
                    value={newBom.productName}
                    onChange={(e) => setNewBom({ ...newBom, productName: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Revision</label>
                  <Input
                    value={newBom.revisionCode}
                    onChange={(e) => setNewBom({ ...newBom, revisionCode: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Components ({draftItems.length})
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setDraftItems([
                        ...draftItems,
                        { partNumber: "", mpn: "", description: "", quantity: 1, unit: "Nos", unitCost: 0 },
                      ])
                    }
                  >
                    + Add Row
                  </Button>
                </div>
                {draftItems.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <Input
                      className="col-span-2"
                      placeholder="Part No"
                      value={row.partNumber}
                      onChange={(e) => {
                        const copy = [...draftItems];
                        copy[idx].partNumber = e.target.value;
                        setDraftItems(copy);
                      }}
                      required
                    />
                    <Input
                      className="col-span-3"
                      placeholder="MPN"
                      value={row.mpn}
                      onChange={(e) => {
                        const copy = [...draftItems];
                        copy[idx].mpn = e.target.value;
                        setDraftItems(copy);
                      }}
                      required
                    />
                    <Input
                      className="col-span-4"
                      placeholder="Description"
                      value={row.description}
                      onChange={(e) => {
                        const copy = [...draftItems];
                        copy[idx].description = e.target.value;
                        setDraftItems(copy);
                      }}
                      required
                    />
                    <Input
                      className="col-span-1"
                      type="number"
                      placeholder="Qty"
                      value={row.quantity}
                      onChange={(e) => {
                        const copy = [...draftItems];
                        copy[idx].quantity = Number(e.target.value);
                        setDraftItems(copy);
                      }}
                      required
                    />
                    <Input
                      className="col-span-2"
                      type="number"
                      step="0.01"
                      placeholder="Cost"
                      value={row.unitCost}
                      onChange={(e) => {
                        const copy = [...draftItems];
                        copy[idx].unitCost = Number(e.target.value);
                        setDraftItems(copy);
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
                <Button type="submit">Save BOM</Button>
              </div>
            </form>
          </div>
        </div>
      )}
      <PdfPreviewModal preview={preview} onClose={closePreview} />
    </div>
  );
}
