"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Search,
  ExternalLink,
  ShoppingCart,
  Cpu,
  AlertCircle,
  Truck,
  RefreshCw,
  Download,
} from "lucide-react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/utils";

interface Element14Item {
  sku: string;
  mpn: string;
  manufacturer: string;
  category: string;
  description: string;
  stock: number;
  unitPrice: number;
  currency: string;
  moq: number;
  leadTimeDays: number;
  rohsStatus: string;
  productUrl: string;
  internalItemId: string | null;
  internalStock: number;
}

interface Element14OrderLine {
  orderId: string;
  orderDate: string | null;
  sku: string;
  mpn: string | null;
  productName: string;
  productCategory: string;
  orderedQty: number;
  shippedQty: number | null;
  backorderedQty: number | null;
  unitPrice: number;
  totalPrice: number;
  currency: string;
  orderStatus: string;
  shipmentStatus: string;
  trackingNumber: string | null;
  expectedDeliveryDate: string | null;
}

interface OrdersApiResponse {
  state: "OK" | "CREDENTIALS_MISSING" | "AUTH_ERROR" | "API_UNAVAILABLE" | "ENDPOINT_UNSUPPORTED";
  message: string;
  storeId: string;
  orderApiConfigured: boolean;
  jwtConfigured: boolean;
  catalogApiConfigured: boolean;
  historicalOrdersEndpointAvailable: boolean;
  orderHistoryPortalUrl: string;
  syncedAt: string;
  orders: Element14OrderLine[];
}

const ORDER_STATUS_CATEGORIES = [
  "All Orders",
  "Processing",
  "Confirmed",
  "Dispatched",
  "Shipped",
  "Delivered",
  "Partially Shipped",
  "Backordered",
  "Cancelled",
  "Failed",
];

