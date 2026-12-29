"use client";

import React, { useEffect, useState, useCallback } from "react";
import { ScanText, Upload, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Input, Textarea } from "@/components/ui/input";
import { formatDate } from "@/lib/utils";

interface OcrJob {
  id: string;
  fileName: string;
  detectedDocType: string;
  status: string;
  extractedFields: Record<string, string | number>;
  confidenceScores: Record<string, number>;
  createdAt: string;
}

export function OcrClient() {
  const [jobs, setJobs] = useState<OcrJob[]>([]);
  const [activeJob, setActiveJob] = useState<OcrJob | null>(null);
  const [editedFields, setEditedFields] = useState<Record<string, string>>({});
  const [rawText, setRawText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [processing, setProcessing] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/ocr");
    if (res.ok) {
      const d = await res.json();
      setJobs(d.jobs ?? []);
      if (d.jobs?.[0] && !activeJob) {
        selectJob(d.jobs[0]);
      }
    }
  }, [activeJob]);

  useEffect(() => {
    load();
  }, [load]);

  const selectJob = (job: OcrJob) => {
    setActiveJob(job);
    const map: Record<string, string> = {};
    for (const [k, v] of Object.entries(job.extractedFields ?? {})) {
      map[k] = String(v ?? "");
    }
    setEditedFields(map);
  };

  const handleProcess = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);
    try {
      const formData = new FormData();
      if (file) formData.append("file", file);
      if (rawText) formData.append("rawText", rawText);

      const res = await fetch("/api/ocr", { method: "POST", body: formData });
      const d = await res.json();
      if (!res.ok) {
        toast.error(d.error || "OCR processing failed");
        return;
      }
      toast.success(`Extracted ${d.job.detectedDocType} — please review & confirm`);
      setRawText("");
      setFile(null);
      selectJob(d.job);
      load();
    } finally {
      setProcessing(false);
    }
  };

  const handleConfirm = async () => {
    if (!activeJob) return;
    const res = await fetch("/api/ocr", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId: activeJob.id, confirmedData: editedFields }),
    });
    if (!res.ok) {
      toast.error("Confirmation failed");
      return;
    }
    toast.success("Human-reviewed OCR data confirmed and saved");
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[#111827] dark:text-white flex items-center gap-2">
          <ScanText className="h-5 w-5 text-[#123E3C]" /> OCR & AI Document Processing
        </h1>
        <p className="text-sm text-[#64748B]">
          Upload Invoices, POs, Delivery Notes, Quotations, or BOMs. Uncertain values (&lt;80% confidence) are highlighted for human confirmation.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Upload Panel */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Upload Document</CardTitle>
            <CardDescription>Supports PNG/JPG (Tesseract OCR), CSV, TXT, or pasted text</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleProcess} className="space-y-3">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#E2E8F0] p-5 text-center hover:border-[#123E3C]">
                <Upload className="mb-2 h-6 w-6 text-[#123E3C]" />
                <span className="text-xs font-medium text-[#111827] dark:text-slate-200">
                  {file ? file.name : "Choose image or text document"}
                </span>
                <input
                  type="file"
                  accept="image/*,.txt,.csv"
                  className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </label>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">
                  Or paste document text to extract
                </label>
                <Textarea
                  rows={5}
                  placeholder={"INVOICE #INV-2026-441\nVendor: element14 Electronics\nGSTIN: 29AAACE4321D1Z2\nPO-2026-0001\nDate: 2026-12-28\nTotal: $582.55"}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                />
              </div>

              <Button type="submit" className="w-full" disabled={processing || (!file && !rawText.trim())}>
                {processing ? "Extracting..." : "Run OCR Extraction"}
              </Button>
            </form>

            <div className="border-t border-[#E2E8F0] pt-3 dark:border-slate-800">
              <p className="mb-2 text-xs font-semibold uppercase text-[#64748B]">Recent OCR Jobs</p>
              <div className="space-y-1.5">
                {jobs.map((j) => (
                  <button
                    key={j.id}
                    onClick={() => selectJob(j)}
                    className={`flex w-full items-center justify-between rounded-md border p-2 text-left text-xs ${
                      activeJob?.id === j.id ? "border-[#123E3C] bg-teal-50/40" : "border-[#E2E8F0]"
                    }`}
                  >
                    <span className="truncate font-medium">{j.fileName}</span>
                    <Badge variant={getStatusVariant(j.status)}>{j.status}</Badge>
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Editable Human Review Screen */}
        <Card className="lg:col-span-2">
          {activeJob ? (
            <>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Review Extracted Fields — {activeJob.fileName}</CardTitle>
                  <CardDescription>
                    Detected Type: <strong>{activeJob.detectedDocType}</strong> · Created {formatDate(activeJob.createdAt)}
                  </CardDescription>
                </div>
                <Badge variant={getStatusVariant(activeJob.status)}>{activeJob.status}</Badge>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {Object.entries(editedFields).map(([key, val]) => {
                    const conf = activeJob.confidenceScores?.[key] ?? 0.5;
                    const uncertain = conf < 0.8;
                    return (
                      <div
                        key={key}
                        className={`rounded-lg border p-3 ${
                          uncertain ? "border-amber-300 bg-amber-50/50 dark:bg-amber-950/20" : "border-[#E2E8F0]"
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between text-xs">
                          <span className="font-medium capitalize text-[#111827] dark:text-slate-200">{key}</span>
                          <span className={`inline-flex items-center gap-1 font-mono ${uncertain ? "text-[#D97706]" : "text-[#16A34A]"}`}>
                            {uncertain && <AlertTriangle className="h-3 w-3" />}
                            {Math.round(conf * 100)}% conf
                          </span>
                        </div>
                        <Input
                          value={val}
                          onChange={(e) => setEditedFields({ ...editedFields, [key]: e.target.value })}
                        />
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-4">
                  <p className="text-xs text-[#64748B]">
                    OCR never auto-approves POs, invoices, or inventory. Human confirmation is mandatory.
                  </p>
                  <Button onClick={handleConfirm} disabled={activeJob.status === "CONFIRMED"}>
                    <CheckCircle2 className="h-4 w-4" />
                    {activeJob.status === "CONFIRMED" ? "Confirmed" : "Confirm & Save"}
                  </Button>
                </div>
              </CardContent>
            </>
          ) : (
            <CardContent className="py-16 text-center text-sm text-[#64748B]">
              Upload a document or paste text on the left to extract structured ERP fields.
            </CardContent>
          )}
        </Card>
      </div>
    </div>
  );
}
