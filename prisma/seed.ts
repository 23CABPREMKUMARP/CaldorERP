import { PrismaClient, RoleType, VendorStatus, BomStatus, MaterialRequestStatus, PriorityLevel, PrStatus, PoStatus, InventoryTxType, NotificationSeverity } from "@prisma/client";
import { seedSalesAndRoles } from "./seed-sales";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Caldor ERP development & demonstration database...");

  // 1. Organization
  const org = await prisma.organization.upsert({
    where: { code: "NEXUS-HQ" },
    update: {},
    create: {
      name: "Caldor Engineering Pvt. Ltd.",
      code: "NEXUS-HQ",
      gstin: "29AABCN1234F1Z5",
      address: "Plot 42, Electronic City Phase II, Bengaluru 560100",
      currency: "USD",
    },
  });

  // 2. Departments
  const deptData = [
    { code: "RD-HW", name: "R&D Hardware", description: "Embedded hardware and medical device prototyping" },
    { code: "STORE", name: "Material Store", description: "Central warehouse, receiving, and kitting" },
    { code: "PROC", name: "Procurement", description: "Strategic sourcing and vendor management" },
    { code: "FIN", name: "Accounts & Finance", description: "Invoice verification and vendor payments" },
    { code: "ADMIN", name: "Operations & IT", description: "Enterprise administration" },
  ];

  const departments: Record<string, string> = {};
  for (const d of deptData) {
    const dept = await prisma.department.upsert({
      where: { organizationId_code: { organizationId: org.id, code: d.code } },
      update: {},
      create: { organizationId: org.id, ...d },
    });
    departments[d.code] = dept.id;
  }

  // 3. Roles & Permissions
  const roleDefs: { name: RoleType; displayName: string; description: string }[] = [
    { name: "SUPER_ADMIN", displayName: "Super Admin", description: "Full system access and configuration" },
    { name: "RD_EMPLOYEE", displayName: "R&D Employee", description: "View BOMs and create material requests" },
    { name: "RD_MANAGER", displayName: "R&D Manager", description: "Approve R&D material requests and BOM revisions" },
    { name: "STORE_MANAGER", displayName: "Material Store Manager", description: "Manage inventory, issue materials, create GRNs" },
    { name: "PURCHASE_MANAGER", displayName: "Purchase Manager", description: "Manage PRs, POs, vendors, and Element14 sourcing" },
    { name: "ACCOUNTS_FINANCE", displayName: "Accounts / Finance", description: "Verify invoices and manage payment records" },
    { name: "VENDOR", displayName: "Vendor", description: "External supplier portal access" },
  ];

  const roles: Record<RoleType, string> = {} as Record<RoleType, string>;
  for (const r of roleDefs) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      update: { displayName: r.displayName, description: r.description },
      create: r,
    });
    roles[r.name] = role.id;
  }

  // 4. Vendors
  const vElement14 = await prisma.vendor.upsert({
    where: { code: "VND-E14" },
    update: {},
    create: {
      organizationId: org.id,
      code: "VND-E14",
      companyName: "element14 / Farnell Electronics",
      gstin: "29AAACE4321D1Z2",
      pan: "AAACE4321D",
      contactPerson: "Arjun Mehta",
      email: "orders@element14-partner.example.com",
      phone: "+91-80-4000-1414",
      registeredAddress: "D Block, 11th Floor, IBC Knowledge Park, Bengaluru 560029",
      productCategories: ["Microcontrollers", "Passive Components", "Connectors", "Sensors & RF"],
      status: VendorStatus.APPROVED,
      rating: 4.9,
      onTimeRate: 98.2,
    },
  });

  const vMouser = await prisma.vendor.upsert({
    where: { code: "VND-MOU" },
    update: {},
    create: {
      organizationId: org.id,
      code: "VND-MOU",
      companyName: "Mouser Electronics India",
      gstin: "29AABCM9876K1Z1",
      pan: "AABCM9876K",
      contactPerson: "Priya Nair",
      email: "vendor@mouser-partner.example.com",
      phone: "+91-80-4265-0000",
      registeredAddress: "Esquire Center, MG Road, Bengaluru 560001",
      productCategories: ["Microcontrollers", "Power Management", "Passive Components"],
      status: VendorStatus.APPROVED,
      rating: 4.8,
      onTimeRate: 96.5,
    },
  });

  const vApex = await prisma.vendor.upsert({
    where: { code: "VND-APX" },
    update: {},
    create: {
      organizationId: org.id,
      code: "VND-APX",
      companyName: "Apex Precision Circuits Pvt. Ltd.",
      gstin: "29AADCA5512M1Z9",
      pan: "AADCA5512M",
      contactPerson: "Karthik Rao",
      email: "sales@apexcircuits.example.com",
      phone: "+91-80-2852-7788",
      registeredAddress: "Peenya Industrial Area Phase III, Bengaluru 560058",
      productCategories: ["PCB & Mechanical", "Connectors"],
      status: VendorStatus.APPROVED,
      rating: 4.6,
      onTimeRate: 93.0,
    },
  });

  await prisma.vendor.upsert({
    where: { code: "VND-NEW" },
    update: {},
    create: {
      organizationId: org.id,
      code: "VND-NEW",
      companyName: "Nova Semiconductor Distributors",
      gstin: "27AAACN7721Q1Z4",
      pan: "AAACN7721Q",
      contactPerson: "Rohan Deshmukh",
      email: "onboarding@novasemi.example.com",
      phone: "+91-22-6671-9000",
      registeredAddress: "MIDC Andheri East, Mumbai 400093",
      productCategories: ["Microcontrollers", "Sensors & RF"],
      status: VendorStatus.PENDING_APPROVAL,
      rating: 4.0,
      onTimeRate: 90.0,
    },
  });

  // 5. Users (mapped to dev bypass & Clerk-ready IDs)
  const userDefs = [
    { clerkUserId: "dev_super_admin", email: "premkumarperumal232@gmail.com", fullName: "Prem Kumar", role: "SUPER_ADMIN" as RoleType, dept: "ADMIN" },
    { clerkUserId: "dev_rd_employee", email: "rd.engineer@nexuserp.local", fullName: "Ananya Iyer", role: "RD_EMPLOYEE" as RoleType, dept: "RD-HW" },
    { clerkUserId: "dev_rd_manager", email: "rd.manager@nexuserp.local", fullName: "Dr. Siddharth Verma", role: "RD_MANAGER" as RoleType, dept: "RD-HW" },
    { clerkUserId: "dev_store_manager", email: "store.manager@nexuserp.local", fullName: "Ramesh Kulkarni", role: "STORE_MANAGER" as RoleType, dept: "STORE" },
    { clerkUserId: "dev_purchase_manager", email: "purchase.manager@nexuserp.local", fullName: "Meera Krishnan", role: "PURCHASE_MANAGER" as RoleType, dept: "PROC" },
    { clerkUserId: "dev_accounts", email: "finance@nexuserp.local", fullName: "Nikhil Joshi", role: "ACCOUNTS_FINANCE" as RoleType, dept: "FIN" },
    { clerkUserId: "dev_vendor", email: "vendor@element14-partner.example.com", fullName: "Arjun Mehta (element14)", role: "VENDOR" as RoleType, dept: "PROC", vendorId: vElement14.id },
  ];

  const users: Record<string, string> = {};
  for (const u of userDefs) {
    const user = await prisma.user.upsert({
      where: { clerkUserId: u.clerkUserId },
      update: {},
      create: {
        clerkUserId: u.clerkUserId,
        organizationId: org.id,
        departmentId: departments[u.dept],
        roleId: roles[u.role],
        vendorId: u.vendorId ?? null,
        email: u.email,
        fullName: u.fullName,
      },
    });
    users[u.clerkUserId] = user.id;
    await prisma.notificationPreference.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id },
    });
  }

  // 6. Categories & Manufacturers
  const catNames = [
    { code: "MCU", name: "Microcontrollers" },
    { code: "PAS", name: "Passive Components" },
    { code: "CON", name: "Connectors" },
    { code: "PWR", name: "Power Management" },
    { code: "SEN", name: "Sensors & RF" },
    { code: "PCB", name: "PCB & Mechanical" },
  ];
  const categories: Record<string, string> = {};
  for (const c of catNames) {
    const cat = await prisma.itemCategory.upsert({ where: { code: c.code }, update: {}, create: c });
    categories[c.code] = cat.id;
  }

  const mfgNames = ["STMicroelectronics", "Yageo", "Murata", "Molex", "Texas Instruments", "Bosch Sensortec"];
  const mfgs: Record<string, string> = {};
  for (const m of mfgNames) {
    const mfg = await prisma.manufacturer.upsert({ where: { name: m }, update: {}, create: { name: m } });
    mfgs[m] = mfg.id;
  }

  // 7. Warehouses & Locations
  const whMain = await prisma.warehouse.upsert({
    where: { code: "WH-MAIN" },
    update: {},
    create: {
      organizationId: org.id,
      code: "WH-MAIN",
      name: "Main Electronics Store",
      address: "Ground Floor, Building A, Electronic City",
      isDefault: true,
    },
  });

  const whRd = await prisma.warehouse.upsert({
    where: { code: "WH-RD" },
    update: {},
    create: {
      organizationId: org.id,
      code: "WH-RD",
      name: "R&D Prototype Lab Store",
      address: "2nd Floor, R&D Wing",
      isDefault: false,
    },
  });

  const locA1 = await prisma.warehouseLocation.upsert({
    where: { warehouseId_rack_shelf_bin: { warehouseId: whMain.id, rack: "R1", shelf: "S2", bin: "B04" } },
    update: {},
    create: { warehouseId: whMain.id, rack: "R1", shelf: "S2", bin: "B04", zone: "ESD-Safe" },
  });

  const locB2 = await prisma.warehouseLocation.upsert({
    where: { warehouseId_rack_shelf_bin: { warehouseId: whMain.id, rack: "R2", shelf: "S1", bin: "B11" } },
    update: {},
    create: { warehouseId: whMain.id, rack: "R2", shelf: "S1", bin: "B11", zone: "Passives" },
  });

  // 8. Items & Inventory (including Low Stock & Out of Stock items)
  const itemDefs = [
    {
      itemCode: "ITM-1001", partNumber: "MCU-STM32F407", mpn: "STM32F407VGT6",
      name: "STM32F407VGT6 ARM Cortex-M4 MCU", description: "32-bit MCU, 1MB Flash, 168MHz, LQFP-100",
      cat: "MCU", mfg: "STMicroelectronics", vendor: vElement14.id, unit: "Nos",
      minStock: 20, maxStock: 200, reorderLevel: 25, price: 9.45, qty: 15, // LOW STOCK!
      e14Sku: "2064363", batchTracked: true,
    },
    {
      itemCode: "ITM-1002", partNumber: "RES-0603-10K", mpn: "RC0603FR-0710KL",
      name: "10kΩ 0603 1% SMD Resistor", description: "Thick Film Resistor 10kOhm 0.1W 1% 0603",
      cat: "PAS", mfg: "Yageo", vendor: vElement14.id, unit: "Nos",
      minStock: 500, maxStock: 10000, reorderLevel: 1000, price: 0.012, qty: 4200,
      e14Sku: "9233482", batchTracked: false,
    },
    {
      itemCode: "ITM-1003", partNumber: "CAP-0603-100N", mpn: "GRM188R71H104KA93D",
      name: "100nF 50V X7R 0603 MLCC Capacitor", description: "Multilayer Ceramic Capacitor 0.1uF 50V X7R",
      cat: "PAS", mfg: "Murata", vendor: vMouser.id, unit: "Nos",
      minStock: 500, maxStock: 10000, reorderLevel: 1000, price: 0.018, qty: 3500,
      e14Sku: "1845735", batchTracked: false,
    },
    {
      itemCode: "ITM-1004", partNumber: "CON-MOL-4P", mpn: "53261-0471",
      name: "Molex PicoBlade 4-Pin SMD Header", description: "1.25mm Pitch Right Angle SMD PCB Header 4-pos",
      cat: "CON", mfg: "Molex", vendor: vElement14.id, unit: "Nos",
      minStock: 50, maxStock: 500, reorderLevel: 75, price: 0.62, qty: 32, // LOW STOCK!
      e14Sku: "1831234", batchTracked: false,
    },
    {
      itemCode: "ITM-1005", partNumber: "PWR-TI-LM2596", mpn: "LM2596S-5.0/NOPB",
      name: "TI LM2596S-5.0 Step-Down Buck Regulator", description: "3A 5V Fixed Step-Down Voltage Regulator TO-263",
      cat: "PWR", mfg: "Texas Instruments", vendor: vMouser.id, unit: "Nos",
      minStock: 25, maxStock: 300, reorderLevel: 40, price: 2.85, qty: 0, // OUT OF STOCK!
      e14Sku: "1469170", batchTracked: true,
    },
    {
      itemCode: "ITM-1006", partNumber: "SEN-BME280", mpn: "BME280",
      name: "Bosch BME280 Environmental Sensor", description: "Digital Humidity, Pressure & Temperature Sensor LGA-8",
      cat: "SEN", mfg: "Bosch Sensortec", vendor: vElement14.id, unit: "Nos",
      minStock: 15, maxStock: 150, reorderLevel: 25, price: 4.10, qty: 64,
      e14Sku: "2492107", batchTracked: true,
    },
    {
      itemCode: "ITM-1007", partNumber: "PCB-INF-V21", mpn: "NX-PUMP-PCB-V21",
      name: "Infusion Pump 4-Layer Controller PCB", description: "ENIG Gold Finish 4-Layer FR4 Bare Board",
      cat: "PCB", mfg: "STMicroelectronics", vendor: vApex.id, unit: "Nos",
      minStock: 10, maxStock: 100, reorderLevel: 15, price: 14.50, qty: 28,
      e14Sku: null, batchTracked: true,
    },
  ];

  const items: Record<string, { id: string; price: number }> = {};
  for (const it of itemDefs) {
    const item = await prisma.item.upsert({
      where: { itemCode: it.itemCode },
      update: {},
      create: {
        organizationId: org.id,
        categoryId: categories[it.cat],
        manufacturerId: mfgs[it.mfg],
        preferredVendorId: it.vendor,
        itemCode: it.itemCode,
        partNumber: it.partNumber,
        mpn: it.mpn,
        name: it.name,
        description: it.description,
        unit: it.unit,
        minStock: it.minStock,
        maxStock: it.maxStock,
        reorderLevel: it.reorderLevel,
        standardPrice: it.price,
        averageCost: it.price,
        element14Sku: it.e14Sku,
        element14Url: it.e14Sku ? `https://in.element14.com/p/${it.e14Sku}` : null,
        batchTracked: it.batchTracked,
        qrCodeData: JSON.stringify({ code: it.itemCode, mpn: it.mpn }),
      },
    });
    items[it.itemCode] = { id: item.id, price: it.price };

    const existingInv = await prisma.inventory.findUnique({
      where: { itemId_warehouseId_batchNumber: { itemId: item.id, warehouseId: whMain.id, batchNumber: "BATCH-2026-01" } },
    });
    if (!existingInv) {
      await prisma.inventory.create({
        data: {
          itemId: item.id,
          warehouseId: whMain.id,
          locationId: it.cat === "PAS" ? locB2.id : locA1.id,
          availableQty: it.qty,
          reservedQty: 0,
          batchNumber: "BATCH-2026-01",
          dateCode: "2026W48",
        },
      });
      if (it.qty > 0) {
        await prisma.inventoryTransaction.create({
          data: {
            itemId: item.id,
            warehouseId: whMain.id,
            userId: users["dev_store_manager"],
            txType: InventoryTxType.STOCK_INWARD,
            quantity: it.qty,
            balanceBefore: 0,
            balanceAfter: it.qty,
            unitCost: it.price,
            batchNumber: "BATCH-2026-01",
            referenceType: "OPENING_STOCK",
            referenceId: "SEED-2026",
            remarks: "Initial opening stock",
          },
        });
      }
    }
  }

  // 9. BOMs
  const existingBom = await prisma.bom.findUnique({ where: { bomNumber: "BOM-MED-001" } });
  let bom1Id = existingBom?.id;
  if (!existingBom) {
    const bom1 = await prisma.bom.create({
      data: {
        organizationId: org.id,
        bomNumber: "BOM-MED-001",
        productName: "Smart Infusion Pump Controller v2.1",
        projectCode: "PRJ-MED-2026",
        description: "Main control board assembly for precision medical infusion pump",
        activeRevision: "Rev B",
        status: BomStatus.APPROVED,
        totalEstCost: 27.64,
        revisions: {
          create: {
            revisionCode: "Rev B",
            changeSummary: "Updated MCU to STM32F407VGT6 and added BME280 pressure sensor",
            status: BomStatus.APPROVED,
            approvedById: users["dev_rd_manager"],
            approvedAt: new Date(),
            items: {
              create: [
                {
                  itemId: items["ITM-1001"].id,
                  preferredVendorId: vElement14.id,
                  partNumber: "MCU-STM32F407",
                  mpn: "STM32F407VGT6",
                  manufacturerName: "STMicroelectronics",
                  description: "STM32F407VGT6 ARM Cortex-M4 MCU",
                  category: "Microcontrollers",
                  referenceDesignator: "U1",
                  quantity: 1,
                  unit: "Nos",
                  unitCost: 9.45,
                  totalCost: 9.45,
                },
                {
                  itemId: items["ITM-1002"].id,
                  preferredVendorId: vElement14.id,
                  partNumber: "RES-0603-10K",
                  mpn: "RC0603FR-0710KL",
                  manufacturerName: "Yageo",
                  description: "10kΩ 0603 1% SMD Resistor",
                  category: "Passive Components",
                  referenceDesignator: "R1-R20",
                  quantity: 20,
                  unit: "Nos",
                  unitCost: 0.012,
                  totalCost: 0.24,
                },
                {
                  itemId: items["ITM-1003"].id,
                  preferredVendorId: vMouser.id,
                  partNumber: "CAP-0603-100N",
                  mpn: "GRM188R71H104KA93D",
                  manufacturerName: "Murata",
                  description: "100nF 50V X7R 0603 MLCC Capacitor",
                  category: "Passive Components",
                  referenceDesignator: "C1-C10",
                  quantity: 10,
                  unit: "Nos",
                  unitCost: 0.018,
                  totalCost: 0.18,
                },
                {
                  itemId: items["ITM-1004"].id,
                  preferredVendorId: vElement14.id,
                  partNumber: "CON-MOL-4P",
                  mpn: "53261-0471",
                  manufacturerName: "Molex",
                  description: "Molex PicoBlade 4-Pin SMD Header",
                  category: "Connectors",
                  referenceDesignator: "J1, J2",
                  quantity: 2,
                  unit: "Nos",
                  unitCost: 0.62,
                  totalCost: 1.24,
                },
                {
                  itemId: items["ITM-1005"].id,
                  preferredVendorId: vMouser.id,
                  partNumber: "PWR-TI-LM2596",
                  mpn: "LM2596S-5.0/NOPB",
                  manufacturerName: "Texas Instruments",
                  description: "TI LM2596S-5.0 Step-Down Buck Regulator",
                  category: "Power Management",
                  referenceDesignator: "U2",
                  quantity: 1,
                  unit: "Nos",
                  unitCost: 2.85,
                  totalCost: 2.85,
                },
                {
                  itemId: items["ITM-1007"].id,
                  preferredVendorId: vApex.id,
                  partNumber: "PCB-INF-V21",
                  mpn: "NX-PUMP-PCB-V21",
                  manufacturerName: "Apex Precision",
                  description: "Infusion Pump 4-Layer Controller PCB",
                  category: "PCB & Mechanical",
                  referenceDesignator: "PCB1",
                  quantity: 1,
                  unit: "Nos",
                  unitCost: 14.50,
                  totalCost: 14.50,
                },
              ],
            },
          },
        },
      },
    });
    bom1Id = bom1.id;
  }

  // 10. Sample R&D Material Requests
  const existingMr1 = await prisma.materialRequest.findUnique({ where: { requestNumber: "MR-2026-0001" } });
  if (!existingMr1 && bom1Id) {
    await prisma.materialRequest.create({
      data: {
        organizationId: org.id,
        departmentId: departments["RD-HW"],
        requestedById: users["dev_rd_employee"],
        approvedById: users["dev_rd_manager"],
        bomId: bom1Id,
        requestNumber: "MR-2026-0001",
        projectName: "Smart Infusion PumpEVT Build (5 Units)",
        purpose: "EVT prototype assembly for clinical bench testing",
        priority: PriorityLevel.HIGH,
        status: MaterialRequestStatus.APPROVED,
        requiredDate: new Date(Date.now() + 3 * 86400000),
        approvedAt: new Date(),
        items: {
          create: [
            { itemId: items["ITM-1001"].id, partNumber: "MCU-STM32F407", componentName: "STM32F407VGT6 ARM Cortex-M4 MCU", requestedQty: 5, issuedQty: 0, pendingQty: 5, unit: "Nos" },
            { itemId: items["ITM-1002"].id, partNumber: "RES-0603-10K", componentName: "10kΩ 0603 1% SMD Resistor", requestedQty: 100, issuedQty: 0, pendingQty: 100, unit: "Nos" },
            { itemId: items["ITM-1003"].id, partNumber: "CAP-0603-100N", componentName: "100nF 50V X7R 0603 MLCC Capacitor", requestedQty: 50, issuedQty: 0, pendingQty: 50, unit: "Nos" },
            { itemId: items["ITM-1004"].id, partNumber: "CON-MOL-4P", componentName: "Molex PicoBlade 4-Pin SMD Header", requestedQty: 10, issuedQty: 0, pendingQty: 10, unit: "Nos" },
          ],
        },
      },
    });
  }

  const existingMr2 = await prisma.materialRequest.findUnique({ where: { requestNumber: "MR-2026-0002" } });
  if (!existingMr2) {
    await prisma.materialRequest.create({
      data: {
        organizationId: org.id,
        departmentId: departments["RD-HW"],
        requestedById: users["dev_rd_employee"],
        requestNumber: "MR-2026-0002",
        projectName: "Telemetry Sensor Node",
        purpose: "Environmental chamber calibration sensors",
        priority: PriorityLevel.MEDIUM,
        status: MaterialRequestStatus.PENDING_APPROVAL,
        requiredDate: new Date(Date.now() + 5 * 86400000),
        items: {
          create: [
            { itemId: items["ITM-1006"].id, partNumber: "SEN-BME280", componentName: "Bosch BME280 Environmental Sensor", requestedQty: 12, issuedQty: 0, pendingQty: 12, unit: "Nos" },
          ],
        },
      },
    });
  }

  // 11. Sample Purchase Requisition & Purchase Order
  const existingPr = await prisma.purchaseRequisition.findUnique({ where: { prNumber: "PR-2026-0001" } });
  let prId = existingPr?.id;
  if (!existingPr) {
    const pr = await prisma.purchaseRequisition.create({
      data: {
        organizationId: org.id,
        departmentId: departments["STORE"],
        requestedById: users["dev_store_manager"],
        preferredVendorId: vElement14.id,
        prNumber: "PR-2026-0001",
        reason: "Replenish low-stock STM32F407VGT6 MCUs and out-of-stock LM2596S-5.0 regulators",
        priority: PriorityLevel.CRITICAL,
        status: PrStatus.APPROVED,
        requiredDate: new Date(Date.now() + 7 * 86400000),
        estimatedTotal: 615.0,
        source: "LOW_STOCK_ALERT",
        items: {
          create: [
            {
              itemId: items["ITM-1001"].id,
              partNumber: "MCU-STM32F407",
              mpn: "STM32F407VGT6",
              description: "STM32F407VGT6 ARM Cortex-M4 MCU",
              requiredQty: 50,
              availableQty: 15,
              unit: "Nos",
              estimatedUnitPrice: 9.45,
              element14Sku: "2064363",
              element14ProductUrl: "https://in.element14.com/p/2064363",
            },
            {
              itemId: items["ITM-1005"].id,
              partNumber: "PWR-TI-LM2596",
              mpn: "LM2596S-5.0/NOPB",
              description: "TI LM2596S-5.0 Step-Down Buck Regulator",
              requiredQty: 50,
              availableQty: 0,
              unit: "Nos",
              estimatedUnitPrice: 2.85,
              element14Sku: "1469170",
              element14ProductUrl: "https://in.element14.com/p/1469170",
            },
          ],
        },
      },
    });
    prId = pr.id;
  }

  const existingPo = await prisma.purchaseOrder.findUnique({ where: { poNumber: "PO-2026-0001" } });
  if (!existingPo && prId) {
    await prisma.purchaseOrder.create({
      data: {
        organizationId: org.id,
        vendorId: vElement14.id,
        createdById: users["dev_purchase_manager"],
        purchaseRequisitionId: prId,
        poNumber: "PO-2026-0001",
        expectedDeliveryDate: new Date(Date.now() + 5 * 86400000),
        billingAddress: "Caldor Engineering Pvt. Ltd., Plot 42, Electronic City Phase II, Bengaluru 560100",
        shippingAddress: "Main Electronics Store, Building A, Electronic City Phase II, Bengaluru 560100",
        paymentTerms: "Net 30",
        deliveryTerms: "DAP",
        currency: "USD",
        subtotal: 472.5,
        taxAmount: 85.05,
        shippingCharges: 25.0,
        totalAmount: 582.55,
        status: PoStatus.SENT_TO_VENDOR,
        items: {
          create: [
            {
              itemId: items["ITM-1001"].id,
              partNumber: "MCU-STM32F407",
              mpn: "STM32F407VGT6",
              manufacturer: "STMicroelectronics",
              description: "STM32F407VGT6 ARM Cortex-M4 MCU",
              quantity: 50,
              unit: "Nos",
              unitPrice: 9.45,
              taxRate: 18,
              totalPrice: 472.5,
            },
          ],
        },
        events: {
          create: [
            { eventType: "CREATED", description: "Purchase Order PO-2026-0001 created from PR-2026-0001", actorName: "Meera Krishnan" },
            { eventType: "SENT_TO_VENDOR", description: "PO dispatched to element14 / Farnell Electronics", actorName: "Meera Krishnan" },
          ],
        },
      },
    });
  }

  // 12. Sample Notifications
  const notifCount = await prisma.notification.count();
  if (notifCount === 0) {
    await prisma.notification.createMany({
      data: [
        {
          userId: users["dev_store_manager"],
          eventType: "OUT_OF_STOCK",
          title: "Out of Stock: LM2596S-5.0/NOPB",
          message: "TI LM2596S-5.0 Step-Down Buck Regulator has 0 units available (Min: 25).",
          severity: NotificationSeverity.CRITICAL,
          entityUrl: "/inventory",
          dedupeKey: "STOCK_OUT_ITM-1005",
        },
        {
          userId: users["dev_purchase_manager"],
          eventType: "LOW_STOCK",
          title: "Low Stock Alert: STM32F407VGT6",
          message: "Current stock is 15 Nos (Reorder level: 25 Nos). Suggested PR ready.",
          severity: NotificationSeverity.WARNING,
          entityUrl: "/procurement/element14",
          dedupeKey: "STOCK_LOW_ITM-1001",
        },
        {
          userId: users["dev_rd_manager"],
          eventType: "NEW_RD_REQUEST",
          title: "Approval Required: MR-2026-0002",
          message: "Ananya Iyer submitted a material request for Telemetry Sensor Node.",
          severity: NotificationSeverity.INFO,
          entityUrl: "/material-requests",
        },
      ],
    });
  }

  await seedSalesAndRoles(prisma, org.id);

  console.log("Seed completed successfully.");
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
