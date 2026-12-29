"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  Plus,
  ArrowUpDown,
  QrCode,
  Search,
  History,
  Package,
  AlertTriangle,
  X,
} from "lucide-react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency, formatDate } from "@/lib/utils";

interface InventoryItem {
  id: string;
  itemCode: string;
  partNumber: string;
  mpn: string;
  name: string;
  unit: string;
  minStock: number;
  maxStock: number;
  reorderLevel: number;
  standardPrice: number;
  averageCost: number;
  rohsCompliant: boolean;
  batchTracked: boolean;
  totalAvailable: number;
  totalReserved: number;
  stockStatus: string;
  category: { id: string; name: string };
  manufacturer: { name: string } | null;
  preferredVendor: { companyName: string } | null;
}

interface Warehouse {
  id: string;
  code: string;
  name: string;
}

interface Category {
  id: string;
  name: string;
}

interface LedgerTx {
  id: string;
  txType: string;
  quantity: number;
  balanceBefore: number;
  balanceAfter: number;
  batchNumber: string | null;
  remarks: string | null;
  createdAt: string;
  item: { itemCode: string; mpn: string; name: string; unit: string };
  user: { fullName: string };
}

export function InventoryClient() {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<LedgerTx[]>([]);
  const [tab, setTab] = useState<"stock" | "ledger">("stock");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "low" | "out">("all");
  const [loading, setLoading] = useState(true);

  // Modals
  const [txModalItem, setTxModalItem] = useState<InventoryItem | null>(null);
  const [txType, setTxType] = useState("STOCK_INWARD");
  const [txQty, setTxQty] = useState("10");
  const [txWarehouseId, setTxWarehouseId] = useState("");
  const [txToWarehouseId, setTxToWarehouseId] = useState("");
  const [txBatch, setTxBatch] = useState("BATCH-2026-01");
  const [txRemarks, setTxRemarks] = useState("");

  const [newItemOpen, setNewItemOpen] = useState(false);
  const [newItem, setNewItem] = useState({
    itemCode: "",
    partNumber: "",
    mpn: "",
    name: "",
    categoryId: "",
    unit: "Nos",
    minStock: 10,
    reorderLevel: 20,
    standardPrice: 1.0,
  });

  const [qrModal, setQrModal] = useState<{ item: InventoryItem; dataUrl: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [invRes, txRes] = await Promise.all([
        fetch(`/api/v1/inventory?q=${encodeURIComponent(search)}&filter=${filter}`),
        fetch("/api/v1/inventory/transactions"),
      ]);
      if (invRes.ok) {
        const d = await invRes.json();
        setItems(d.items ?? []);
        setWarehouses(d.warehouses ?? []);
        setCategories(d.categories ?? []);
        if (d.warehouses?.[0]?.id && !txWarehouseId) {
          setTxWarehouseId(d.warehouses[0].id);
        }
        if (d.categories?.[0]?.id && !newItem.categoryId) {
          setNewItem((prev) => ({ ...prev, categoryId: d.categories[0].id }));
        }
      }
      if (txRes.ok) {
        const td = await txRes.json();
        setTransactions(td.transactions ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [search, filter, txWarehouseId, newItem.categoryId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txModalItem) return;
    const res = await fetch("/api/v1/inventory/transactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "idempotency-key": `tx-${txModalItem.id}-${Date.now()}`,
      },
      body: JSON.stringify({
        itemId: txModalItem.id,
        warehouseId: txWarehouseId,
        toWarehouseId: txType === "STOCK_TRANSFER_OUT" ? txToWarehouseId : undefined,
        txType,
        quantity: Number(txQty),
        batchNumber: txBatch,
        remarks: txRemarks,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Transaction failed");
      return;
    }
    toast.success("Inventory transaction recorded");
    setTxModalItem(null);
    setTxRemarks("");
    loadData();
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newItem),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Failed to create item");
      return;
    }
    toast.success(`Item ${newItem.itemCode} created`);
    setNewItemOpen(false);
    loadData();
  };

  const openQr = async (item: InventoryItem) => {
    const payload = JSON.stringify({
      itemCode: item.itemCode,
      mpn: item.mpn,
      partNumber: item.partNumber,
    });
    const dataUrl = await QRCode.toDataURL(payload, { width: 220, margin: 2 });
    setQrModal({ item, dataUrl });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white">
            Inventory & Material Store
          </h1>
          <p className="text-sm text-[#64748B]">
            Item master, multi-warehouse stock levels, batch traceability, and immutable transaction ledger.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={tab === "stock" ? "default" : "secondary"}
            size="sm"
            onClick={() => setTab("stock")}
          >
            <Package className="h-4 w-4" /> Stock Master
          </Button>
          <Button
            variant={tab === "ledger" ? "default" : "secondary"}
            size="sm"
            onClick={() => setTab("ledger")}
          >
            <History className="h-4 w-4" /> Transaction Ledger
          </Button>
          <Button size="sm" onClick={() => setNewItemOpen(true)}>
            <Plus className="h-4 w-4" /> Add Item
          </Button>
        </div>
      </div>

      {tab === "stock" ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by code, MPN, or name..."
                className="pl-9"
              />
            </div>
            <div className="flex items-center gap-2">
              {(["all", "low", "out"] as const).map((f) => (
                <Button
                  key={f}
                  size="sm"
                  variant={filter === f ? "default" : "outline"}
                  onClick={() => setFilter(f)}
                >
                  {f === "all" ? "All Items" : f === "low" ? "Low Stock" : "Out of Stock"}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item / MPN</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Available</TableHead>
                  <TableHead>Reorder / Min</TableHead>
                  <TableHead>Avg Cost</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-[#64748B]">
                      Loading inventory...
                    </TableCell>
                  </TableRow>
                ) : items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-[#64748B]">
                      No matching items found.
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <div className="font-medium text-[#111827] dark:text-slate-100">
                          {item.name}
                        </div>
                        <div className="text-xs text-[#64748B]">
                          {item.itemCode} · MPN: <span className="font-mono">{item.mpn}</span>
                        </div>
                      </TableCell>
                      <TableCell>{item.category.name}</TableCell>
                      <TableCell className="font-semibold">
                        {item.totalAvailable} {item.unit}
                      </TableCell>
                      <TableCell className="text-xs text-[#64748B]">
                        {item.reorderLevel} / {item.minStock}
                      </TableCell>
                      <TableCell>{formatCurrency(item.averageCost || item.standardPrice)}</TableCell>
                      <TableCell>
                        <Badge variant={getStatusVariant(item.stockStatus)}>
                          {item.stockStatus.replace("_", " ")}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setTxModalItem(item)}
                          >
                            <ArrowUpDown className="h-3.5 w-3.5" /> Adjust
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openQr(item)}
                            title="Generate QR Label"
                          >
                            <QrCode className="h-4 w-4" />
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
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Inventory Transaction Ledger (Immutable Audit)</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Qty</TableHead>
                  <TableHead>Before → After</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead>Remarks</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map((tx) => (
                  <TableRow key={tx.id}>
                    <TableCell className="text-xs text-[#64748B]">{formatDate(tx.createdAt)}</TableCell>
                    <TableCell>
                      <div className="font-medium">{tx.item.mpn}</div>
                      <div className="text-xs text-[#64748B]">{tx.item.itemCode}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{tx.txType.replace(/_/g, " ")}</Badge>
                    </TableCell>
                    <TableCell className="font-semibold">
                      {tx.quantity} {tx.item.unit}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {tx.balanceBefore} → {tx.balanceAfter}
                    </TableCell>
                    <TableCell className="text-xs">{tx.user.fullName}</TableCell>
                    <TableCell className="text-xs text-[#64748B]">{tx.remarks || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Stock Adjustment / Transfer Modal */}
      {txModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Stock Operation: {txModalItem.mpn}</h3>
              <button onClick={() => setTxModalItem(null)} className="text-[#64748B] hover:text-[#111827]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleTransaction} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Operation Type</label>
                <Select value={txType} onChange={(e) => setTxType(e.target.value)}>
                  <option value="STOCK_INWARD">Stock Inward (+)</option>
                  <option value="STOCK_OUTWARD">Stock Outward (-)</option>
                  <option value="MATERIAL_RETURN">Material Return (+)</option>
                  <option value="STOCK_ADJUSTMENT">Physical Verification Adjustment (+)</option>
                  <option value="STOCK_TRANSFER_OUT">Inter-Warehouse Transfer</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Warehouse</label>
                <Select value={txWarehouseId} onChange={(e) => setTxWarehouseId(e.target.value)}>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.code})
                    </option>
                  ))}
                </Select>
              </div>
              {txType === "STOCK_TRANSFER_OUT" && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Destination Warehouse</label>
                  <Select value={txToWarehouseId} onChange={(e) => setTxToWarehouseId(e.target.value)} required>
                    <option value="">Select destination...</option>
                    {warehouses
                      .filter((w) => w.id !== txWarehouseId)
                      .map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.code})
                        </option>
                      ))}
                  </Select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Quantity</label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={txQty}
                    onChange={(e) => setTxQty(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Batch / Lot</label>
                  <Input value={txBatch} onChange={(e) => setTxBatch(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Remarks</label>
                <Input
                  value={txRemarks}
                  onChange={(e) => setTxRemarks(e.target.value)}
                  placeholder="Reason / reference"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setTxModalItem(null)}>
                  Cancel
                </Button>
                <Button type="submit">Commit Transaction</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Item Modal */}
      {newItemOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Add New Inventory Item</h3>
              <button onClick={() => setNewItemOpen(false)} className="text-[#64748B]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateItem} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Item Code</label>
                  <Input
                    placeholder="ITM-1099"
                    value={newItem.itemCode}
                    onChange={(e) => setNewItem({ ...newItem, itemCode: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Part Number</label>
                  <Input
                    placeholder="IC-REG-3V3"
                    value={newItem.partNumber}
                    onChange={(e) => setNewItem({ ...newItem, partNumber: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">MPN</label>
                  <Input
                    placeholder="AMS1117-3.3"
                    value={newItem.mpn}
                    onChange={(e) => setNewItem({ ...newItem, mpn: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Category</label>
                  <Select
                    value={newItem.categoryId}
                    onChange={(e) => setNewItem({ ...newItem, categoryId: e.target.value })}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Component Name</label>
                <Input
                  placeholder="3.3V 1A LDO Voltage Regulator SOT-223"
                  value={newItem.name}
                  onChange={(e) => setNewItem({ ...newItem, name: e.target.value })}
                  required
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Min Stock</label>
                  <Input
                    type="number"
                    value={newItem.minStock}
                    onChange={(e) => setNewItem({ ...newItem, minStock: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Reorder Level</label>
                  <Input
                    type="number"
                    value={newItem.reorderLevel}
                    onChange={(e) => setNewItem({ ...newItem, reorderLevel: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">Std Price ($)</label>
                  <Input
                    type="number"
                    step="0.01"
                    value={newItem.standardPrice}
                    onChange={(e) => setNewItem({ ...newItem, standardPrice: Number(e.target.value) })}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setNewItemOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit">Create Item</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QR Code Modal */}
      {qrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-xs rounded-xl border border-[#E2E8F0] bg-white p-6 text-center shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold">{qrModal.item.itemCode}</h3>
            <p className="text-xs text-[#64748B] mb-3">{qrModal.item.mpn}</p>
            <img src={qrModal.dataUrl} alt="Item QR Code" className="mx-auto rounded-lg border p-2" />
            <p className="mt-3 text-xs text-[#64748B]">{qrModal.item.name}</p>
            <Button className="mt-4 w-full" variant="outline" onClick={() => setQrModal(null)}>
              Close
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
