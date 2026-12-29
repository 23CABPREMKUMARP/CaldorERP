"use client";

import React, { useState } from "react";
import { Search, ExternalLink, ShoppingCart, Cpu, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/utils";

interface Element14Item {
  sku: string;
  mpn: string;
  manufacturer: string;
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
  isSimulated: boolean;
}

export function Element14Client() {
  const [query, setQuery] = useState("STM32F407VGT6");
  const [searchType, setSearchType] = useState<"any" | "manuPartNum" | "id">("manuPartNum");
  const [loading, setLoading] = useState(false);
  const [isSimulated, setIsSimulated] = useState(false);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [results, setResults] = useState<Element14Item[]>([]);
  const [orderQty, setOrderQty] = useState<Record<string, number>>({});

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/integrations/element14/search?q=${encodeURIComponent(query)}&type=${searchType}`
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Element14 search failed");
        return;
      }
      setResults(data.products ?? []);
      setIsSimulated(Boolean(data.isSimulated));
      setFetchedAt(data.fetchedAt);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white flex items-center gap-2">
            <Cpu className="h-5 w-5 text-[#123E3C]" /> Element14 / Farnell Component Sourcing
          </h1>
          <p className="text-sm text-[#64748B]">
            Search live supplier catalog, compare internal warehouse stock vs Element14 availability, and initiate PRs.
          </p>
        </div>
        {fetchedAt && (
          <Badge variant={isSimulated ? "warning" : "success"}>
            {isSimulated ? "Simulated Dev Adapter (Set ELEMENT14_API_KEY for Live)" : "Live Element14 API"}
          </Badge>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Component Search</CardTitle>
          <CardDescription>
            Supplier stock is strictly separated from physical internal inventory. Explicit PR/PO approval is required before ordering.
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
                placeholder="e.g. STM32F407VGT6, LM2596S-5.0/NOPB, 2064363..."
                className="pl-9"
              />
            </div>
            <Button type="submit" disabled={loading}>
              {loading ? "Searching..." : "Search Element14"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {isSimulated && results.length > 0 && (
        <div className="flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            <strong>Simulated Mode Active:</strong> Configure <code className="font-mono">ELEMENT14_API_KEY</code> in{" "}
            <code className="font-mono">.env</code> to query <code className="font-mono">api.element14.com/catalog/products</code> live.
          </span>
        </div>
      )}

      {results.length > 0 && (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>MPN / SKU</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Internal Stock</TableHead>
                  <TableHead>Element14 Stock</TableHead>
                  <TableHead>Unit Price</TableHead>
                  <TableHead>MOQ / Lead</TableHead>
                  <TableHead className="text-right">Initiate PR</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.map((p) => (
                  <TableRow key={p.sku}>
                    <TableCell>
                      <div className="font-mono text-xs font-semibold">{p.mpn}</div>
                      <div className="text-xs text-[#64748B]">
                        SKU: {p.sku} · {p.manufacturer}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-xs text-xs">{p.description}</TableCell>
                    <TableCell>
                      <Badge variant={p.internalStock > 0 ? "teal" : "error"}>
                        {p.internalStock} internal
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={p.stock > 0 ? "success" : "warning"}>
                        {p.stock.toLocaleString()} supplier
                      </Badge>
                    </TableCell>
                    <TableCell className="font-semibold">
                      {formatCurrency(p.unitPrice, p.currency)}
                    </TableCell>
                    <TableCell className="text-xs text-[#64748B]">
                      MOQ {p.moq} · {p.leadTimeDays}d
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-2">
                        <Input
                          type="number"
                          min={p.moq}
                          className="h-8 w-20"
                          value={orderQty[p.sku] ?? Math.max(p.moq, 10)}
                          onChange={(e) =>
                            setOrderQty({ ...orderQty, [p.sku]: Number(e.target.value) })
                          }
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
    </div>
  );
}
