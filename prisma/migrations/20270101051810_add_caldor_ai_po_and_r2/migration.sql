-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PoStatus" ADD VALUE 'PENDING_REVIEW';
ALTER TYPE "PoStatus" ADD VALUE 'REJECTED';
ALTER TYPE "PoStatus" ADD VALUE 'ISSUED';

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "contactEmail" TEXT NOT NULL DEFAULT 'chakaravarthi@caldorhealthtech.com',
ADD COLUMN     "contactMobile" TEXT NOT NULL DEFAULT '+91-8778135520',
ADD COLUMN     "contactPerson" TEXT NOT NULL DEFAULT 'Mr. Thilak Chakaravarthi.',
ADD COLUMN     "legalName" TEXT NOT NULL DEFAULT 'Caldor Health Technologies Private Limited',
ADD COLUMN     "poPrefix" TEXT NOT NULL DEFAULT 'CHTPL-PO',
ADD COLUMN     "stateCode" TEXT NOT NULL DEFAULT '33',
ALTER COLUMN "gstin" SET DEFAULT '33AAKCC7369P1ZW',
ALTER COLUMN "address" SET DEFAULT 'No 12 Rose Garden, Thondamuthur Main Road, Kurumbapalayam, Vedapatti Post, Coimbatore – 641007.';

-- AlterTable
ALTER TABLE "purchase_order_items" ADD COLUMN     "discountPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "taxAmount" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedById" TEXT,
ADD COLUMN     "authorizedSignatory" TEXT,
ADD COLUMN     "availabilityTerms" TEXT,
ADD COLUMN     "cgstAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "igstAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "leadTimeTerms" TEXT,
ADD COLUMN     "ncnrTerms" TEXT,
ADD COLUMN     "ocrJobId" TEXT,
ADD COLUMN     "quotationRef" TEXT,
ADD COLUMN     "quotationStrictTerms" TEXT,
ADD COLUMN     "r2ExcelKey" TEXT,
ADD COLUMN     "r2PdfKey" TEXT,
ADD COLUMN     "r2SourceDocKey" TEXT,
ADD COLUMN     "sgstAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "signatoryDesignation" TEXT,
ADD COLUMN     "supplierAddress" TEXT,
ADD COLUMN     "supplierEmail" TEXT,
ADD COLUMN     "supplierGstin" TEXT,
ADD COLUMN     "supplierName" TEXT,
ADD COLUMN     "supplierPhone" TEXT,
ADD COLUMN     "supplierStateCode" TEXT,
ADD COLUMN     "taxTreatment" TEXT NOT NULL DEFAULT 'IGST',
ALTER COLUMN "currency" SET DEFAULT 'INR';

-- CreateTable
CREATE TABLE "po_number_sequences" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "po_number_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "po_number_sequences_organizationId_year_key" ON "po_number_sequences"("organizationId", "year");

-- AddForeignKey
ALTER TABLE "po_number_sequences" ADD CONSTRAINT "po_number_sequences_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
