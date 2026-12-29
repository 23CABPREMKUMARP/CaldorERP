"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, CheckCircle2, Ban, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface Vendor {
  id: string;
  code: string;
  companyName: string;
  gstin: string | null;
  contactPerson: string;
  email: string;
  phone: string;
  status: string;
  rating: number;
  onTimeRate: number;
  _count: { purchaseOrders: number; invoices: number };
}

export function VendorsClient() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    companyName: "",
    gstin: "",
    pan: "",
    contactPerson: "",
    email: "",
    phone: "",
    registeredAddress: "",
  });

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/vendors");
    if (res.ok) {
      const d = await res.json();
      setVendors(d.vendors ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/vendors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Registration failed");
      return;
    }
    toast.success(`Vendor ${d.vendor.companyName} registered (Pending Approval)`);
    setOpen(false);
    load();
  };

  const updateStatus = async (vendorId: string, status: "APPROVED" | "SUSPENDED") => {
    const res = await fetch("/api/v1/vendors", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vendorId, status }),
    });
    if (!res.ok) {
      const d = await res.json();
      toast.error(d.error || "Update failed");
      return;
    }
    toast.success(`Vendor status updated to ${status}`);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white">
            Vendor Management
          </h1>
          <p className="text-sm text-[#64748B]">
            Approve supplier onboarding, review compliance & GSTIN details, and monitor delivery performance.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Register Vendor
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Supplier Directory ({vendors.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Vendor</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>GSTIN</TableHead>
                <TableHead>Performance</TableHead>
                <TableHead>Orders</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {vendors.map((v) => (
                <TableRow key={v.id}>
                  <TableCell>
                    <div className="font-semibold">{v.companyName}</div>
                    <div className="text-xs text-[#64748B]">{v.code}</div>
                  </TableCell>
                  <TableCell className="text-xs">
                    <div>{v.contactPerson}</div>
                    <div className="text-[#64748B]">{v.email}</div>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{v.gstin || "—"}</TableCell>
                  <TableCell className="text-xs">
                    <span className="font-medium text-[#123E3C]">{v.onTimeRate}% OTD</span> · ★ {v.rating}
                  </TableCell>
                  <TableCell className="text-xs">{v._count.purchaseOrders} POs</TableCell>
                  <TableCell>
                    <Badge variant={getStatusVariant(v.status)}>{v.status.replace(/_/g, " ")}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex gap-1.5">
                      {v.status !== "APPROVED" && (
                        <Button size="sm" onClick={() => updateStatus(v.id, "APPROVED")}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </Button>
                      )}
                      {v.status === "APPROVED" && (
                        <Button size="sm" variant="outline" onClick={() => updateStatus(v.id, "SUSPENDED")}>
                          <Ban className="h-3.5 w-3.5" /> Suspend
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Vendor Onboarding Registration</h3>
              <button onClick={() => setOpen(false)} className="text-[#64748B]"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleRegister} className="space-y-3">
              <Input placeholder="Company Name" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} required />
              <div className="grid grid-cols-2 gap-3">
                <Input placeholder="GSTIN" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} />
                <Input placeholder="PAN" value={form.pan} onChange={(e) => setForm({ ...form, pan: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input placeholder="Contact Person" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} required />
                <Input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
              </div>
              <Input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              <Input placeholder="Registered Address" value={form.registeredAddress} onChange={(e) => setForm({ ...form, registeredAddress: e.target.value })} required />
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit">Submit for Approval</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
