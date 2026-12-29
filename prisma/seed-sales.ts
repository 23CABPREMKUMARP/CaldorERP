import { PrismaClient, RoleType, CustomerStatus, SalesQuotationStatus, SalesOrderStatus, SalesPaymentStatus, SalesPaymentMethod } from "@prisma/client";

export async function seedSalesAndRoles(prisma: PrismaClient, orgId: string) {
  console.log("Seeding 12-role RBAC & Sales/CRM INR data...");

  // 1. Ensure SALES & MGMT departments exist
  const salesDept = await prisma.department.upsert({
    where: { organizationId_code: { organizationId: orgId, code: "SALES" } },
    update: {},
    create: {
      organizationId: orgId,
      code: "SALES",
      name: "Sales & CRM",
      description: "B2B sales, quotations, order fulfillment, and customer accounts",
    },
  });

  const finDept = await prisma.department.findFirst({
    where: { organizationId: orgId, code: "FIN" },
  });
  const adminDept = await prisma.department.findFirst({
    where: { organizationId: orgId, code: "ADMIN" },
  });
  const rdDept = await prisma.department.findFirst({
    where: { organizationId: orgId, code: "RD-HW" },
  });

  // 2. Upsert all 12 roles
  const extraRoles: { name: RoleType; displayName: string; description: string }[] = [
    { name: "ADMIN", displayName: "Admin", description: "Organization & user administration" },
    { name: "SALES_MANAGER", displayName: "Sales Manager", description: "Approve quotations, sales orders, and manage sales team" },
    { name: "SALES_EXECUTIVE", displayName: "Sales Executive", description: "Manage customers, quotations, and sales orders" },
    { name: "ACCOUNTS_MANAGER", displayName: "Accounts Manager", description: "Approve invoices, credit/debit notes, and GST compliance" },
    { name: "FINANCE_EXECUTIVE", displayName: "Finance Executive", description: "Record payments and reconcile invoices" },
    { name: "MANAGEMENT_VIEWER", displayName: "Management / Viewer", description: "Read-only executive analytics across ERP" },
  ];

  const roleMap: Record<string, string> = {};
  for (const r of extraRoles) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      update: { displayName: r.displayName, description: r.description },
      create: r,
    });
    roleMap[r.name] = role.id;
  }

  // 3. Upsert users for new roles + 1 pending registration
  const newUsers = [
    { clerkUserId: "dev_admin", email: "org.admin@nexuserp.local", fullName: "Kavita Nair", role: "ADMIN" as RoleType, deptId: adminDept?.id, empId: "EMP-102", desig: "Operations Admin" },
    { clerkUserId: "dev_sales_manager", email: "sales.manager@nexuserp.local", fullName: "Rajesh Menon", role: "SALES_MANAGER" as RoleType, deptId: salesDept.id, empId: "EMP-201", desig: "Head of Sales" },
    { clerkUserId: "dev_sales_exec", email: "sales.exec@nexuserp.local", fullName: "Sneha Patel", role: "SALES_EXECUTIVE" as RoleType, deptId: salesDept.id, empId: "EMP-205", desig: "Senior Sales Executive" },
    { clerkUserId: "dev_accounts_mgr", email: "accounts.mgr@nexuserp.local", fullName: "Nikhil Joshi", role: "ACCOUNTS_MANAGER" as RoleType, deptId: finDept?.id, empId: "EMP-301", desig: "Accounts Manager" },
    { clerkUserId: "dev_finance_exec", email: "finance.exec@nexuserp.local", fullName: "Pooja Hegde", role: "FINANCE_EXECUTIVE" as RoleType, deptId: finDept?.id, empId: "EMP-304", desig: "Finance Executive" },
    { clerkUserId: "dev_mgmt_viewer", email: "director@nexuserp.local", fullName: "Aarav Malhotra", role: "MANAGEMENT_VIEWER" as RoleType, deptId: adminDept?.id, empId: "EMP-002", desig: "VP Operations" },
  ];

  const userIds: Record<string, string> = {};
  for (const u of newUsers) {
    const user = await prisma.user.upsert({
      where: { clerkUserId: u.clerkUserId },
      update: {},
      create: {
        clerkUserId: u.clerkUserId,
        organizationId: orgId,
        departmentId: u.deptId ?? salesDept.id,
        roleId: roleMap[u.role],
        email: u.email,
        fullName: u.fullName,
        employeeId: u.empId,
        designation: u.desig,
        approvalStatus: "APPROVED",
      },
    });
    userIds[u.clerkUserId] = user.id;
  }

  // Pending registration for Admin review
  const rdEmpRole = await prisma.role.findUnique({ where: { name: "RD_EMPLOYEE" } });
  if (rdEmpRole) {
    await prisma.user.upsert({
      where: { clerkUserId: "pending_reg_001" },
      update: {},
      create: {
        clerkUserId: "pending_reg_001",
        organizationId: orgId,
        departmentId: rdDept?.id ?? salesDept.id,
        roleId: rdEmpRole.id,
        email: "new.engineer@nexuserp.local",
        fullName: "Karthik Subramanian",
        phone: "+91-98450-11223",
        employeeId: "EMP-412",
        designation: "Embedded Firmware Engineer",
        approvalStatus: "PENDING",
        isActive: false,
      },
    });
  }

  // 4. Sales Executives
  const exec1 = await prisma.salesExecutive.upsert({
    where: { employeeCode: "SE-201" },
    update: {},
    create: {
      organizationId: orgId,
      userId: userIds["dev_sales_manager"],
      employeeCode: "SE-201",
      region: "South India",
      commissionRate: 2.5,
    },
  });

  const exec2 = await prisma.salesExecutive.upsert({
    where: { employeeCode: "SE-205" },
    update: {},
    create: {
      organizationId: orgId,
      userId: userIds["dev_sales_exec"],
      employeeCode: "SE-205",
      region: "West India",
      commissionRate: 2.0,
    },
  });

  // 5. Customers (INR)
  const cust1 = await prisma.customer.upsert({
    where: { customerCode: "CUST-1001" },
    update: {},
    create: {
      organizationId: orgId,
      salesExecutiveId: exec1.id,
      customerCode: "CUST-1001",
      companyName: "MedTech Diagnostics Pvt. Ltd.",
      contactPerson: "Dr. Arvind Kulkarni",
      email: "procurement@medtechdiag.in",
      phone: "+91-80-4123-8899",
      gstin: "29AABCM4521H1Z3",
      pan: "AABCM4521H",
      billingAddress: "14, Bommasandra Industrial Area, Bengaluru, Karnataka 560099",
      shippingAddress: "14, Bommasandra Industrial Area, Bengaluru, Karnataka 560099",
      stateCode: "29",
      category: "Medical OEM",
      status: CustomerStatus.ACTIVE,
      paymentTerms: "Net 30",
      creditLimit: 2500000,
    },
  });

  const cust2 = await prisma.customer.upsert({
    where: { customerCode: "CUST-1002" },
    update: {},
    create: {
      organizationId: orgId,
      salesExecutiveId: exec2.id,
      customerCode: "CUST-1002",
      companyName: "Bharat IoT Systems LLP",
      contactPerson: "Neha Deshpande",
      email: "orders@bharatiot.in",
      phone: "+91-20-6789-4400",
      gstin: "27AAEFB9912K1Z8",
      pan: "AAEFB9912K",
      billingAddress: "Plot 88, Hinjewadi Phase II, Pune, Maharashtra 411057",
      shippingAddress: "Plot 88, Hinjewadi Phase II, Pune, Maharashtra 411057",
      stateCode: "27",
      category: "Industrial IoT",
      status: CustomerStatus.ACTIVE,
      paymentTerms: "50% Advance",
      creditLimit: 1500000,
    },
  });

  // 6. Items lookup
  const mcuItem = await prisma.item.findUnique({ where: { itemCode: "ITM-1001" } });
  const pcbItem = await prisma.item.findUnique({ where: { itemCode: "ITM-1007" } });
  const sensorItem = await prisma.item.findUnique({ where: { itemCode: "ITM-1006" } });

  // 7. Sales Quotation
  const existingQuote = await prisma.salesQuotation.findUnique({ where: { quotationNumber: "SQ-2026-0001" } });
  let quoteId = existingQuote?.id;
  if (!existingQuote && mcuItem && pcbItem) {
    const sq = await prisma.salesQuotation.create({
      data: {
        organizationId: orgId,
        customerId: cust1.id,
        salesExecutiveId: exec1.id,
        quotationNumber: "SQ-2026-0001",
        validityDate: new Date(Date.now() + 15 * 86400000),
        subtotal: 125000,
        gstAmount: 22500,
        totalAmount: 147500,
        currency: "INR",
        status: SalesQuotationStatus.ACCEPTED,
        items: {
          create: [
            {
              itemId: pcbItem.id,
              partNumber: pcbItem.partNumber,
              description: "Infusion Pump 4-Layer Controller PCB Assembly",
              quantity: 25,
              unit: "Nos",
              unitPrice: 3500,
              gstRate: 18,
              totalAmount: 103250,
            },
            {
              itemId: mcuItem.id,
              partNumber: mcuItem.partNumber,
              description: "STM32F407VGT6 Pre-flashed MCU Module",
              quantity: 25,
              unit: "Nos",
              unitPrice: 1500,
              gstRate: 18,
              totalAmount: 44250,
            },
          ],
        },
      },
    });
    quoteId = sq.id;
  }

  // 8. Sales Orders (1 Completed/Invoiced, 1 Pending Approval)
  const existingSo1 = await prisma.salesOrder.findUnique({ where: { orderNumber: "SO-2026-0001" } });
  if (!existingSo1 && pcbItem && sensorItem) {
    const so1 = await prisma.salesOrder.create({
      data: {
        organizationId: orgId,
        customerId: cust1.id,
        salesExecutiveId: exec1.id,
        quotationId: quoteId,
        orderNumber: "SO-2026-0001",
        expectedDeliveryDate: new Date(Date.now() + 4 * 86400000),
        billingAddress: cust1.billingAddress,
        shippingAddress: cust1.shippingAddress,
        paymentTerms: "Net 30",
        subtotal: 240000,
        gstAmount: 43200,
        totalAmount: 283200,
        currency: "INR",
        status: SalesOrderStatus.DELIVERED,
        items: {
          create: [
            {
              itemId: pcbItem.id,
              partNumber: pcbItem.partNumber,
              description: pcbItem.name,
              orderedQty: 20,
              dispatchedQty: 20,
              unit: "Nos",
              unitPrice: 12000,
              costPrice: 7500,
              gstRate: 18,
              totalAmount: 283200,
            },
          ],
        },
        events: {
          create: [
            { eventType: "CREATED", description: "Sales Order created from SQ-2026-0001", actorName: "Rajesh Menon" },
            { eventType: "DELIVERED", description: "Delivered to MedTech Diagnostics Bengaluru", actorName: "Ramesh Kulkarni" },
          ],
        },
      },
    });

    // Invoice + Partial Payment for SO-2026-0001 (Intrastate Karnataka: CGST 9% + SGST 9%)
    const inv1 = await prisma.salesInvoice.create({
      data: {
        organizationId: orgId,
        customerId: cust1.id,
        salesOrderId: so1.id,
        invoiceNumber: "SINV-2026-0001",
        dueDate: new Date(Date.now() + 25 * 86400000),
        taxableValue: 240000,
        cgstAmount: 21600,
        sgstAmount: 21600,
        igstAmount: 0,
        totalAmount: 283200,
        paidAmount: 150000,
        currency: "INR",
        paymentStatus: SalesPaymentStatus.PARTIALLY_PAID,
        isInterstate: false,
        items: {
          create: [
            {
              itemId: pcbItem.id,
              partNumber: pcbItem.partNumber,
              description: pcbItem.name,
              quantity: 20,
              unitPrice: 12000,
              taxableValue: 240000,
              gstRate: 18,
              cgstAmount: 21600,
              sgstAmount: 21600,
              igstAmount: 0,
              totalAmount: 283200,
            },
          ],
        },
      },
    });

    await prisma.salesPayment.create({
      data: {
        salesInvoiceId: inv1.id,
        receiptNumber: "RCPT-2026-0001",
        amount: 150000,
        paymentMethod: SalesPaymentMethod.NEFT,
        transactionRef: "HDFC0004928172",
        recordedBy: "Nikhil Joshi",
      },
    });
  }

  const existingSo2 = await prisma.salesOrder.findUnique({ where: { orderNumber: "SO-2026-0002" } });
  if (!existingSo2 && sensorItem) {
    await prisma.salesOrder.create({
      data: {
        organizationId: orgId,
        customerId: cust2.id,
        salesExecutiveId: exec2.id,
        orderNumber: "SO-2026-0002",
        expectedDeliveryDate: new Date(Date.now() + 7 * 86400000),
        billingAddress: cust2.billingAddress,
        shippingAddress: cust2.shippingAddress,
        paymentTerms: "50% Advance",
        subtotal: 45000,
        gstAmount: 8100,
        totalAmount: 53100,
        currency: "INR",
        status: SalesOrderStatus.PENDING_APPROVAL,
        items: {
          create: [
            {
              itemId: sensorItem.id,
              partNumber: sensorItem.partNumber,
              description: sensorItem.name,
              orderedQty: 30,
              unit: "Nos",
              unitPrice: 1500,
              costPrice: 850,
              gstRate: 18,
              totalAmount: 53100,
            },
          ],
        },
        events: {
          create: [{ eventType: "CREATED", description: "Sales Order submitted by Sneha Patel", actorName: "Sneha Patel" }],
        },
      },
    });
  }

  console.log("12-role RBAC & Sales/CRM INR seed complete.");
}
