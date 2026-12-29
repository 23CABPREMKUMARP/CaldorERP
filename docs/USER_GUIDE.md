# Caldor ERP — User Guide

## End-to-End Procurement & Inventory Workflow

1. **BOM Management (`/boms`)**
   - Create BOMs manually or import from Excel/CSV.
   - Use **Check Availability** to verify Material Store stock for a target build quantity.
   - Export BOMs to Excel or PDF.

2. **R&D Material Requests (`/material-requests`)**
   - R&D Employees submit material requests for prototypes or projects.
   - R&D Managers approve or reject requests.
   - Material Store Managers issue available stock (atomically deducting inventory and generating PDF Material Issue Notes) or click **Create PR for Shortage** when stock is insufficient.

3. **Purchase Requisitions & Element14 Sourcing (`/purchase-requisitions`, `/procurement/element14`)**
   - Search Element14 by MPN or SKU, compare internal stock vs supplier stock, and click **Add to PR**.
   - Purchase Managers approve PRs and convert them to Purchase Orders (`/purchase-orders`).

4. **Vendor Self-Service Portal (`/vendor-portal`)**
   - Vendors log in to view only their assigned POs, accept/reject orders, submit Delivery Notes with tracking numbers, and upload invoices.

5. **Goods Receipt Note (`/grn`) & Invoices (`/invoices`)**
   - Store Managers record GRNs against POs. Only **accepted** quantities enter available inventory; rejected/damaged quantities are excluded.
   - Accounts/Finance verifies invoices and marks them paid.

6. **OCR Document Processing (`/ocr`)**
   - Upload scanned images or paste text from Invoices, POs, Delivery Notes, or Quotations.
   - Review extracted fields (uncertain values `<80%` confidence are highlighted in amber) and click **Confirm & Save**.
