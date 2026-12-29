import { cookies } from "next/headers";
import { RoleType, UserApprovalStatus } from "@prisma/client";
import { prisma } from "./prisma";

export interface AuthenticatedUser {
  id: string;
  clerkUserId: string;
  organizationId: string;
  departmentId: string | null;
  vendorId: string | null;
  email: string;
  fullName: string;
  employeeId: string | null;
  role: RoleType;
  approvalStatus: UserApprovalStatus;
  departmentName?: string;
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

export class DatabaseUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseUnavailableError";
  }
}

const DEV_ROLE_TO_CLERK_ID: Record<RoleType, string> = {
  SUPER_ADMIN: "dev_super_admin",
  ADMIN: "dev_admin",
  EMPLOYEE: "pending_reg_001",
  RD_EMPLOYEE: "dev_rd_employee",
  RD_MANAGER: "dev_rd_manager",
  STORE_MANAGER: "dev_store_manager",
  STORE_EMPLOYEE: "dev_store_manager",
  INVENTORY_MANAGER: "dev_store_manager",
  PURCHASE_MANAGER: "dev_purchase_manager",
  PURCHASE_EMPLOYEE: "dev_purchase_manager",
  SALES_MANAGER: "dev_sales_manager",
  SALES_EXECUTIVE: "dev_sales_exec",
  SALES_EMPLOYEE: "dev_sales_exec",
  PRODUCTION_EMPLOYEE: "dev_rd_employee",
  DELIVERY_EMPLOYEE: "dev_store_manager",
  ACCOUNTS_MANAGER: "dev_accounts_mgr",
  FINANCE_EXECUTIVE: "dev_finance_exec",
  FINANCE_EMPLOYEE: "dev_finance_exec",
  ACCOUNTS_FINANCE: "dev_accounts",
  VENDOR: "dev_vendor",
  MANAGEMENT_VIEWER: "dev_mgmt_viewer",
  VIEWER: "dev_mgmt_viewer",
};

export function isClerkConfigured(): boolean {
  const pk = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const sk = process.env.CLERK_SECRET_KEY;
  return Boolean(
    pk &&
      sk &&
      !pk.includes("your_clerk") &&
      !sk.includes("your_clerk") &&
      pk.startsWith("pk_") &&
      sk.startsWith("sk_")
  );
}

export function isConfiguredAdminEmail(email?: string | null): boolean {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!adminEmail || !email) return false;
  return email.trim().toLowerCase() === adminEmail;
}

/**
 * Generates a unique Employee ID like EMP-1042.
 */
export async function generateEmployeeId(): Promise<string> {
  const count = await prisma.user.count();
  return `EMP-${1001 + count}`;
}

/**
 * Resolves the currently authenticated ERP user from Clerk or (in dev only) DEV_AUTH_BYPASS.
 * Automatically provisions new Clerk users into PostgreSQL:
 * - Matching ADMIN_EMAIL -> SUPER_ADMIN (APPROVED)
 * - Any other email -> EMPLOYEE (PENDING role/department assignment)
 */
