"use client";

import React, { useState, useCallback, useEffect } from "react";
import { Download, X, FileText } from "lucide-react";
import type jsPDF from "jspdf";
import { Button } from "@/components/ui/button";

export interface PdfPreviewState {
  title: string;
  fileName: string;
  blobUrl: string;
}

export function usePdfPreview() {
  const [preview, setPreview] = useState<PdfPreviewState | null>(null);

  const openPreview = useCallback((doc: jsPDF, fileName: string, title?: string) => {
    const blobUrl = doc.output("bloburl").toString();
    setPreview((prev) => {
      if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return {
        title: title || fileName,
        fileName: fileName.endsWith(".pdf") ? fileName : `${fileName}.pdf`,
        blobUrl,
      };
    });
  }, []);

  const closePreview = useCallback(() => {
    setPreview((prev) => {
      if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (preview?.blobUrl) URL.revokeObjectURL(preview.blobUrl);
    };
  }, [preview]);

  return { preview, openPreview, closePreview };
}

export function PdfPreviewModal({
  preview,
  onClose,
}: {
  preview: PdfPreviewState | null;
  onClose: () => void;
}) {
  if (!preview) return null;

  const handleDownload = () => {
    const a = document.createElement("a");
    a.href = preview.blobUrl;
    a.download = preview.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="flex h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header with Download at top-right corner */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="h-4 w-4 shrink-0 text-[#123E3C]" />
            <h3 className="truncate text-sm font-semibold text-[#111827] dark:text-slate-100">
              {preview.title}
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button size="sm" onClick={handleDownload}>
              <Download className="h-3.5 w-3.5" /> Download PDF
            </Button>
            <button
              onClick={onClose}
              className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#64748B] hover:bg-slate-100 hover:text-[#111827] dark:border-slate-700 dark:hover:bg-slate-800"
              aria-label="Close PDF preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Embedded PDF Preview */}
        <div className="relative flex-1 bg-slate-100 dark:bg-slate-950">
          <iframe
            src={`${preview.blobUrl}#toolbar=0`}
            title={preview.title}
            className="h-full w-full border-0"
          />
        </div>
      </div>
    </div>
  );
}
