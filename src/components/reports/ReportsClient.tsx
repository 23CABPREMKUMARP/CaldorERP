"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Download, BarChart3 } from "lucide-react";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PdfPreviewModal, usePdfPreview } from "@/components/ui/pdf-preview-modal";

const REPORT_TYPES = [
  { id: "sales_revenue", label: "Sales Revenue & Customer-wise Sales (INR)" },
  { id: "daily_sales", label: "Daily Sales Report (INR)" },
  { id: "monthly_sales", label: "Monthly Sales Report (INR)" },
  { id: "annual_sales", label: "Annual Sales Report (INR)" },
  { id: "product_sales", label: "Product-wise Sales Report (INR)" },
  { id: "executive_performance", label: "Sales Executive Performance (INR)" },
  { id: "order_fulfilment", label: "Sales Order Fulfilment Report" },
  { id: "sales_profitability", label: "Sales Profitability Report (INR)" },
  { id: "gst_summary", label: "Sales GST Summary (CGST/SGST/IGST)" },
  { id: "outstanding_payments", label: "Outstanding Customer Payments (INR)" },
  { id: "overdue_invoices", label: "Overdue Invoice Report (INR)" },
  { id: "inventory_valuation", label: "Inventory Valuation Report (INR)" },
  { id: "low_stock", label: "Low & Out-of-Stock Report" },
  { id: "purchase_history", label: "Purchase Order History (INR)" },
  { id: "vendor_performance", label: "Vendor Performance Report" },
  { id: "bom_costing", label: "BOM Costing Report (INR)" },
];

export function ReportsClient() {
  const { preview, openPreview, closePreview } = usePdfPreview();
  const [reportType, setReportType] = useState("inventory_valuation");
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(`/api/reports?type=${reportType}`);
    if (res.ok) {
      const d = await res.json();
      setRows(d.rows ?? []);
    }
  }, [reportType]);

  useEffect(() => {
    load();
  }, [load]);

  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

  const exportExcel = () => {
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Report");
    XLSX.writeFile(wb, `${reportType}.xlsx`);
  };

  const exportCsv = () => {
    const ws = XLSX.utils.json_to_sheet(rows);
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${reportType}.csv`;
    a.click();
  };

  const exportPdf = () => {
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text(`Caldor ERP — ${REPORT_TYPES.find((r) => r.id === reportType)?.label}`, 14, 18);
    autoTable(doc, {
      startY: 26,
      head: [columns],
      body: rows.map((r) => columns.map((c) => String(r[c] ?? ""))),
    });
    const label = REPORT_TYPES.find((r) => r.id === reportType)?.label || reportType;
    openPreview(doc, `${reportType}.pdf`, `Report Preview — ${label}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[#123E3C]" /> Reports & Analytics
          </h1>
          <p className="text-sm text-[#64748B]">
            Export live inventory valuation, procurement history, vendor KPIs, and BOM costing to PDF, Excel, or CSV.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={exportCsv} disabled={rows.length === 0}>
            <Download className="h-3.5 w-3.5" /> CSV
          </Button>
          <Button size="sm" variant="outline" onClick={exportExcel} disabled={rows.length === 0}>
            <Download className="h-3.5 w-3.5" /> Excel
          </Button>
          <Button size="sm" onClick={exportPdf} disabled={rows.length === 0}>
            <Download className="h-3.5 w-3.5" /> PDF
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>{REPORT_TYPES.find((r) => r.id === reportType)?.label}</CardTitle>
          <Select
            className="sm:w-72"
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
          >
            {REPORT_TYPES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </Select>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((c) => (
                  <TableHead key={c}>{c}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={Math.max(columns.length, 1)} className="text-center py-8 text-[#64748B]">
                    No records found for this report.
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r, idx) => (
                  <TableRow key={idx}>
                    {columns.map((c) => (
                      <TableCell key={c} className="text-xs">
                        {String(r[c] ?? "—")}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <PdfPreviewModal preview={preview} onClose={closePreview} />
    </div>
  );
}
