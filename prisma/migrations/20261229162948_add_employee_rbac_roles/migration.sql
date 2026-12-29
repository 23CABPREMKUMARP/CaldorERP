-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "RoleType" ADD VALUE 'EMPLOYEE';
ALTER TYPE "RoleType" ADD VALUE 'STORE_EMPLOYEE';
ALTER TYPE "RoleType" ADD VALUE 'INVENTORY_MANAGER';
ALTER TYPE "RoleType" ADD VALUE 'PURCHASE_EMPLOYEE';
ALTER TYPE "RoleType" ADD VALUE 'SALES_EMPLOYEE';
ALTER TYPE "RoleType" ADD VALUE 'PRODUCTION_EMPLOYEE';
ALTER TYPE "RoleType" ADD VALUE 'DELIVERY_EMPLOYEE';
ALTER TYPE "RoleType" ADD VALUE 'FINANCE_EMPLOYEE';
ALTER TYPE "RoleType" ADD VALUE 'VIEWER';