export function Element14Client() {
  const [tab, setTab] = useState<"orders" | "search">("orders");
  const [query, setQuery] = useState("STM32F407VGT6");
  const [searchType, setSearchType] = useState<"any" | "manuPartNum" | "id">("manuPartNum");
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<Element14Item[]>([]);
  const [orderQty, setOrderQty] = useState<Record<string, number>>({});

  const [ordersData, setOrdersData] = useState<OrdersApiResponse | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [statusFilter, setStatusFilter] = useState("All Orders");
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  const syncOrders = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/integrations/element14/orders");
      if (res.ok) {
        setOrdersData(await res.json());
      } else {
        setOrdersData({
          state: "API_UNAVAILABLE",
          message: "Unable to retrieve live Element14 data. Please try again.",
          storeId: "in.element14.com",
          orderApiConfigured: false,
          jwtConfigured: false,
          catalogApiConfigured: false,
          historicalOrdersEndpointAvailable: false,
          orderHistoryPortalUrl: "https://in.element14.com/webapp/wcs/stores/servlet/OrderStatusView",
          syncedAt: new Date().toISOString(),
          orders: [],
        });
      }
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    syncOrders();
    const timer = setInterval(syncOrders, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [syncOrders]);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setSearchError(null);
    try {
      const res = await fetch(
        `/api/integrations/element14/search?q=${encodeURIComponent(query)}&type=${searchType}`
      );
      const data = await res.json();
      if (!res.ok) {
        setSearchError(data.error || "Unable to retrieve live Element14 data. Please try again.");
        setResults([]);
        return;
      }
      if (data.credentialsMissing) {
        setSearchError(data.error || "Connect your Element14 account.");
        setResults([]);
        return;
      }
      setResults(data.products ?? []);
    } finally {
      setLoading(false);
    }
  };

  const addToPr = async (p: Element14Item) => {
    const qty = orderQty[p.sku] || Math.max(p.moq, 10);
    const res = await fetch("/api/v1/purchase-requisitions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reason: `Element14 sourcing for ${p.mpn} (SKU: ${p.sku})`,
        priority: "HIGH",
        requiredDate: new Date(Date.now() + p.leadTimeDays * 86400000).toISOString().split("T")[0],
        items: [
          {
            itemId: p.internalItemId || undefined,
            partNumber: p.mpn,
            mpn: p.mpn,
            description: p.description,
            requiredQty: qty,
            unit: "Nos",
            estimatedUnitPrice: p.unitPrice,
            element14Sku: p.sku,
            element14Stock: p.stock,
            element14Price: p.unitPrice,
            element14ProductUrl: p.productUrl,
          },
        ],
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to create PR");
      return;
    }
    toast.success(`Created Purchase Requisition ${d.requisition.prNumber} (awaiting approval)`);
  };

  const liveOrders = ordersData?.orders ?? [];
  const dynamicCategories = Array.from(new Set(liveOrders.map((o) => o.productCategory)));

  const filteredOrders = liveOrders.filter((o) => {
    const matchStatus =
      statusFilter === "All Orders" ||
      o.orderStatus.toLowerCase() === statusFilter.toLowerCase();
    const matchCat = categoryFilter === "ALL" || o.productCategory === categoryFilter;
    return matchStatus && matchCat;
  });

  const kpis = {
    totalOrders: new Set(liveOrders.map((o) => o.orderId)).size,
    totalItems: liveOrders.reduce((s, o) => s + o.orderedQty, 0),
    totalValue: liveOrders.reduce((s, o) => s + o.totalPrice, 0),
    processing: liveOrders.filter((o) => o.orderStatus.toLowerCase() === "processing").length,
    shipped: liveOrders.filter((o) => o.orderStatus.toLowerCase() === "shipped").length,
    delivered: liveOrders.filter((o) => o.orderStatus.toLowerCase() === "delivered").length,
    backordered: liveOrders.filter((o) => (o.backorderedQty ?? 0) > 0).length,
    cancelled: liveOrders.filter((o) => o.orderStatus.toLowerCase() === "cancelled").length,
  };

  const exportOrders = () => {
    const ws = XLSX.utils.json_to_sheet(filteredOrders);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Element14Orders");
    XLSX.writeFile(wb, "element14-live-orders.xlsx");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white flex items-center gap-2">
            <Cpu className="h-5 w-5 text-[#123E3C]" /> Element14 India Live Integration
          </h1>
          <p className="text-sm text-[#64748B]">
            Live Element14 Order API & Product Search (`api.element14.com` · Store: {ordersData?.storeId || "in.element14.com"}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant={tab === "orders" ? "default" : "secondary"} onClick={() => setTab("orders")}>
            <Truck className="h-3.5 w-3.5" /> Element14 Orders
          </Button>
          <Button size="sm" variant={tab === "search" ? "default" : "secondary"} onClick={() => setTab("search")}>
            <Search className="h-3.5 w-3.5" /> Product Search
          </Button>
        </div>
      </div>

      {tab === "orders" ? (
        <div className="space-y-5">
          {/* Sync Bar */}
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Element14 Account Connection</CardTitle>
                <CardDescription>
                  Last Sync: {ordersData?.syncedAt ? new Date(ordersData.syncedAt).toLocaleString() : "—"} · External Element14 records only (separate from internal ERP POs)
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={syncOrders} disabled={syncing}>
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} /> Refresh
                </Button>
                <Button size="sm" variant="outline" onClick={exportOrders} disabled={filteredOrders.length === 0}>
                  <Download className="h-3.5 w-3.5" /> Export Excel
                </Button>
                {ordersData && (
                  <a
                    href={ordersData.orderHistoryPortalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#123E3C] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0C2A28]"
                  >
                    Element14 Order History Portal <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </CardHeader>
          </Card>

          {/* 8 Dynamic KPI Cards (computed strictly from live API records) */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Total Orders", value: kpis.totalOrders, filter: "All Orders" },
              { label: "Total Ordered Items", value: kpis.totalItems, filter: "All Orders" },
              { label: "Total Purchase Value", value: formatCurrency(kpis.totalValue, "INR"), filter: "All Orders" },
              { label: "Processing Orders", value: kpis.processing, filter: "Processing" },
              { label: "Shipped Orders", value: kpis.shipped, filter: "Shipped" },
              { label: "Delivered Orders", value: kpis.delivered, filter: "Delivered" },
              { label: "Backordered Items", value: kpis.backordered, filter: "Backordered" },
              { label: "Cancelled Orders", value: kpis.cancelled, filter: "Cancelled" },
            ].map((c) => (
              <button
                key={c.label}
                onClick={() => setStatusFilter(c.filter)}
                className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-left hover:border-[#123E3C] transition-colors cursor-pointer"
              >
                <p className="text-xs text-[#64748B]">{c.label}</p>
                <p className="mt-1 text-xl font-bold text-[#111827]">{c.value}</p>
              </button>
            ))}
          </div>

          {/* Status & Category Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {ORDER_STATUS_CATEGORIES.map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    statusFilter === st
                      ? "border-[#123E3C] bg-[#123E3C] text-white"
                      : "border-[#E2E8F0] bg-white text-[#64748B]"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            {dynamicCategories.length > 0 && (
              <Select className="w-52" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                <option value="ALL">All Categories</option>
                {dynamicCategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
            )}
          </div>

          {/* Honest Status / Error Banner */}
          {ordersData && ordersData.state !== "OK" && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
              <div>
                <p className="font-semibold">{ordersData.state.replace(/_/g, " ")}</p>
                <p className="mt-0.5">{ordersData.message}</p>
              </div>
            </div>
          )}

          {/* Live Element14 Orders Table */}
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order ID / Date</TableHead>
                    <TableHead>SKU / MPN</TableHead>
                    <TableHead>Product & Category</TableHead>
                    <TableHead>Ordered / Shipped / Backorder</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Order & Shipment Status</TableHead>
                    <TableHead>Tracking / Delivery</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredOrders.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-10 text-sm text-[#64748B]">
                        {ordersData?.state === "CREDENTIALS_MISSING"
                          ? "Connect your Element14 account."
                          : ordersData?.state === "OK"
                          ? "No orders found in your Element14 account."
                          : ordersData?.message || "No Element14 order records available."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredOrders.map((o, idx) => (
                      <TableRow key={`${o.orderId}-${o.sku}-${idx}`}>
                        <TableCell>
                          <div className="font-semibold">{o.orderId}</div>
                          <div className="text-xs text-[#64748B]">{o.orderDate || "—"}</div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          <div>{o.sku}</div>
                          <div className="text-[#64748B]">{o.mpn || "—"}</div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium">{o.productName}</div>
                          <div className="text-[#64748B]">{o.productCategory}</div>
                        </TableCell>
                        <TableCell className="text-xs">
                          Ord: {o.orderedQty} · Ship: {o.shippedQty ?? "—"} · BO: {o.backorderedQty ?? "—"}
                        </TableCell>
                        <TableCell className="font-semibold">{formatCurrency(o.totalPrice, o.currency)}</TableCell>
                        <TableCell className="space-y-1">
                          <Badge variant={getStatusVariant(o.orderStatus)}>{o.orderStatus}</Badge>
                          <div className="text-[11px] text-[#64748B]">{o.shipmentStatus}</div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div>{o.trackingNumber || "—"}</div>
                          <div className="text-[#64748B]">{o.expectedDeliveryDate || "—"}</div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Live Element14 Product Search</CardTitle>
              <CardDescription>
                Queries https://api.element14.com/catalog/products using ELEMENT14_API_KEY (never simulated).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSearch} className="flex flex-col gap-3 sm:flex-row">
                <Select
                  className="sm:w-52"
                  value={searchType}
                  onChange={(e) => setSearchType(e.target.value as "any" | "manuPartNum" | "id")}
                >
                  <option value="manuPartNum">Manufacturer Part No (MPN)</option>
                  <option value="id">Element14 SKU</option>
                  <option value="any">Keyword Search</option>
                </Select>
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="e.g. STM32F407VGT6, LM2596S-5.0/NOPB..."
                    className="pl-9"
                  />
                </div>
                <Button type="submit" disabled={loading}>
                  {loading ? "Searching..." : "Search Element14"}
                </Button>
              </form>
            </CardContent>
          </Card>

          {searchError && (
            <div className="flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>{searchError}</span>
            </div>
          )}

          {results.length > 0 && (
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>MPN / SKU</TableHead>
                      <TableHead>Category & Description</TableHead>
                      <TableHead>Internal Stock</TableHead>
                      <TableHead>Element14 Stock</TableHead>
                      <TableHead>Unit Price</TableHead>
                      <TableHead className="text-right">Initiate PR</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {results.map((p) => (
                      <TableRow key={p.sku}>
                        <TableCell>
                          <div className="font-mono text-xs font-semibold">{p.mpn}</div>
                          <div className="text-xs text-[#64748B]">SKU: {p.sku} · {p.manufacturer}</div>
                        </TableCell>
                        <TableCell className="max-w-xs text-xs">
                          <div className="font-medium">{p.description}</div>
                          <div className="text-[#64748B]">{p.category}</div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={p.internalStock > 0 ? "teal" : "error"}>{p.internalStock} internal</Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={p.stock > 0 ? "success" : "warning"}>{p.stock.toLocaleString()} supplier</Badge>
                        </TableCell>
                        <TableCell className="font-semibold">{formatCurrency(p.unitPrice, p.currency)}</TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-2">
                            <Input
                              type="number"
                              min={p.moq}
                              className="h-8 w-20"
                              value={orderQty[p.sku] ?? Math.max(p.moq, 10)}
                              onChange={(e) => setOrderQty({ ...orderQty, [p.sku]: Number(e.target.value) })}
                            />
                            <Button size="sm" onClick={() => addToPr(p)}>
                              <ShoppingCart className="h-3.5 w-3.5" /> Add to PR
                            </Button>
                            <a
                              href={p.productUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-md border border-[#E2E8F0] p-1.5 text-[#64748B] hover:text-[#123E3C]"
                              title="Open on Element14"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
