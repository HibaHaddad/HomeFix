ALTER TABLE "Complaint" ADD COLUMN "submissionId" UUID, ADD COLUMN "submissionHash" TEXT;
CREATE UNIQUE INDEX "Complaint_clientId_submissionId_key" ON "Complaint" ("clientId", "submissionId");