export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  let clerkUserId: string | null = null;

  if (isClerkConfigured()) {
    const { auth } = await import("@clerk/nextjs/server");
    const session = await auth();
    clerkUserId = session.userId;
  } else if (process.env.DEV_AUTH_BYPASS === "true" && process.env.NODE_ENV !== "production") {
    const cookieStore = await cookies();
    const hasSession = cookieStore.get("erp_dev_session")?.value === "1";
    if (!hasSession) return null;
    const devRole = (cookieStore.get("erp_dev_role")?.value as RoleType) || "SUPER_ADMIN";
    clerkUserId = DEV_ROLE_TO_CLERK_ID[devRole] ?? "dev_super_admin";
  }

  if (!clerkUserId) return null;

  let user;
  try {
    user = await prisma.user.findUnique({
      where: { clerkUserId },
      include: { role: true, department: true },
    });

    // Auto-provision or link Clerk user on first authenticated visit
    if (!user && isClerkConfigured()) {
      const { currentUser } = await import("@clerk/nextjs/server");
      const cu = await currentUser();
      const email = cu?.emailAddresses?.[0]?.emailAddress;
      if (email) {
        const existingByEmail = await prisma.user.findUnique({
          where: { email },
          include: { role: true, department: true },
        });

        if (existingByEmail) {
          user = await prisma.user.update({
            where: { id: existingByEmail.id },
            data: { clerkUserId, lastLoginAt: new Date() },
            include: { role: true, department: true },
          });
        } else {
          const org = await prisma.organization.findFirst();
          const isAdmin = isConfiguredAdminEmail(email);
          const targetRole = await prisma.role.findUnique({
            where: { name: isAdmin ? "SUPER_ADMIN" : "EMPLOYEE" },
          });

          if (org && targetRole) {
            const fullName =
              [cu.firstName, cu.lastName].filter(Boolean).join(" ") ||
              email.split("@")[0];
            const employeeId = await generateEmployeeId();

            user = await prisma.user.create({
              data: {
                clerkUserId,
                organizationId: org.id,
                roleId: targetRole.id,
                email,
                fullName,
                employeeId,
                approvalStatus: isAdmin ? "APPROVED" : "PENDING",
                isActive: true,
                lastLoginAt: new Date(),
              },
              include: { role: true, department: true },
            });
          }
        }
      }
    }
  } catch (err) {
    console.error("[getCurrentUser DB Error]", err);
    throw new DatabaseUnavailableError(
      err instanceof Error ? err.message : "Database unavailable"
    );
  }

  // Suspended / deleted users cannot access the ERP
  if (!user || !user.isActive || user.deletedAt || user.approvalStatus === "REJECTED") {
    return null;
  }

  return {
    id: user.id,
    clerkUserId: user.clerkUserId,
    organizationId: user.organizationId,
    departmentId: user.departmentId,
    vendorId: user.vendorId,
    email: user.email,
    fullName: user.fullName,
    employeeId: user.employeeId,
    role: user.role.name,
    approvalStatus: user.approvalStatus,
    departmentName: user.department?.name,
  };
}

export async function requireAuth(): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthError("Authentication required or account suspended", 401);
  }
  if (user.approvalStatus !== "APPROVED" || user.role === "EMPLOYEE") {
    throw new AuthError("Account is awaiting department and role assignment by Super Admin", 403);
  }
  return user;
}

export async function requireRole(allowedRoles: RoleType[]): Promise<AuthenticatedUser> {
  const user = await requireAuth();
  if (user.role === "SUPER_ADMIN") return user;
  if (!allowedRoles.includes(user.role)) {
    throw new AuthError(`Forbidden: requires one of [${allowedRoles.join(", ")}]`, 403);
  }
  return user;
}

/**
 * Granular RBAC permission matrix across all ERP roles.
 */
