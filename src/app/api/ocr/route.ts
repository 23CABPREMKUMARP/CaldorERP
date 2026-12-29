import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { extractStructuredFields } from "@/lib/ocr-parser";
import { recordAuditLog } from "@/lib/audit";

const confirmSchema = z.object({
  jobId: z.string().min(1),
  confirmedData: z.record(z.string(), z.unknown()),
});

export async function GET() {
  try {
    const user = await requireAuth();
    const jobs = await prisma.ocrJob.findMany({
      where: { uploadedById: user.id },
      orderBy: { createdAt: "desc" },
      take: 25,
    });
    return NextResponse.json({ jobs });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "PURCHASE_MANAGER",
      "STORE_MANAGER",
      "ACCOUNTS_FINANCE",
      "RD_EMPLOYEE",
    ]);

    const contentType = req.headers.get("content-type") || "";
    let fileName = "pasted-document.txt";
    let mimeType = "text/plain";
    let rawText = "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      const textOverride = formData.get("rawText") as string | null;

      if (file) {
        fileName = file.name;
        mimeType = file.type || "application/octet-stream";
        const maxBytes = Number(process.env.MAX_UPLOAD_SIZE_MB || 15) * 1024 * 1024;
        if (file.size > maxBytes) {
          return NextResponse.json({ error: "File exceeds maximum upload size" }, { status: 400 });
        }

        if (mimeType.startsWith("image/")) {
          const { createWorker } = await import("tesseract.js");
          const worker = await createWorker("eng");
          const buffer = Buffer.from(await file.arrayBuffer());
          const { data } = await worker.recognize(buffer);
          rawText = data.text;
          await worker.terminate();
        } else {
          rawText = await file.text();
        }
      } else if (textOverride) {
        rawText = textOverride;
      }
    } else {
      const body = await req.json();
      fileName = body.fileName || fileName;
      rawText = body.rawText || "";
    }

    if (!rawText.trim()) {
      return NextResponse.json({ error: "No extractable text found in document" }, { status: 400 });
    }

    const parsed = extractStructuredFields(rawText);

    const job = await prisma.ocrJob.create({
      data: {
        uploadedById: user.id,
        fileName,
        mimeType,
        detectedDocType: parsed.docType,
        status: "NEEDS_REVIEW",
        rawText: rawText.slice(0, 10000),
        extractedFields: parsed.fields as object,
        confidenceScores: parsed.confidenceScores as object,
      },
    });

    await prisma.notification.create({
      data: {
        userId: user.id,
        eventType: "OCR_COMPLETED",
        title: `OCR Ready for Review: ${fileName}`,
        message: `Detected ${parsed.docType}. Please verify extracted fields before saving.`,
        severity: "INFO",
        entityUrl: "/ocr",
      },
    });

    return NextResponse.json({ job }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = await parseBody(req, confirmSchema);

    const job = await prisma.ocrJob.update({
      where: { id: body.jobId },
      data: {
        confirmedData: body.confirmedData as object,
        status: "CONFIRMED",
        confirmedAt: new Date(),
      },
    });

    await recordAuditLog({
      userId: user.id,
      action: "OCR_HUMAN_CONFIRMED",
      entityType: "OcrJob",
      entityId: job.id,
      newValue: body.confirmedData,
    });

    return NextResponse.json({ job });
  } catch (err) {
    return handleApiError(err);
  }
}
