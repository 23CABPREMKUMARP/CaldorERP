import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

interface AuditInput {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  prevValue?: unknown;
  newValue?: unknown;
  ipAddress?: string | null;
}

export async function recordAuditLog(input: AuditInput) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: input.userId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        prevValue: input.prevValue ? (input.prevValue as Prisma.InputJsonValue) : Prisma.JsonNull,
        newValue: input.newValue ? (input.newValue as Prisma.InputJsonValue) : Prisma.JsonNull,
        ipAddress: input.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.error("Failed to write audit log:", err);
  }
}