export const ROLE_PERMISSIONS: Record<RoleType, string[]> = {
  SUPER_ADMIN: ["*"],
  ADMIN: [
    "users:read", "users:create", "users:update", "users:approve", "users:manage",
    "departments:manage", "audit:read", "reports:read", "reports:export",
    "bom:read", "inventory:read", "sales:read",
    "mr:read", "mr:create", "mr:approve", "mr:issue",
  ],
  EMPLOYEE: ["profile:read"],
  RD_EMPLOYEE: ["mr:create", "mr:read", "bom:read", "inventory:read", "po:read", "deliveries:read"],
  RD_MANAGER: ["bom:read", "bom:create", "bom:approve", "inventory:read", "reports:read", "reports:export"],
  STORE_MANAGER: [
    "inventory:read", "inventory:create", "inventory:update",
    "pr:create", "pr:read",
    "grn:create", "grn:read", "dn:read",
    "sales_deliveries:create", "sales_deliveries:read", "sales_orders:read",
  ],
  STORE_EMPLOYEE: [
    "mr:read", "inventory:read", "inventory:create", "inventory:update",
    "grn:create", "grn:read", "notifications:read",
  ],
  INVENTORY_MANAGER: [
    "inventory:read", "inventory:create", "inventory:update", "inventory:reconcile",
    "bom:read", "reports:read", "reports:export",
  ],
  PURCHASE_MANAGER: [
    "pr:read", "pr:approve", "pr:create",
    "po:create", "po:read", "po:update", "po:approve",
    "vendor:read", "vendor:create", "vendor:update", "vendor:approve",
    "element14:search", "reports:read", "reports:export", "ocr:use",
  ],
  PURCHASE_EMPLOYEE: [
    "pr:read", "pr:create", "po:create", "po:read", "po:update",
    "vendor:read", "element14:search", "grn:read", "ocr:use",
  ],
  SALES_MANAGER: [
    "sales:read", "sales:create", "sales:update", "sales:approve", "sales:export", "sales:manage",
    "customers:read", "customers:create", "customers:update", "customers:export",
    "quotations:read", "quotations:create", "quotations:update", "quotations:approve",
    "sales_orders:read", "sales_orders:create", "sales_orders:update", "sales_orders:approve",
    "sales_deliveries:read", "sales_deliveries:create",
    "sales_invoices:read", "sales_invoices:create",
    "inventory:read", "reports:read", "reports:export",
  ],
  SALES_EXECUTIVE: [
    "sales:read", "sales:create", "sales:update",
    "customers:read", "customers:create", "customers:update",
    "quotations:read", "quotations:create", "quotations:update",
    "sales_orders:read", "sales_orders:create",
    "sales_deliveries:read", "sales_invoices:read",
    "inventory:read",
  ],
  SALES_EMPLOYEE: [
    "sales:read", "sales:create", "sales:update",
    "customers:read", "customers:create", "customers:update",
    "quotations:read", "quotations:create",
    "sales_orders:read", "sales_orders:create",
    "sales_deliveries:read", "reports:read",
  ],
  PRODUCTION_EMPLOYEE: [
    "bom:read", "inventory:read", "production:read", "production:update",
  ],
  DELIVERY_EMPLOYEE: [
    "sales_orders:read", "sales_deliveries:read", "sales_deliveries:create",
    "grn:read", "reports:read",
  ],
  ACCOUNTS_MANAGER: [
    "po:read", "grn:read", "invoice:read", "invoice:verify", "invoice:approve",
    "sales:read", "sales_invoices:read", "sales_invoices:create", "sales_invoices:approve",
    "sales_payments:create", "sales_payments:read", "credit_notes:create",
    "reports:read", "reports:export", "ocr:use",
  ],
  FINANCE_EXECUTIVE: [
    "po:read", "grn:read", "invoice:read", "invoice:verify",
    "sales:read", "sales_invoices:read", "sales_invoices:create",
    "sales_payments:create", "sales_payments:read",
    "reports:read", "ocr:use",
  ],
  FINANCE_EMPLOYEE: [
    "po:read", "invoice:read", "invoice:verify",
    "sales_invoices:read", "sales_payments:read", "reports:read",
  ],
  ACCOUNTS_FINANCE: [
    "po:read", "grn:read", "invoice:read", "invoice:verify",
    "sales:read", "sales_invoices:read", "sales_payments:create",
    "reports:read", "ocr:use",
  ],
  VENDOR: ["vendor_portal:access", "po:read_own", "dn:create_own", "invoice:create_own", "quotation:create_own"],
  MANAGEMENT_VIEWER: [
    "bom:read", "inventory:read", "mr:read", "pr:read", "po:read",
    "sales:read", "customers:read", "sales_orders:read", "sales_invoices:read",
    "reports:read", "reports:export",
  ],
  VIEWER: [
    "bom:read", "inventory:read", "sales:read", "po:read", "reports:read",
  ],
};

export function hasPermission(role: RoleType, permission: string): boolean {
  const perms = ROLE_PERMISSIONS[role] ?? [];
  return perms.includes("*") || perms.includes(permission);
}

export function getRolePermissions(role: RoleType): string[] {
  return ROLE_PERMISSIONS[role] ?? [];
}

export function assertVendorScope(user: AuthenticatedUser, targetVendorId: string): void {
  if (user.role === "VENDOR" && user.vendorId !== targetVendorId) {
    throw new AuthError("Forbidden: cannot access another vendor's records", 403);
  }
}
