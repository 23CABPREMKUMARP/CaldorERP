# Caldor ERP — Administrator Configuration Guide

## 1. Role-Based Access Control (RBAC)
All permissions are enforced server-side in `src/lib/auth.ts`:
- **SUPER_ADMIN**: Full access, user role management (`/admin`), external API logs, OpenAPI spec (`/api/docs`).
- **RD_EMPLOYEE**: View BOMs, create R&D Material Requests, upload technical docs, run OCR.
- **RD_MANAGER**: Approve/reject R&D Material Requests and BOM revisions.
- **STORE_MANAGER**: Manage inventory, execute stock adjustments/transfers, issue materials, record GRNs.
- **PURCHASE_MANAGER**: Approve Purchase Requisitions, create Purchase Orders, manage Vendors, search Element14.
- **ACCOUNTS_FINANCE**: Verify vendor invoices and record payment references.
- **VENDOR**: Isolated access to `/vendor-portal` for assigned POs, acknowledgements, delivery notes, and invoices.

## 2. Element14 / Farnell API Configuration
- Set `ELEMENT14_API_KEY` (24-char partner key) and `ELEMENT14_STORE_ID` (e.g., `in.element14.com`, `uk.farnell.com`).
- Requests are routed exclusively through `/api/integrations/element14/search` on the server; API keys are never exposed to the browser.
- If `ELEMENT14_API_KEY` is omitted, the adapter runs in **Simulated Mode** and logs `isSimulated: true` in `external_api_logs`.

## 3. Audit Trail & Idempotency
- Critical mutations write to `audit_logs` via `recordAuditLog()`.
- `POST /api/v1/inventory/transactions`, `POST /api/v1/purchase-orders`, and `POST /api/v1/inventory/grn` support the `Idempotency-Key` header to prevent duplicate transactions.
