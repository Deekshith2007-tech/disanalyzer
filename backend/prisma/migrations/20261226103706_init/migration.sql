-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('STUDENT', 'GUARDIAN');

-- CreateEnum
CREATE TYPE "LinkStatus" AS ENUM ('PENDING', 'VERIFIED', 'REVOKED');

-- CreateEnum
CREATE TYPE "BlockStatus" AS ENUM ('SCHEDULED', 'ACTIVE', 'WARNING', 'LOCKED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "BlockMode" AS ENUM ('SOFT_COPY', 'HARD_COPY');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('OPENED', 'SWITCHED_AWAY', 'WARNING_ISSUED', 'BLOCK_TRIGGERED', 'BLOCK_RELEASED');

-- CreateEnum
CREATE TYPE "VerificationType" AS ENUM ('YOUTUBE', 'PDF', 'HARD_COPY_DECLARATION');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AlertChannel" AS ENUM ('PUSH', 'SMS', 'EMAIL');

-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('SENT', 'DELIVERED', 'READ', 'ACTIONED');

-- CreateEnum
CREATE TYPE "GuardianAction" AS ENUM ('DISMISS', 'CONFIRM_BLOCK', 'OVERRIDE_RELEASE');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'STUDENT',
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "deviceToken" TEXT,
    "fullName" TEXT NOT NULL,
    "avatarUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuardianLink" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "guardianId" UUID NOT NULL,
    "inviteCode" TEXT NOT NULL,
    "status" "LinkStatus" NOT NULL DEFAULT 'PENDING',
    "linkedVia" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuardianLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudyBlock" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "guardianId" UUID,
    "mode" "BlockMode" NOT NULL DEFAULT 'SOFT_COPY',
    "startTime" TIMESTAMP NOT NULL,
    "endTime" TIMESTAMP NOT NULL,
    "status" "BlockStatus" NOT NULL DEFAULT 'SCHEDULED',
    "graceLimitMinutes" INTEGER NOT NULL DEFAULT 5,
    "distractionMinutes" INTEGER NOT NULL DEFAULT 0,
    "isBlocked" BOOLEAN NOT NULL DEFAULT false,
    "autoReleasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudyBlock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DistractionEvent" (
    "id" UUID NOT NULL,
    "blockId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "appPackage" TEXT NOT NULL,
    "appName" TEXT,
    "eventType" "EventType" NOT NULL DEFAULT 'OPENED',
    "durationSec" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DistractionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Verification" (
    "id" UUID NOT NULL,
    "blockId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "type" "VerificationType" NOT NULL DEFAULT 'YOUTUBE',
    "referenceId" TEXT NOT NULL,
    "status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "checkedAt" TIMESTAMP(3),

    CONSTRAINT "Verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" UUID NOT NULL,
    "blockId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "guardianId" UUID NOT NULL,
    "channel" "AlertChannel" NOT NULL DEFAULT 'PUSH',
    "status" "AlertStatus" NOT NULL DEFAULT 'SENT',
    "guardianAction" "GuardianAction",
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- CreateIndex
CREATE INDEX "User_email_idx" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_phone_idx" ON "User"("phone");

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE UNIQUE INDEX "GuardianLink_inviteCode_key" ON "GuardianLink"("inviteCode");

-- CreateIndex
CREATE INDEX "GuardianLink_studentId_idx" ON "GuardianLink"("studentId");

-- CreateIndex
CREATE INDEX "GuardianLink_guardianId_idx" ON "GuardianLink"("guardianId");

-- CreateIndex
CREATE INDEX "GuardianLink_inviteCode_idx" ON "GuardianLink"("inviteCode");

-- CreateIndex
CREATE INDEX "GuardianLink_status_idx" ON "GuardianLink"("status");

-- CreateIndex
CREATE INDEX "StudyBlock_studentId_idx" ON "StudyBlock"("studentId");

-- CreateIndex
CREATE INDEX "StudyBlock_guardianId_idx" ON "StudyBlock"("guardianId");

-- CreateIndex
CREATE INDEX "StudyBlock_status_idx" ON "StudyBlock"("status");

-- CreateIndex
CREATE INDEX "StudyBlock_startTime_endTime_idx" ON "StudyBlock"("startTime", "endTime");

-- CreateIndex
CREATE INDEX "DistractionEvent_blockId_idx" ON "DistractionEvent"("blockId");

-- CreateIndex
CREATE INDEX "DistractionEvent_studentId_idx" ON "DistractionEvent"("studentId");

-- CreateIndex
CREATE INDEX "DistractionEvent_createdAt_idx" ON "DistractionEvent"("createdAt");

-- CreateIndex
CREATE INDEX "Verification_blockId_idx" ON "Verification"("blockId");

-- CreateIndex
CREATE INDEX "Verification_status_idx" ON "Verification"("status");

-- CreateIndex
CREATE INDEX "Verification_type_idx" ON "Verification"("type");

-- CreateIndex
CREATE INDEX "Alert_guardianId_idx" ON "Alert"("guardianId");

-- CreateIndex
CREATE INDEX "Alert_status_idx" ON "Alert"("status");

-- CreateIndex
CREATE INDEX "Alert_createdAt_idx" ON "Alert"("createdAt");

-- AddForeignKey
ALTER TABLE "GuardianLink" ADD CONSTRAINT "GuardianLink_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuardianLink" ADD CONSTRAINT "GuardianLink_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyBlock" ADD CONSTRAINT "StudyBlock_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyBlock" ADD CONSTRAINT "StudyBlock_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DistractionEvent" ADD CONSTRAINT "DistractionEvent_blockId_fkey" FOREIGN KEY ("blockId") REFERENCES "StudyBlock"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DistractionEvent" ADD CONSTRAINT "DistractionEvent_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Verification" ADD CONSTRAINT "Verification_blockId_fkey" FOREIGN KEY ("blockId") REFERENCES "StudyBlock"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Verification" ADD CONSTRAINT "Verification_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_blockId_fkey" FOREIGN KEY ("blockId") REFERENCES "StudyBlock"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
