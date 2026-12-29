"use client";

import React, { useEffect, useState, useCallback } from "react";
import { CheckCircle2, CreditCard } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency, formatDate } from "@/lib/utils";

interface Invoice {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  totalAmount: number;
  currency: string;
  status: string;
  paymentRef: string | null;
  vendor: { companyName: string; gstin: string | null };
  purchaseOrder: { poNumber: string; totalAmount: number };
}

export function InvoicesClient() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/vendors/invoices");
    if (res.ok) {
      const d = await res.json();
      setInvoices(d.invoices ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const updateStatus = async (invoiceId: string, status: "VERIFIED" | "PAID") => {
    const res = await fetch("/api/v1/vendors/invoices", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invoiceId,
        status,
        paymentRef: status === "PAID" ? `PAY-${Date.now().toString().slice(-6)}` : undefined,
      }),
    });
    if (!res.ok) {
      const d = await res.json();
      toast.error(d.error || "Update failed");
      return;
    }
    toast.success(`Invoice marked ${status}`);
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[#111827] dark:text-white">
          Accounts & Invoice Verification
        </h1>
        <p className="text-sm text-[#64748B]">
          Review vendor invoices against Purchase Orders, verify GSTIN/totals, and record payments.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Vendor Invoices ({invoices.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice #</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>PO Reference</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-[#64748B]">
                    No invoices submitted yet.
                  </TableCell>
                </TableRow>
              ) : (
                invoices.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="font-semibold">{inv.invoiceNumber}</TableCell>
                    <TableCell>
                      <div>{inv.vendor.companyName}</div>
                      <div className="text-xs text-[#64748B]">{inv.vendor.gstin || "No GSTIN"}</div>
                    </TableCell>
                    <TableCell>{inv.purchaseOrder.poNumber}</TableCell>
                    <TableCell className="text-xs">{formatDate(inv.invoiceDate)}</TableCell>
                    <TableCell className="font-semibold">{formatCurrency(inv.totalAmount, inv.currency)}</TableCell>
                    <TableCell>
                      <Badge variant={getStatusVariant(inv.status)}>{inv.status}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex gap-1.5">
                        {inv.status === "SUBMITTED" && (
                          <Button size="sm" onClick={() => updateStatus(inv.id, "VERIFIED")}>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                          </Button>
                        )}
                        {inv.status === "VERIFIED" && (
                          <Button size="sm" onClick={() => updateStatus(inv.id, "PAID")}>
                            <CreditCard className="h-3.5 w-3.5" /> Mark Paid
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
