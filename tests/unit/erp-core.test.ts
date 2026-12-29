import { describe, it, expect } from "vitest";
import { computeNewBalance, InsufficientStockError } from "@/lib/inventory-service";
import { hasPermission, assertVendorScope, isConfiguredAdminEmail, AuthError, AuthenticatedUser } from "@/lib/auth";
import { normalizeElement14Payload } from "@/lib/element14";
import { extractStructuredFields } from "@/lib/ocr-parser";
import { calculateIndianGst } from "@/lib/gst";

describe("Inventory Calculation Invariants", () => {
  it("prevents stock from becoming negative", () => {
    expect(() => computeNewBalance(10, -15)).toThrow(InsufficientStockError);
    expect(() => computeNewBalance(0, -1)).toThrow(InsufficientStockError);
  });

  it("computes accurate positive and partial deductions", () => {
    expect(computeNewBalance(15, 50)).toBe(65);
    expect(computeNewBalance(15, -10)).toBe(5);
    expect(computeNewBalance(15, -15)).toBe(0);
  });
});

describe("RBAC, ADMIN_EMAIL & Vendor Isolation", () => {
  it("allows RD_EMPLOYEE to send requests only, and restricts approve/issue to Admin and Super Admin", () => {
    expect(hasPermission("RD_EMPLOYEE", "mr:create")).toBe(true);
    expect(hasPermission("RD_EMPLOYEE", "mr:read")).toBe(true);
    expect(hasPermission("RD_EMPLOYEE", "mr:approve")).toBe(false);
    expect(hasPermission("RD_EMPLOYEE", "mr:issue")).toBe(false);
    expect(hasPermission("RD_MANAGER", "mr:approve")).toBe(false);
    expect(hasPermission("STORE_MANAGER", "mr:issue")).toBe(false);
    expect(hasPermission("VENDOR", "mr:issue")).toBe(false);
    expect(hasPermission("ADMIN", "mr:approve")).toBe(true);
    expect(hasPermission("ADMIN", "mr:issue")).toBe(true);
    expect(hasPermission("SUPER_ADMIN", "mr:issue")).toBe(true);
  });

  it("blocks a vendor from accessing another vendor's PO", () => {
    const vendorUser: AuthenticatedUser = {
      id: "u1",
      clerkUserId: "dev_vendor",
      organizationId: "org1",
      departmentId: null,
      vendorId: "vendor-A",
      email: "a@vendor.com",
      fullName: "Vendor A",
      employeeId: "EMP-900",
      role: "VENDOR",
      approvalStatus: "APPROVED",
    };

    expect(() => assertVendorScope(vendorUser, "vendor-A")).not.toThrow();
    expect(() => assertVendorScope(vendorUser, "vendor-B")).toThrow(AuthError);
  });

  it("enforces 12-role Sales & Accounts permissions", () => {
    expect(hasPermission("SALES_EXECUTIVE", "sales_orders:approve")).toBe(false);
    expect(hasPermission("SALES_MANAGER", "sales_orders:approve")).toBe(true);
    expect(hasPermission("SALES_EXECUTIVE", "po:create")).toBe(false);
    expect(hasPermission("FINANCE_EXECUTIVE", "sales_payments:create")).toBe(true);
    expect(hasPermission("MANAGEMENT_VIEWER", "sales:read")).toBe(true);
    expect(hasPermission("MANAGEMENT_VIEWER", "sales:create")).toBe(false);
  });

  it("validates ADMIN_EMAIL strictly on the server and enforces new employee roles", () => {
    process.env.ADMIN_EMAIL = "premkumarperumal232@gmail.com";
    expect(isConfiguredAdminEmail("premkumarperumal232@gmail.com")).toBe(true);
    expect(isConfiguredAdminEmail("PREMKUMARPERUMAL232@GMAIL.COM")).toBe(true);
    expect(isConfiguredAdminEmail("random.employee@company.com")).toBe(false);

    expect(hasPermission("EMPLOYEE", "mr:create")).toBe(false);
    expect(hasPermission("SALES_EMPLOYEE", "mr:create")).toBe(false);
    expect(hasPermission("SALES_EMPLOYEE", "sales_orders:create")).toBe(true);
    expect(hasPermission("PURCHASE_EMPLOYEE", "po:create")).toBe(true);
    expect(hasPermission("INVENTORY_MANAGER", "inventory:reconcile")).toBe(true);
    expect(hasPermission("DELIVERY_EMPLOYEE", "sales_deliveries:create")).toBe(true);
    expect(hasPermission("VIEWER", "sales:create")).toBe(false);
  });
});

describe("Indian GST Calculation", () => {
  it("computes CGST + SGST for intrastate and IGST for interstate", () => {
    const intra = calculateIndianGst(100000, 18, "29", "29");
    expect(intra.isInterstate).toBe(false);
    expect(intra.cgstAmount).toBe(9000);
    expect(intra.sgstAmount).toBe(9000);
    expect(intra.igstAmount).toBe(0);
    expect(intra.totalAmount).toBe(118000);

    const inter = calculateIndianGst(100000, 18, "29", "27");
    expect(inter.isInterstate).toBe(true);
    expect(inter.cgstAmount).toBe(0);
    expect(inter.sgstAmount).toBe(0);
    expect(inter.igstAmount).toBe(18000);
    expect(inter.totalAmount).toBe(118000);
  });
});

describe("Element14 API Payload Normalization (Mocked)", () => {
  it("normalizes Farnell/Element14 v1.5 JSON response", () => {
    const mockApiResponse = {
      manufacturerPartNumberSearchReturn: {
        products: [
          {
            sku: "2064363",
            translatedManufacturerPartNumber: "STM32F407VGT6",
            brandName: "STMicroelectronics",
            displayName: "MCU, 32BIT, CORTEX-M4, 168MHZ, LQFP-100",
            stock: { level: 920, leastLeadTime: 48 },
            translatedMinimumOrderQuality: 1,
            rohsStatusCode: "Compliant",
            prices: [
              { from: 1, to: 9, cost: 9.45 },
              { from: 10, to: 99, cost: 8.95 },
            ],
          },
        ],
      },
    };

    const normalized = normalizeElement14Payload(mockApiResponse, "in.element14.com");
    expect(normalized).toHaveLength(1);
    expect(normalized[0].sku).toBe("2064363");
    expect(normalized[0].mpn).toBe("STM32F407VGT6");
    expect(normalized[0].stock).toBe(920);
    expect(normalized[0].unitPrice).toBe(9.45);
    expect(normalized[0].leadTimeDays).toBe(2);
    expect(normalized[0].isSimulated).toBe(false);
  });
});

describe("OCR Document Classification & Extraction", () => {
  it("extracts invoice fields with confidence scores", () => {
    const sample = `
      TAX INVOICE #INV-2026-884
      Vendor: element14 Electronics
      GSTIN: 29AAACE4321D1Z2
      PO Reference: PO-2026-0001
      Date: 2026-12-28
      Total: $582.55
    `;

    const res = extractStructuredFields(sample);
    expect(res.docType).toBe("INVOICE");
    expect(res.fields.invoiceNumber).toBe("INV-2026-884");
    expect(res.fields.poNumber).toBe("PO-2026-0001");
    expect(res.fields.gstin).toBe("29AAACE4321D1Z2");
    expect(res.fields.totalAmount).toBe(582.55);
    expect(res.confidenceScores.poNumber).toBeGreaterThan(0.8);
  });
});
