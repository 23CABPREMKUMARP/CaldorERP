"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, Search, Download, Upload, MessageSquare, X } from "lucide-react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/utils";

interface Customer {
  id: string;
  customerCode: string;
  companyName: string;
  contactPerson: string;
  email: string;
  phone: string;
  gstin: string | null;
  category: string;
  status: string;
  paymentTerms: string;
  creditLimit: number;
  outstandingBalance: number;
  communications: { id: string; channel: string; subject: string; summary: string; loggedBy: string }[];
}

export function CustomersClient() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [commCustomer, setCommCustomer] = useState<Customer | null>(null);
  const [commSubject, setCommSubject] = useState("");
  const [commSummary, setCommSummary] = useState("");

  const [form, setForm] = useState({
    companyName: "",
    contactPerson: "",
    email: "",
    phone: "",
    gstin: "",
    pan: "",
    billingAddress: "",
    shippingAddress: "",
    creditLimit: 500000,
  });

  const load = useCallback(async () => {
    const res = await fetch(`/api/sales/customers?q=${encodeURIComponent(search)}`);
    if (res.ok) {
      const d = await res.json();
      setCustomers(d.customers ?? []);
    }
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/sales/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to create customer");
      return;
    }
    toast.success(`Customer ${d.customer.companyName} created`);
    setOpen(false);
    load();
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const wb = XLSX.read(await file.arrayBuffer());
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]]);
    let created = 0;
    for (const r of rows) {
      const res = await fetch("/api/sales/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: String(r["Company Name"] || r["companyName"] || ""),
          contactPerson: String(r["Contact Person"] || r["contactPerson"] || "Contact"),
          email: String(r["Email"] || r["email"] || "info@example.in"),
          phone: String(r["Phone"] || r["phone"] || "+91-9000000000"),
          gstin: String(r["GSTIN"] || ""),
          billingAddress: String(r["Address"] || "India"),
          shippingAddress: String(r["Address"] || "India"),
        }),
      });
      if (res.ok) created += 1;
    }
    toast.success(`Imported ${created} customer records`);
    load();
  };

  const exportExcel = () => {
    const ws = XLSX.utils.json_to_sheet(
      customers.map((c) => ({
        Code: c.customerCode,
        "Company Name": c.companyName,
        Contact: c.contactPerson,
        Email: c.email,
        Phone: c.phone,
        GSTIN: c.gstin || "",
        "Credit Limit (INR)": c.creditLimit,
        "Outstanding (INR)": c.outstandingBalance,
        Status: c.status,
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Customers");
    XLSX.writeFile(wb, "caldor-erp-customers.xlsx");
  };

  const logCommunication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commCustomer) return;
    const res = await fetch("/api/sales/customers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "LOG_COMMUNICATION",
        customerId: commCustomer.id,
        channel: "Call / Email",
        subject: commSubject,
        summary: commSummary,
      }),
    });
    if (res.ok) {
      toast.success("Communication logged");
      setCommCustomer(null);
      setCommSubject("");
      setCommSummary("");
      load();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white">
            Customer Management (CRM)
          </h1>
          <p className="text-sm text-[#64748B]">
            B2B customer directory, GSTIN profiles, credit limits (₹), outstanding balances, and communication history.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium hover:bg-slate-50">
            <Upload className="h-3.5 w-3.5" /> Import Excel/CSV
            <input type="file" accept=".xlsx,.csv" className="hidden" onChange={handleImport} />
          </label>
          <Button size="sm" variant="outline" onClick={exportExcel}>
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Add Customer
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company, code, GSTIN..."
              className="pl-9"
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>GSTIN</TableHead>
                <TableHead>Credit Limit</TableHead>
                <TableHead>Outstanding</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">CRM Log</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {customers.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <div className="font-semibold">{c.companyName}</div>
                    <div className="text-xs text-[#64748B]">{c.customerCode} · {c.category}</div>
                  </TableCell>
                  <TableCell className="text-xs">
                    <div>{c.contactPerson}</div>
                    <div className="text-[#64748B]">{c.email}</div>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{c.gstin || "—"}</TableCell>
                  <TableCell>{formatCurrency(c.creditLimit, "INR")}</TableCell>
                  <TableCell className={c.outstandingBalance > 0 ? "font-semibold text-[#F59E0B]" : ""}>
                    {formatCurrency(c.outstandingBalance, "INR")}
                  </TableCell>
                  <TableCell>
                    <Badge variant={getStatusVariant(c.status)}>{c.status}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => setCommCustomer(c)}>
                      <MessageSquare className="h-3.5 w-3.5" /> Log ({c.communications.length})
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Add Customer</h3>
              <button onClick={() => setOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <Input placeholder="Company Name" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} required />
              <div className="grid grid-cols-2 gap-3">
                <Input placeholder="Contact Person" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} required />
                <Input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
              </div>
              <Input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              <div className="grid grid-cols-2 gap-3">
                <Input placeholder="GSTIN (e.g. 29AABCM...)" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} />
                <Input type="number" placeholder="Credit Limit (INR)" value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: Number(e.target.value) })} />
              </div>
              <Input placeholder="Billing Address" value={form.billingAddress} onChange={(e) => setForm({ ...form, billingAddress: e.target.value })} required />
              <Input placeholder="Shipping Address" value={form.shippingAddress} onChange={(e) => setForm({ ...form, shippingAddress: e.target.value })} required />
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit">Save Customer</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {commCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Communication Log — {commCustomer.companyName}</h3>
              <button onClick={() => setCommCustomer(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="mb-4 max-h-40 space-y-2 overflow-y-auto">
              {commCustomer.communications.map((cm) => (
                <div key={cm.id} className="rounded-md border p-2 text-xs">
                  <p className="font-semibold">{cm.subject}</p>
                  <p className="text-[#64748B]">{cm.summary}</p>
                </div>
              ))}
            </div>
            <form onSubmit={logCommunication} className="space-y-3">
              <Input placeholder="Subject" value={commSubject} onChange={(e) => setCommSubject(e.target.value)} required />
              <Input placeholder="Summary / Next Action" value={commSummary} onChange={(e) => setCommSummary(e.target.value)} required />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setCommCustomer(null)}>Close</Button>
                <Button type="submit">Log Interaction</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
