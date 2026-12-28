ALTER TABLE "GuardianLink"
  ALTER COLUMN "guardianId" DROP NOT NULL,
  ADD COLUMN "expiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "GuardianLink_studentId_guardianId_key"
  ON "GuardianLink"("studentId", "guardianId");
