import { NextResponse } from "next/server";

export async function GET() {
  const spec = {
    openapi: "3.0.3",
    info: {
      title: "Caldor ERP Procurement, BOM & Inventory REST API",
      version: "1.0.0",
      description:
        "Enterprise ERP API for Purchase Requisitions, Purchase Orders, Vendor Portal, GRN, Inventory Transactions, and Element14 Integration.",
    },
    servers: [{ url: "/api" }],
    paths: {
      "/v1/inventory": {
        get: { summary: "List item master & warehouse stock levels" },
        post: { summary: "Create new inventory item (Store/Purchase Manager)" },
      },
      "/v1/inventory/transactions": {
        get: { summary: "Fetch immutable inventory transaction ledger" },
        post: { summary: "Execute stock inward/outward/transfer (supports Idempotency-Key)" },
      },
      "/v1/inventory/grn": {
        get: { summary: "List GRNs and open Purchase Orders" },
        post: { summary: "Record Goods Receipt Note; adds acceptedQty to inventory" },
      },
      "/v1/purchase-requisitions": {
        get: { summary: "List purchase requisitions" },
        post: { summary: "Create purchase requisition" },
      },
      "/v1/purchase-orders": {
        get: { summary: "List purchase orders (vendor-scoped for VENDOR role)" },
        post: { summary: "Convert approved PR to Purchase Order (supports Idempotency-Key)" },
      },
      "/v1/purchase-orders/{id}": {
        get: { summary: "Get Purchase Order detail with events, DNs, GRNs, Invoices" },
      },
      "/v1/purchase-orders/{id}/status": {
        patch: { summary: "Update Purchase Order status with audit trail" },
      },
      "/v1/vendors/orders/{id}/acknowledge": {
        post: { summary: "Vendor accepts or rejects a Purchase Order" },
      },
      "/v1/vendors/orders/{id}/delivery-update": {
        post: { summary: "Vendor submits Delivery Note and tracking number" },
      },
      "/integrations/element14/search": {
        get: { summary: "Search Element14 / Farnell catalog and compare internal stock" },
      },
      "/cron/stock-monitor": {
        get: { summary: "Scheduled stock monitor job (requires CRON_SECRET Bearer token)" },
      },
    },
  };

  return NextResponse.json(spec);
}
