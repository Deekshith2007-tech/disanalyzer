-- CreateEnum
CREATE TYPE "AlertType" AS ENUM ('DISTRACTION', 'CANCELLATION_REQUEST');

-- AlterEnum
ALTER TYPE "AlertStatus" ADD VALUE 'FAILED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "GuardianAction" ADD VALUE 'APPROVE_CANCEL';
ALTER TYPE "GuardianAction" ADD VALUE 'REJECT_CANCEL';

-- AlterTable
ALTER TABLE "Alert" ADD COLUMN     "kind" "AlertType" NOT NULL DEFAULT 'DISTRACTION';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailNotificationsEnabled" BOOLEAN NOT NULL DEFAULT true;
